<?php

declare(strict_types=1);

namespace App\Support;

/**
 * Panelin kurulum ayarları: kök klasördeki config.php (veritabanı bilgileri ve uygulama anahtarı).
 *
 * Laravel'in .env dosyası yerine bu dosya kullanılır; böylece eski sürümlerden yükseltmede hiçbir ayar taşınmaz
 * ve paylaşımlı sunucuda gizli bilgiler tek bir, web'den erişilemeyen PHP dosyasında durur.
 */
final class PanoConfig
{
    private const PLACEHOLDER_PASSWORD = 'BURAYA_SIFRE';

    /** @var array<string, mixed>|false|null false: henüz okunmadı */
    private static array|false|null $cache = false;

    private static ?string $key = null;

    /** Panelin kök klasörü (index.php, config.php, uploads/ burada). */
    public static function root(): string
    {
        $root = \defined('PANO_ROOT') ? \PANO_ROOT : (getenv('PANO_ROOT') ?: \dirname(__DIR__, 3));

        return rtrim((string) $root, '/');
    }

    public static function file(): string
    {
        return self::root().'/config.php';
    }

    /** Yazılabilir çalışma klasörü (oturumlar, önbellek, günlükler, şifreli kod dosyaları). */
    public static function storage(): string
    {
        return self::root().'/storage';
    }

    /** config.php varsa ve doldurulmuşsa ayarları döndürür. */
    public static function load(): ?array
    {
        if (self::$cache !== false) {
            return self::$cache;
        }
        $file = self::file();
        $c = is_file($file) ? (include $file) : null;
        $valid = \is_array($c) && ! empty($c['db_name']) && ! empty($c['db_user']) && ($c['db_pass'] ?? '') !== self::PLACEHOLDER_PASSWORD;

        return self::$cache = $valid ? $c : null;
    }

    public static function installed(): bool
    {
        return self::load() !== null;
    }

    public static function get(string $key, mixed $default = null): mixed
    {
        return (self::load() ?? [])[$key] ?? $default;
    }

    /** config.php dosyasını yazar (izin 600). Verilmeyen app_key korunur. */
    public static function write(array $c): bool
    {
        $current = self::load() ?? [];
        $data = [
            'db_host' => (string) ($c['db_host'] ?? 'localhost'),
            'db_port' => (int) ($c['db_port'] ?? 3306),
            'db_name' => (string) $c['db_name'],
            'db_user' => (string) $c['db_user'],
            'db_pass' => (string) $c['db_pass'],
            // Gizli değerleri (2FA anahtarları, GitHub tokenı) şifreleyen anahtar. Silinirse onlar okunamaz.
            'app_key' => (string) ($c['app_key'] ?? $current['app_key'] ?? ''),
        ];
        foreach (['gh_api_base'] as $extra) {
            if (isset($c[$extra]) || isset($current[$extra])) {
                $data[$extra] = (string) ($c[$extra] ?? $current[$extra]);
            }
        }
        $body = "<?php\n// Panel ayarları — kurulum tarafından oluşturuldu (".gmdate('Y-m-d H:i')." UTC)\n"
            ."// Bu dosyayı kimseyle paylaşma.\nreturn ".var_export($data, true).";\n";
        $file = self::file();
        $ok = @file_put_contents($file, $body, LOCK_EX) !== false;
        if ($ok) {
            @chmod($file, 0600); // sadece sunucudaki PHP okuyabilsin
            if (\function_exists('opcache_invalidate')) {
                @opcache_invalidate($file, true);
            }
            self::forget();
        }

        return $ok;
    }

    public static function forget(): void
    {
        self::$cache = false;
        self::$key = null;
        clearstatcache();
    }

    /**
     * 32 baytlık uygulama anahtarı.
     * Önce config.php'ye bakılır; yoksa bir kez üretilir. config.php yazılabiliyorsa oraya, değilse
     * çalışma klasöründeki anahtar dosyasına kaydedilir (kurulumdan önce de oturum açılabilsin diye).
     */
    public static function appKey(): string
    {
        if (self::$key !== null) {
            return self::$key;
        }
        if (($k = self::decodeKey(self::get('app_key'))) !== null) {
            return self::$key = $k;
        }
        $dir = self::storage();
        if (! is_dir($dir)) {
            @mkdir($dir, 0700, true);
        }
        // Aynı anda gelen iki istek iki farklı anahtar üretmesin
        $lock = @fopen($dir.'/.key.lock', 'c');
        if ($lock) {
            flock($lock, LOCK_EX);
        }
        try {
            self::forget();
            if (($k = self::decodeKey(self::get('app_key'))) !== null) {
                return self::$key = $k;
            }
            $keyFile = $dir.'/.app-key';
            $k = self::decodeKey(is_file($keyFile) ? trim((string) file_get_contents($keyFile)) : null);
            if ($k === null) {
                $k = random_bytes(32);
                @file_put_contents($keyFile, base64_encode($k), LOCK_EX);
                @chmod($keyFile, 0600);
            }
            if (($c = self::load()) !== null) {
                $c['app_key'] = base64_encode($k);
                self::write($c);
            }

            return self::$key = $k;
        } finally {
            if ($lock) {
                flock($lock, LOCK_UN);
                fclose($lock);
            }
        }
    }

    /** Uygulama anahtarı kalıcı yerinde (config.php) mi duruyor? */
    public static function keyStoredInConfig(): bool
    {
        return self::decodeKey(self::get('app_key')) !== null;
    }

    private static function decodeKey(mixed $value): ?string
    {
        $raw = \is_string($value) ? base64_decode($value, true) : false;

        return (\is_string($raw) && \strlen($raw) === 32) ? $raw : null;
    }
}
