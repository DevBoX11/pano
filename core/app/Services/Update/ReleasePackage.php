<?php

declare(strict_types=1);

namespace App\Services\Update;

use RuntimeException;
use ZipArchive;

/**
 * Bir sürüm paketi (zip): uygulama dosyaları ve hepsinin SHA-256 özetini taşıyan manifest.json.
 * Paket, GitHub yayınından indirilir ya da elle yüklenir; içindeki her dosya yazılmadan önce özetiyle doğrulanır.
 */
final class ReleasePackage
{
    private const APP = 'moganbox-pano';

    /** Paketlerin yazabileceği dosya türleri. */
    private const EXTENSIONS = ['php', 'html', 'js', 'css', 'json', 'txt', 'md', 'svg', 'png', 'webp', 'ico', 'woff2'];

    /** Kullanıcı verisi ve çalışma klasörleri: hiçbir paket buralara yazamaz. */
    private const PROTECTED = ['uploads/', 'backups/', 'storage/', 'finance/', 'reports/'];

    private function __construct(
        private readonly ZipArchive $zip,
        private readonly string $prefix,
        /** @var array<string, mixed> */
        public readonly array $manifest,
    ) {}

    /**
     * Zip dosyasını açar ve manifest'i okur (dosya özetleri okuma sırasında doğrulanır).
     *
     * $local: panelin kendi aldığı yedek (sunucudaki kapalı klasörden); dışarıdan gelmediği için imza aranmaz.
     */
    public static function open(string $file, bool $local = false): self
    {
        if (! class_exists(ZipArchive::class)) {
            throw new RuntimeException('Sunucuda zip eklentisi kapalı.');
        }
        $zip = new ZipArchive;
        if ($zip->open($file) !== true) {
            throw new RuntimeException('Zip dosyası açılamadı. Dosya bozuk olabilir, tekrar indirip dene.');
        }
        $prefix = null;
        foreach (['panel/', ''] as $candidate) {
            if ($zip->locateName($candidate.'manifest.json') !== false) {
                $prefix = $candidate;
                break;
            }
        }
        if ($prefix === null) {
            $zip->close();
            throw new RuntimeException('Bu zip bir panel sürümü değil (manifest.json bulunamadı).');
        }
        $raw = (string) $zip->getFromName($prefix.'manifest.json');
        if (! $local) {
            try {
                self::checkSignature($raw, $zip->getFromName($prefix.'manifest.sig'));
            } catch (RuntimeException $e) {
                $zip->close();
                throw $e;
            }
        }
        $manifest = json_decode($raw, true);
        if (! \is_array($manifest) || ($manifest['app'] ?? '') !== self::APP || ! preg_match('/^\d+(\.\d+){1,3}$/', (string) ($manifest['version'] ?? ''))
            || ! \is_array($manifest['files'] ?? null) || ! $manifest['files']) {
            $zip->close();
            throw new RuntimeException('manifest.json okunamadı ya da eksik.');
        }
        if (! empty($manifest['min_php']) && version_compare(PHP_VERSION, (string) $manifest['min_php'], '<')) {
            $zip->close();
            throw new RuntimeException("Bu sürüm PHP {$manifest['min_php']} veya üstünü istiyor; sunucuda ".PHP_VERSION.' var.');
        }
        foreach (array_keys($manifest['files']) as $path) {
            if (! self::safePath((string) $path)) {
                $zip->close();
                throw new RuntimeException("Güvenli olmayan dosya yolu: {$path}");
            }
        }

        return new self($zip, $prefix, $manifest);
    }

