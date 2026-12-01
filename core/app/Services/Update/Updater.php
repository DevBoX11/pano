<?php

declare(strict_types=1);

namespace App\Services\Update;

use App\Support\Files;
use App\Support\Workspace;
use RuntimeException;

/**
 * Panel içinden güncelleme ve geri dönüş.
 *
 * Uygulamanın kendisi (core/) tek parça değiştirilir: yeni sürüm önce kenarda eksiksiz hazırlanır ve doğrulanır,
 * sonra klasör adı değiştirilerek yerine konur. Böylece yarım kalmış bir güncelleme paneli bozamaz ve
 * önceki sürüm, yedekler klasöründe olduğu gibi durur; geri dönüş aynı işlemin tersidir.
 * Kullanıcı verisine (veritabanı, uploads/, config.php) güncelleme hiçbir zaman dokunmaz.
 */
final class Updater
{
    private const SNAPSHOT = '/^yedek-v([0-9.]+)-(\d{8})-(\d{6})$/';

    /** 3.x sürümlerinin aldığı zip yedekleri. */
    private const LEGACY_BACKUP = '/^yedek-v([0-9.]+)-(\d{8})-(\d{6})\.zip$/';

    public function __construct(
        private readonly string $root,
        private readonly string $core,
        private readonly string $backups,
        private readonly string $staging,
        private readonly string $pending,
        private readonly string $version,
        private readonly int $keep,
    ) {}

    public function available(): bool
    {
        return class_exists(\ZipArchive::class);
    }

    /** Yüklenen ya da indirilen, uygulanmayı bekleyen paketin yolu. */
    public function pendingFile(): string
    {
        return $this->pending;
    }

    /**
     * Bekleyen paketi doğrular ve özetini döner. Paket geçersizse silinir.
     *
     * @return array{sha: string, summary: array<string, mixed>}
     */
    public function inspectPending(): array
    {
        try {
            $package = ReleasePackage::open($this->pending);
            try {
                $package->verify();
                $summary = $package->summary($this->version);
            } finally {
                $package->close();
            }
        } catch (\Throwable $e) {
            $this->discardPending();
            throw $e;
        }

        return ['sha' => (string) hash_file('sha256', $this->pending), 'summary' => $summary];
    }

    public function discardPending(): void
    {
        @unlink($this->pending);
    }

    /**
     * Paketi kurar.
     *
     * @return array{version: string, files: int, backup: string}
     */
    public function apply(string $file): array
    {
        @set_time_limit(300);
        $package = ReleasePackage::open($file);
        try {
            return $package->hasCore() ? $this->install($package) : $this->installLegacy($package);
        } finally {
            $package->close();
            $this->refresh();
        }
    }

    /**
     * Yedekteki sürüme döner. Şimdiki sürüm önce yedeğe alınır; geri dönüş de geri alınabilir.
     *
     * @return array{version: string, files: int, backup: string}|null Yedek bulunamazsa null
     */
    public function rollback(string $name): ?array
    {
        @set_time_limit(300);
        try {
            if (preg_match(self::LEGACY_BACKUP, $name) && is_file($this->backups.'/'.$name)) {
                $package = ReleasePackage::open($this->backups.'/'.$name, local: true);
                try {
                    return $this->installLegacy($package);
                } finally {
                    $package->close();
                }
            }
            if (preg_match(self::SNAPSHOT, $name) && is_dir($this->backups.'/'.$name.'/core')) {
                return $this->restoreSnapshot($name);
            }

            return null;
        } finally {
            $this->refresh();
        }
    }

    /** @return list<array{name: string, version: string, created: string, size: int}> Geri dönülebilecek sürümler, en yenisi başta */
    public function backups(): array
    {
        $out = [];
        foreach (glob($this->backups.'/yedek-v*') ?: [] as $path) {
            $name = basename($path);
            if (is_file($path) && preg_match(self::LEGACY_BACKUP, $name, $m)) {
                $size = (int) filesize($path);
            } elseif (is_dir($path.'/core') && preg_match(self::SNAPSHOT, $name, $m)) {
                $size = (int) ($this->snapshotInfo($name)['size'] ?? 0);
            } else {
                continue;
            }
            $created = \DateTimeImmutable::createFromFormat('Ymd His', $m[2].' '.$m[3], new \DateTimeZone('UTC'));
            $out[] = ['name' => $name, 'version' => $m[1], 'created' => $created ? $created->format('Y-m-d\TH:i:s\Z') : '', 'size' => $size];
        }
        usort($out, fn ($a, $b) => strcmp($b['created'], $a['created']));

        return $out;
    }

    /** Laravel tabanlı paket: core/ kenarda hazırlanır, doğrulanır ve tek hamlede yerine konur. */
    private function install(ReleasePackage $package): array
    {
        $stage = $this->staging.'/'.bin2hex(random_bytes(6));
        try {
            $rootFiles = [];
            $count = 0;
            foreach ($package->files() as $path => $data) {
                if (str_starts_with($path, 'core/')) {
                    $this->write($stage.'/'.$path, $data, $path);
                } else {
                    $rootFiles[$path] = $data;
                }
                $count++;
            }
            if (! is_file($stage.'/core/vendor/autoload.php') || ! is_file($stage.'/core/bootstrap/app.php')) {
                throw new RuntimeException('Paket eksik: uygulama çekirdeği bulunamadı.');
            }
            $backup = $this->snapshot();
            if (! @rename($stage.'/core', $this->core)) {
                @rename($this->backups.'/'.$backup.'/core', $this->core); // eski sürümü yerine geri koy
                throw new RuntimeException('Yeni sürüm yerine konamadı. Panel klasörünün izinlerini kontrol et.');
            }
            foreach ($rootFiles as $path => $data) {
                if ($path !== 'install.php') { // kurulum sihirbazı güncellemeyle geri gelmesin
                    $this->write($this->root.'/'.$path, $data, $path);
                }
            }
            $this->writeManifest($package->manifest);
            $this->prune();

            return ['version' => $package->version(), 'files' => $count, 'backup' => $backup];
        } finally {
            Files::removeTree($stage);
        }
    }

