<?php

declare(strict_types=1);

namespace App\Services\Images;

use App\Exceptions\ApiException;
use App\Models\Image;
use App\Services\Projects\Quota;
use App\Support\Dates;
use App\Support\Workspace;
use Illuminate\Http\UploadedFile;

/**
 * Panoya yüklenen görseller. Dosyalar uploads/ klasöründe rastgele adlarla durur ve doğrudan açılamaz;
 * yalnızca API üzerinden, giriş yapmış kullanıcıya ya da geçerli bir paylaşım bağlantısına verilir.
 */
final class ImageStore
{
    private const NAME_PATTERN = '/^[a-f0-9]{24}\.(webp|jpg|png|gif)$/';

    public function directory(): string
    {
        return (string) config('pano.uploads');
    }

    /** Klasörü hazırlar ve dışarıya kapatır. Yazılamıyorsa false. */
    public function ensureDirectory(): bool
    {
        return Workspace::deny($this->directory(), 0755);
    }

    public function validName(string $name): bool
    {
        return preg_match(self::NAME_PATTERN, $name) === 1;
    }

    /** Görselin tam yolu; ad geçersizse ya da dosya yoksa null. */
    public function path(string $name): ?string
    {
        $path = $this->directory().'/'.$name;

        return $this->validName($name) && is_file($path) ? $path : null;
    }

    public function mime(string $name): string
    {
        return (string) array_search(pathinfo($name, PATHINFO_EXTENSION), config('pano.images'), true);
    }

    /** @return list<string> Klasördeki bütün görsel dosyaları */
    public function files(): array
    {
        $dir = $this->directory();

        return array_values(array_filter(is_dir($dir) ? (scandir($dir) ?: []) : [], fn (string $f) => $this->validName($f)));
    }

    /**
     * Yüklenen görseli doğrular ve kaydeder. Dosya adına ve tarayıcının bildirdiği türe güvenilmez:
     * tür dosyanın içeriğinden okunur ve gerçekten görsel olduğu ayrıca denetlenir.
     *
     * @return string Kaydedilen dosyanın adı
     */
    public function store(?UploadedFile $file, int $userId): string
    {
        if (! $this->ensureDirectory()) {
            throw ApiException::make(500, "uploads klasörüne yazılamıyor. Dosya Yöneticisi'nde panel/uploads klasörünün izinlerini 755 yap.");
        }
        if ($file === null || ! $file->isValid()) {
            throw ApiException::make(400, 'Görsel yüklenemedi.');
        }
        if ($file->getSize() > (int) config('pano.limits.image')) {
            throw ApiException::make(413, "Görsel 12 MB'tan büyük olamaz.");
        }
        $mime = (string) (new \finfo(FILEINFO_MIME_TYPE))->file($file->getPathname());
        $extension = config('pano.images')[$mime] ?? null;
        $size = @getimagesize($file->getPathname());
        if (! $size || ($size[0] ?? 0) < 1 || ($size[1] ?? 0) < 1 || ($size['mime'] ?? '') !== $mime) {
            $extension = null;
        }
        if ($extension === null) {
            throw ApiException::make(415, 'Sadece WEBP, JPG, PNG ve GIF yüklenebilir.');
        }
        $name = bin2hex(random_bytes(12)).'.'.$extension;
        $bytes = (int) $file->getSize();
        app(Quota::class)->ensure($bytes);
        try {
            $file->move($this->directory(), $name);
        } catch (\Throwable) {
            throw ApiException::make(500, 'Görsel kaydedilemedi.');
        }
        Image::query()->insert(['file_name' => $name, 'mime' => $mime, 'size_bytes' => $bytes, 'uploaded_by' => $userId, 'created_at' => Dates::now()]);

        return $name;
    }
}