    /**
     * Manifest, yayıncının anahtarıyla (Ed25519) imzalanmış olmalı. Manifest her dosyanın SHA-256 özetini
     * taşıdığı için imza bütün paketi kapsar: tek bir bayt değişse kurulum durur.
     */
    public static function checkSignature(string $manifest, string|false $signature): void
    {
        $keys = array_values(array_filter((array) config('pano.update_keys', []), 'is_string'));
        if ($keys === []) {
            return; // geliştirme ortamı: anahtar tanımlı değil
        }
        if (! \function_exists('sodium_crypto_sign_verify_detached')) {
            throw new RuntimeException('Sunucuda sodium eklentisi kapalı; paketin imzası doğrulanamıyor. hPanel > PHP Yapılandırması > PHP Eklentileri bölümünden "sodium"u aç.');
        }
        $sig = $signature === false ? false : base64_decode(trim($signature), true);
        if ($sig === false || \strlen($sig) !== SODIUM_CRYPTO_SIGN_BYTES) {
            throw new RuntimeException('Bu paket imzalı değil. Yalnızca güncelleme deposunun imzalı yayınlarından indirilen paketler kurulabilir.');
        }
        foreach ($keys as $key) {
            $pk = base64_decode($key, true);
            if ($pk !== false && \strlen($pk) === SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES && sodium_crypto_sign_verify_detached($sig, $manifest, $pk)) {
                return;
            }
        }
        throw new RuntimeException('Paketin imzası tutmuyor: dosya değiştirilmiş ya da güncelleme deposundan gelmiyor. Kurulmadı.');
    }

    public function version(): string
    {
        return (string) $this->manifest['version'];
    }

    /** Eski sürümlerin (3.x) kendi aldığı yedek mi? */
    public function isBackup(): bool
    {
        return ! empty($this->manifest['backup']);
    }

    /** Laravel tabanlı (4.0 ve sonrası) bir paket mi? */
    public function hasCore(): bool
    {
        return isset($this->manifest['files']['core/bootstrap/app.php']);
    }

    /**
     * Paketteki dosyaları sırayla verir; her dosya özetiyle doğrulanır.
     *
     * @return \Generator<string, string> yol => içerik
     */
    public function files(): \Generator
    {
        foreach ($this->manifest['files'] as $path => $hash) {
            $path = (string) $path;
            $data = $this->zip->getFromName($this->prefix.$path);
            if ($data === false) {
                throw new RuntimeException("Zip içinde eksik dosya: {$path}");
            }
            if (! hash_equals((string) $hash, hash('sha256', $data))) {
                throw new RuntimeException("Dosya bozuk ya da değiştirilmiş: {$path}");
            }
            yield $path => $data;
        }
    }

    /** Bütün dosyaları doğrular (yazmadan). */
    public function verify(): void
    {
        foreach ($this->files() as $_) {
            // files() her dosyayı okurken doğrular
        }
    }

    /** Kullanıcıya gösterilen özet. */
    public function summary(string $currentVersion): array
    {
        return [
            'version' => $this->version(),
            'current' => $currentVersion,
            'compare' => version_compare($this->version(), $currentVersion),
            'released' => (string) ($this->manifest['released'] ?? ''),
            'changes' => \array_slice(array_values(array_map('strval', (array) ($this->manifest['changes'] ?? []))), 0, 30),
            'files' => \count($this->manifest['files']),
        ];
    }

    public function close(): void
    {
        @$this->zip->close();
    }

    /** Paketin yazabileceği yollar: yalnızca uygulama dosyaları. */
    public static function safePath(string $path): bool
    {
        if ($path === '' || $path[0] === '/' || str_contains($path, '\\') || str_contains($path, "\0")) {
            return false;
        }
        foreach (explode('/', $path) as $segment) {
            if ($segment === '' || $segment === '.' || $segment === '..') {
                return false;
            }
        }
        foreach (self::PROTECTED as $dir) {
            if (str_starts_with($path, $dir)) {
                return false;
            }
        }
        if ($path === 'config.php') {
            return false;
        }
        if (basename($path) === '.htaccess') {
            return true;
        }

        return \in_array(strtolower(pathinfo($path, PATHINFO_EXTENSION)), self::EXTENSIONS, true);
    }
}
