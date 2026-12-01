<?php

declare(strict_types=1);

namespace App\Services\Assets;

use App\Services\Crypto\Sealer;
use App\Support\Base64Url;
use App\Support\Workspace;

/**
 * Panelin tarayıcı kodu (CSS, JavaScript, sayfa parçaları).
 *
 *  - Derleme, arayüzün dosyalarını (web/) resources/panel içine korumalı .php olarak yazar (doğrudan açılırsa boş 404 döner).
 *  - Panel ilk açılışta bunları uygulama anahtarıyla şifreler (storage/app/sealed/<derleme>/*.enc) ve düz hallerini boşaltır.
 *  - Tarayıcı dosyaları yalnızca asset.php üzerinden, oturuma bağlı imzalı adreslerle alabilir;
 *    her dosya SRI (SHA-384) ile doğrulanır, böylece yolda değiştirilemez.
 */
final class AssetVault
{
    public const GUARD = "<?php http_response_code(404); exit; ?>\n";

    /** Geri dönülebilecek önceki sürümlerin şifreli kopyaları da saklanır. */
    private const KEEP_BUILDS = 3;

    /** @var array<string, mixed>|false|null false: henüz okunmadı */
    private array|false|null $index = false;

    public function __construct(private readonly Sealer $sealer, private readonly string $source, private readonly string $sealedRoot, private readonly string $key) {}

    /** Derlemenin yazdığı dizin: sürüm, dosya sırası ve SRI özetleri. Dosyalar eksikse null. */
    public function index(): ?array
    {
        if ($this->index === false) {
            $file = $this->source.'/index.php';
            $value = is_file($file) ? (include $file) : null;
            $this->index = (\is_array($value) && isset($value['css'], $value['js'], $value['sri'])) ? $value : null;
        }

        return $this->index;
    }

    /** @return list<string> Panelin bütün kod dosyaları */
    public function names(): array
    {
        $idx = $this->index() ?? [];

        return array_merge($idx['css'] ?? [], $idx['js'] ?? []);
    }

    /** @return array{css: list<string>, js: list<string>} */
    public function bundle(): array
    {
        $idx = $this->index() ?? [];

        return ['css' => $idx['css'] ?? [], 'js' => $idx['js'] ?? []];
    }

    /** Dosya türü: tarayıcıya gönderilebilen dosyalar için 'js' ya da 'css', diğerleri için null. */
    public function kind(string $name): ?string
    {
        $idx = $this->index() ?? [];

        return match (true) {
            \in_array($name, $idx['js'] ?? [], true) => 'js',
            \in_array($name, $idx['css'] ?? [], true) => 'css',
            default => null,
        };
    }

    public function sri(string $name): string
    {
        return (string) (($this->index() ?? [])['sri'][$name] ?? '');
    }

    /** Değişmeyen içerik için önbellek etiketi. */
    public function etag(string $name): string
    {
        return '"'.substr($this->sri($name), 7, 24).'"';
    }

    /**
     * Düz duran kod dosyalarını şifreler ve düz hallerini boşaltır. Her güncellemeden sonraki ilk açılışta çalışır;
     * yapılacak iş yoksa yalnızca birkaç dosya denetimi yapar.
     */
    public function prepare(): void
    {
        $todo = array_values(array_filter($this->names(), fn (string $name) => $this->plain($name) !== ''));
        if ($todo === []) {
            return;
        }
        $dir = $this->sealedDir();
        if (! Workspace::deny($this->sealedRoot) || (! is_dir($dir) && ! @mkdir($dir, 0700, true) && ! is_dir($dir))) {
            return; // yazılamıyorsa dosyalar korumalı düz halde kalır ve yine çalışır
        }
        $lock = @fopen($this->sealedRoot.'/.lock', 'c');
        if ($lock) {
            flock($lock, LOCK_EX);
        }
        try {
            foreach ($todo as $name) {
                $plain = $this->plain($name);
                if ($plain === '' || ! $this->matches($name, $plain)) {
                    // Boşsa başka bir istek az önce yaptı. Özet tutmuyorsa bu istek güncellemeden önceki dizini okumuş:
                    // yeni dosyayı eski derlemenin klasörüne yazıp düz halini boşaltırsa yeni sürüm dosyasını bulamaz.
                    continue;
                }
                $target = $this->sealedFile($name);
                $tmp = $target.'.tmp-'.bin2hex(random_bytes(4));
                if (@file_put_contents($tmp, $this->sealer->seal($plain)) === false || ! @rename($tmp, $target)) {
                    @unlink($tmp);

                    continue;
                }
                @chmod($target, 0600);
                // Şifreli kopya okunabiliyorsa düz hali boşalt
                if ($this->sealer->unseal((string) @file_get_contents($target)) === $plain) {
                    @file_put_contents($this->plainFile($name), self::GUARD);
                }
            }
            $this->pruneBuilds();
        } finally {
            if ($lock) {
                flock($lock, LOCK_UN);
                fclose($lock);
            }
        }
    }

