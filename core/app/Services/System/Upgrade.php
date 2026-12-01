<?php

declare(strict_types=1);

namespace App\Services\System;

use App\Models\Meta;
use App\Support\Files;
use App\Support\PanoConfig;
use Illuminate\Database\Migrations\Migrator;

/**
 * Yeni bir sürümün ilk açılışında yapılması gerekenler: veritabanı göçleri ve eski sürümden kalan dosyaların temizliği.
 * Yapıldığı, çalışma klasöründeki küçük bir işaret dosyasına yazılır; sonraki isteklerde veritabanına hiç sorulmaz.
 */
final class Upgrade
{
    /** 3.x sürümüne dönüş bu süre boyunca mümkün kalır; sonra eski yedekler ve kalıntı dosyalar silinir. */
    private const LEGACY_GRACE = 30 * 86400;

    /** 3.x sürümlerinden kalan, artık kullanılmayan dosyalar (panel klasörüne göre). */
    private const LEGACY_FILES = ['lib.php', 'auth.php', 'security.php', 'update.php', 'assets.php', 'index.html', '.pano-lock'];

    public function __construct(private readonly Migrator $migrator, private readonly string $marker, private readonly string $version, private readonly int $schema) {}

    /** Gerekliyse yükseltmeyi çalıştırır. Aynı anda gelen istekler birbirini bekler; iş bir kez yapılır. */
    public function ensure(): void
    {
        if ($this->done()) {
            return;
        }
        $lock = @fopen($this->marker.'.lock', 'c');
        if ($lock) {
            flock($lock, LOCK_EX);
        }
        try {
            clearstatcache();
            if (! $this->done()) {
                $this->migrate();
                $this->cleanUp();
                @file_put_contents($this->marker, $this->stamp(), LOCK_EX);
            }
        } finally {
            if ($lock) {
                flock($lock, LOCK_UN);
                fclose($lock);
            }
        }
    }

    /** Veritabanını güncel şemaya getirir. Tablolar 3.x'ten kalmaysa olduğu gibi kullanılır. */
    public function migrate(): void
    {
        $repository = $this->migrator->getRepository();
        if (! $repository->repositoryExists()) {
            $repository->createRepository();
        }
        $this->migrator->run(database_path('migrations'));
        Meta::write('schema', (string) $this->schema);
    }

    /** Bir sonraki istekte denetim yeniden yapılsın (kurulum ya da veritabanı değiştiğinde). */
    public function forget(): void
    {
        @unlink($this->marker);
    }

    public function schemaVersion(): int
    {
        return (int) Meta::read('schema');
    }

    private function done(): bool
    {
        return @file_get_contents($this->marker) === $this->stamp();
    }

    private function stamp(): string
    {
        return implode('|', [$this->version, $this->schema, PanoConfig::get('db_host'), PanoConfig::get('db_name')]);
    }

    private function cleanUp(): void
    {
        $root = PanoConfig::root();
        // Eski oturum dosyaları yeni sürümde geçersizdir
        Files::removeTree($root.'/.sessions');
        $this->replaceLegacyInstaller($root);
        $this->removeExpiredLegacy($root);
        $this->removeStaleCoreFiles($root);
    }

    /**
     * Eski güncelleyici kurulum sihirbazına dokunmaz (silinmişse geri gelmesin diye). Duruyorsa 3.x'in sihirbazıdır;
     * yeni sürümün giriş noktasıyla değiştirilir, yoksa eski kod yeni panelin yanında çalışmaya devam ederdi.
     */
    private function replaceLegacyInstaller(string $root): void
    {
        $file = $root.'/install.php';
        if (is_file($file) && ! str_contains((string) file_get_contents($file), 'PANO_ENTRY') && is_file(base_path('public/install.php'))) {
            Files::writeAtomic($file, (string) file_get_contents(base_path('public/install.php')));
        }
    }

    /**
     * 3.x'in aldığı yedekler duruyorsa o sürüme dönülebilir; dönüş için 3.x dosyaları da yerinde bırakılır.
     * Süre dolunca yedekler de kalıntılar da silinir.
     */
    private function removeExpiredLegacy(string $root): void
    {
        $remaining = 0;
        foreach (glob(config('pano.backups').'/yedek-v*.zip') ?: [] as $zip) {
            if (filemtime($zip) < time() - self::LEGACY_GRACE) {
                @unlink($zip);
            } else {
                $remaining++;
            }
        }
        if ($remaining > 0) {
            return;
        }
        foreach (self::LEGACY_FILES as $file) {
            @unlink($root.'/'.$file);
        }
        if (is_file($root.'/app/index.php') && is_dir($root.'/app/css')) {
            Files::removeTree($root.'/app');
        }
    }

    /**
     * Eski güncelleyici dosyaları tek tek yazar ve artık pakette olmayanları silmez.
     * Çekirdek klasöründe, kurulu sürümün dosya listesinde bulunmayan ne varsa kaldırılır.
     */
    private function removeStaleCoreFiles(string $root): void
    {
        $manifest = json_decode((string) @file_get_contents($root.'/manifest.json'), true);
        $files = (array) ($manifest['files'] ?? []);
        if (($manifest['version'] ?? '') !== $this->version || ! isset($files['core/bootstrap/app.php']) || base_path() !== $root.'/core') {
            return;
        }
        foreach (Files::walk(base_path()) as $path => $file) {
            if (! isset($files['core/'.$path]) && ! str_starts_with($path, 'bootstrap/cache/')) {
                @unlink($file->getPathname());
            }
        }
    }
}