    /**
     * 3.x biçimindeki paket ya da yedek: dosyalar panel klasörüne tek tek yazılır ve panel eski sürüme döner.
     * 4.x çekirdeği yerinde kalır (kullanılmaz); eski panel sonraki güncellemede onu yeniden kullanır.
     */
    private function installLegacy(ReleasePackage $package): array
    {
        $package->verify(); // yazmaya başlamadan önce hepsini doğrula
        $count = 0;
        foreach ($package->files() as $path => $data) {
            if (str_starts_with($path, 'core/') || (! $package->isBackup() && $path === 'install.php')) {
                continue;
            }
            $this->write($this->root.'/'.$path, $data, $path);
            $count++;
        }
        if (! $package->isBackup()) {
            $this->writeManifest($package->manifest);
        }

        return ['version' => $package->version(), 'files' => $count, 'backup' => ''];
    }

    private function restoreSnapshot(string $name): array
    {
        $source = $this->backups.'/'.$name;
        $info = $this->snapshotInfo($name);
        $backup = $this->snapshot();
        if (! @rename($source.'/core', $this->core)) {
            @rename($this->backups.'/'.$backup.'/core', $this->core);
            throw new RuntimeException('Yedekteki sürüm yerine konamadı. Panel klasörünün izinlerini kontrol et.');
        }
        foreach (Files::walk($source.'/root') as $path => $file) {
            $this->write($this->root.'/'.$path, (string) file_get_contents($file->getPathname()), $path);
        }
        Files::removeTree($source);
        $this->prune();

        return ['version' => (string) ($info['version'] ?? ''), 'files' => (int) ($info['files'] ?? 0), 'backup' => $backup];
    }

    /** Şimdiki sürümü yedekler klasörüne taşır (core/) ve kök dosyalarını kopyalar. Yedeğin adını döner. */
    private function snapshot(): string
    {
        if (! Workspace::deny($this->backups, 0755)) {
            throw new RuntimeException('backups klasörü oluşturulamadı. Panel klasörünün izinlerini 755 yap.');
        }
        do {
            $name = sprintf('yedek-v%s-%s', preg_replace('/[^0-9.]/', '', $this->version), gmdate('Ymd-His'));
            $dir = $this->backups.'/'.$name;
        } while (file_exists($dir) && sleep(1) === 0);

        [$files, $bytes] = Files::measure($this->core);
        foreach ($this->rootFiles() as $path) {
            if (is_file($this->root.'/'.$path)) {
                $this->write($dir.'/root/'.$path, (string) file_get_contents($this->root.'/'.$path), $path);
            }
        }
        $this->write($dir.'/release.json', (string) json_encode([
            'version' => $this->version, 'created' => gmdate('c'), 'files' => $files, 'size' => $bytes,
        ]), 'release.json');
        if (! @rename($this->core, $dir.'/core')) {
            Files::removeTree($dir);
            throw new RuntimeException('Şimdiki sürüm yedeğe alınamadı. Panel klasörünün izinlerini kontrol et.');
        }

        return $name;
    }

    /** @return list<string> Panel klasöründe duran (core/ dışındaki) uygulama dosyaları */
    private function rootFiles(): array
    {
        $manifest = json_decode((string) @file_get_contents($this->root.'/manifest.json'), true);
        $paths = array_filter(array_keys((array) ($manifest['files'] ?? [])), fn ($p) => ! str_starts_with((string) $p, 'core/'));

        return array_values(array_unique(array_merge(array_map('strval', $paths), ['manifest.json', 'index.php', 'api.php', 'asset.php', 'oauth.php', 'mcp.php', '.htaccess'])));
    }

    /** @return array<string, mixed> */
    private function snapshotInfo(string $name): array
    {
        return (array) json_decode((string) @file_get_contents($this->backups.'/'.$name.'/release.json'), true);
    }

    /** En yeni birkaç sürüm yedeği dışındakileri siler. */
    private function prune(): void
    {
        $snapshots = array_values(array_filter($this->backups(), fn ($b) => preg_match(self::SNAPSHOT, $b['name']) === 1));
        foreach (\array_slice($snapshots, $this->keep) as $old) {
            Files::removeTree($this->backups.'/'.$old['name']);
        }
    }

    /** @param array<string, mixed> $manifest */
    private function writeManifest(array $manifest): void
    {
        @file_put_contents($this->root.'/manifest.json', json_encode($manifest, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT));
    }

    private function write(string $target, string $data, string $label): void
    {
        if (! Files::writeAtomic($target, $data)) {
            throw new RuntimeException("Dosya yazılamadı: {$label}. Panel klasörünün izinlerini kontrol et.");
        }
    }

    /** PHP'nin derlenmiş kod ve dosya bilgisi önbelleklerini temizler; sonraki istek yeni dosyaları görür. */
    private function refresh(): void
    {
        if (\function_exists('opcache_reset')) {
            @opcache_reset();
        }
        clearstatcache();
    }
}
