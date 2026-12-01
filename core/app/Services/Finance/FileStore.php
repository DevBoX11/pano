<?php

declare(strict_types=1);

namespace App\Services\Finance;

use App\Exceptions\ApiException;
use App\Models\FinFile;
use App\Services\Projects\Quota;
use App\Support\Dates;
use App\Support\PanoConfig;
use App\Support\Workspace;
use Illuminate\Http\UploadedFile;

/**
 * Kayıtlara eklenen fiş, fatura ve dekontlar. Dosyalar panel/finance klasöründe rastgele adlarla durur,
 * doğrudan açılamaz; yalnızca API üzerinden, finans yetkisi olan kullanıcıya verilir.
 */
final class FileStore
{
    private const NAME_PATTERN = '/^[a-f0-9]{24}\.(pdf|jpg|png|webp)$/';

    public const MAX = 12 * 1024 * 1024;

    public function directory(): string
    {
        return PanoConfig::root().'/finance';
    }

    public function path(FinFile $file): ?string
    {
        $path = $this->directory().'/'.$file->name;

        return preg_match(self::NAME_PATTERN, (string) $file->name) === 1 && is_file($path) ? $path : null;
    }

    /** @return list<string> */
    public function files(): array
    {
        $dir = $this->directory();

        return array_values(array_filter(is_dir($dir) ? (scandir($dir) ?: []) : [], fn (string $f) => preg_match(self::NAME_PATTERN, $f) === 1));
    }

    public function store(?UploadedFile $upload, int $entryId, int $userId): FinFile
    {
        if (! Workspace::deny($this->directory(), 0755)) {
            throw ApiException::make(500, "finance klasörüne yazılamıyor. Dosya Yöneticisi'nde panel klasörünün izinlerini kontrol et.");
        }
        if ($upload === null || ! $upload->isValid()) {
            throw ApiException::make(400, 'Dosya yüklenemedi.');
        }
        if ($upload->getSize() > self::MAX) {
            throw ApiException::make(413, "Dosya 12 MB'tan büyük olamaz.");
        }
        // Tür, dosyanın adından değil içeriğinden okunur
        $mime = (string) (new \finfo(FILEINFO_MIME_TYPE))->file($upload->getPathname());
        $ext = Ledger::FILE_TYPES[$mime] ?? null;
        if ($ext === null) {
            throw ApiException::make(415, 'Sadece PDF, JPG, PNG ve WEBP eklenebilir.');
        }
        $name = bin2hex(random_bytes(12)).'.'.$ext;
        $size = (int) $upload->getSize();
        app(Quota::class)->ensure($size);
        $original = mb_substr(preg_replace('/[\x00-\x1F\x7F\/\\\\]+/u', '', $upload->getClientOriginalName()) ?: 'belge.'.$ext, 0, 160);
        try {
            $upload->move($this->directory(), $name);
        } catch (\Throwable) {
            throw ApiException::make(500, 'Dosya kaydedilemedi.');
        }

        return FinFile::query()->create([
            'entry_id' => $entryId, 'name' => $name, 'original' => $original, 'mime' => $mime, 'size' => $size,
            'created_by' => $userId, 'created_at' => Dates::now(),
        ]);
    }

    public function remove(FinFile $file): void
    {
        if (($path = $this->path($file)) !== null) {
            @unlink($path);
        }
        $file->delete();
    }
}
