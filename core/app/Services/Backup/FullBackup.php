<?php

declare(strict_types=1);

namespace App\Services\Backup;

use App\Models\Project;
use App\Services\Images\ImageStore;
use App\Services\Projects\ProjectContext;
use RuntimeException;
use ZipArchive;

/**
 * Tam yedek (sistem yöneticisi, felaket kurtarma): her proje için ayrı bir proje yedeği, tek bir zip içinde.
 * Geri yükleme proje proje yapılır: içteki zip'ler Proje ayarları → Veri yedeği ile yüklenir.
 */
final class FullBackup
{
    public function __construct(private readonly DataBackup $data, private readonly ImageStore $images, private readonly ProjectContext $context) {}

    public function build(): string
    {
        if (! class_exists(ZipArchive::class)) {
            throw new RuntimeException('Sunucuda zip eklentisi kapalı.');
        }
        $this->images->ensureDirectory();
        $path = $this->images->directory().'/_tam-yedek-'.bin2hex(random_bytes(6)).'.zip';
        $zip = new ZipArchive;
        if ($zip->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new RuntimeException('Yedek dosyası oluşturulamadı.');
        }
        $parts = [];
        $index = [];
        try {
            foreach (Project::query()->orderBy('id')->get() as $p) {
                $part = $this->context->run((int) $p->id, fn () => $this->data->build());
                $parts[] = $part;
                $slug = trim((string) preg_replace('/[^a-z0-9]+/', '-', strtolower((string) iconv('UTF-8', 'ASCII//TRANSLIT', (string) $p->name))), '-') ?: 'proje';
                $file = 'projeler/p'.$p->id.'-'.$slug.'.zip';
                $zip->addFile($part, $file);
                $index[] = ['id' => (int) $p->id, 'name' => (string) $p->name, 'file' => $file];
            }
            $zip->addFromString('index.json', (string) json_encode(['app' => 'moganbox-pano', 'kind' => 'full-backup', 'version' => config('pano.version'), 'created' => gmdate('c'), 'projects' => $index], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
            $zip->close();
        } finally {
            foreach ($parts as $part) {
                @unlink($part);
            }
        }

        return $path;
    }
}