    /**
     * Bir parçanın içeriği: önce düz (henüz şifrelenmemişse), yoksa şifreli kopyası. Yalnız derlemenin özetiyle (SRI)
     * tutan içerik verilir; tarayıcı tutmayanı zaten reddeder. Bu derlemenin klasöründe yoksa önceki derlemelerin
     * klasörlerine de bakılır (güncelleme sırasında başka klasöre yazılmış olabilir).
     */
    public function read(string $name): ?string
    {
        if (! \in_array($name, $this->names(), true)) {
            return null;
        }
        $plain = $this->plain($name);
        if ($plain !== '' && $this->matches($name, $plain)) {
            return $plain;
        }
        $own = $this->sealedFile($name);
        $others = glob($this->sealedRoot.'/*/'.basename($own)) ?: [];
        foreach (array_unique([$own, ...$others]) as $file) {
            $sealed = @file_get_contents($file);
            if (! \is_string($sealed) || $sealed === '') {
                continue;
            }
            $content = $this->sealer->unseal($sealed);
            if ($content !== '' && $this->matches($name, $content)) {
                return $content;
            }
        }

        return null;
    }

    /** İçerik bu derlemenin dosyası mı? (SHA-384, derlemenin yazdığı SRI ile aynı biçim) */
    private function matches(string $name, string $content): bool
    {
        $sri = $this->sri($name);

        return $sri !== '' && hash_equals($sri, 'sha384-'.base64_encode(hash('sha384', $content, true)));
    }

    /** Bütün kod dosyaları şifreli mi? (Güvenlik denetimi için) */
    public function allSealed(): bool
    {
        $names = $this->names();
        if ($names === []) {
            return false;
        }
        foreach ($names as $name) {
            if ($this->plain($name) !== '' || ! is_file($this->sealedFile($name))) {
                return false;
            }
        }

        return true;
    }

    /** Bu oturuma ve bu dosyaya özel imza. Başka bir tarayıcıda ya da başka bir dosya için geçersizdir. */
    public function token(string $name, string $sessionId): string
    {
        $version = (string) (($this->index() ?? [])['ver'] ?? '');

        return Base64Url::encode(hash_hmac('sha256', $sessionId.'|'.$name.'|'.$version, $this->key, true));
    }

    public function url(string $name, string $sessionId): string
    {
        return 'asset.php?f='.rawurlencode($name).'&v='.rawurlencode(substr($this->sri($name), 7, 12)).'&t='.$this->token($name, $sessionId);
    }

    /** Korumalı dosyanın içeriği (ilk satırdaki koruma çıkarılmış). Şifrelendikten sonra boş döner. */
    private function plain(string $name): string
    {
        $content = @file_get_contents($this->plainFile($name));
        if (! \is_string($content) || ! str_starts_with($content, self::GUARD)) {
            return '';
        }

        return substr($content, \strlen(self::GUARD));
    }

    private function plainFile(string $name): string
    {
        return $this->source.'/'.$name.'.php';
    }

    private function sealedFile(string $name): string
    {
        return $this->sealedDir().'/'.str_replace('/', '__', $name).'.enc';
    }

    /** Her derlemenin şifreli kopyaları ayrı klasörde durur; böylece önceki sürüme dönüldüğünde onunkiler de hazırdır. */
    private function sealedDir(): string
    {
        $idx = $this->index() ?? [];
        $build = preg_replace('/[^0-9A-Za-z.]/', '', (string) ($idx['ver'] ?? '0')).'-'.substr(hash('sha256', (string) json_encode($idx['sri'] ?? [])), 0, 12);

        return $this->sealedRoot.'/'.$build;
    }

    private function pruneBuilds(): void
    {
        $dirs = glob($this->sealedRoot.'/*', GLOB_ONLYDIR) ?: [];
        usort($dirs, fn ($a, $b) => filemtime($b) <=> filemtime($a));
        $current = $this->sealedDir();
        $kept = 0;
        foreach ($dirs as $dir) {
            if ($dir === $current || $kept < self::KEEP_BUILDS - 1) {
                $kept += $dir === $current ? 0 : 1;

                continue;
            }
            array_map('unlink', glob($dir.'/*') ?: []);
            @rmdir($dir);
        }
    }
}
