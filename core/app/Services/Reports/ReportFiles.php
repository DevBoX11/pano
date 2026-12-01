<?php

declare(strict_types=1);

namespace App\Services\Reports;

use App\Exceptions\ApiException;
use App\Support\PanoConfig;
use App\Support\Workspace;
use Illuminate\Http\UploadedFile;

/**
 * Rapor PDF'leri. Dosyalar panel/reports klasöründe rastgele adlarla durur; klasör .htaccess ile dışarıya kapalıdır.
 * PDF'ler yalnızca API'den (report_file), giriş yapmış kullanıcıya verilir.
 */
final class ReportFiles
{
    public const NAME_PATTERN = '/^[a-f0-9]{24}\.pdf$/';

    public const MAX = 100 * 1024 * 1024;

    /**
     * Sunucunun PHP yükleme sınırı (upload_max_filesize ve post_max_size'ın küçüğü), bayt. 0: sınır yok.
     * Paylaşımlı sunucularda bu sınır panelin 100 MB'ından düşük olabilir; hPanel → PHP Yapılandırması'ndan yükseltilir.
     */
    public static function serverLimit(): int
    {
        $limits = array_filter([self::bytes((string) ini_get('upload_max_filesize')), self::bytes((string) ini_get('post_max_size'))], fn (int $b) => $b > 0);

        return $limits === [] ? 0 : min($limits);
    }

    public static function bytes(string $ini): int
    {
        $ini = trim($ini);
        if (preg_match('/^(\d+)\s*([kmg]?)/i', $ini, $m) !== 1) {
            return 0;
        }

        return (int) $m[1] * match (strtolower($m[2])) {
            'g' => 1024 ** 3,
            'm' => 1024 ** 2,
            'k' => 1024,
            default => 1,
        };
    }

    /** Sunucu sınırı panelin sınırından düşükse kullanıcıya gösterilecek açıklama. */
    public static function serverLimitMessage(): string
    {
        $limit = self::serverLimit();

        return 'Sunucunun yükleme sınırı '.(int) round($limit / 1048576)." MB. hPanel → PHP Yapılandırması'ndan upload_max_filesize ve post_max_size değerlerini en az 110M yap.";
    }

    public function directory(): string
    {
        return PanoConfig::root().'/reports';
    }

    public function path(string $name): ?string
    {
        $path = $this->directory().'/'.$name;

        return preg_match(self::NAME_PATTERN, $name) === 1 && is_file($path) ? $path : null;
    }

    /** @return list<string> */
    public function files(): array
    {
        $dir = $this->directory();

        return array_values(array_filter(is_dir($dir) ? (scandir($dir) ?: []) : [], fn (string $f) => preg_match(self::NAME_PATTERN, $f) === 1));
    }

    /**
     * Yüklenen dosyayı denetler: boyut, PDF imzası (ilk 1024 baytta "%PDF-"), içerik türü ve dosya sonu ("%%EOF").
     *
     * @return array{tmp: string, size: int, sha256: string}
     */
    public function inspect(?UploadedFile $upload): array
    {
        if ($upload === null) {
            throw ApiException::make(400, '"file" alanında PDF dosyası gönder.');
        }
        if (! $upload->isValid()) {
            throw \in_array($upload->getError(), [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)
                ? ApiException::make(413, 'PDF sunucunun yükleme sınırını aştı. '.self::serverLimitMessage())
                : ApiException::make(400, 'Dosya yüklenemedi.');
        }
        $tmp = $upload->getPathname();
        $size = (int) $upload->getSize();
        if ($size > self::MAX) {
            throw ApiException::make(413, "PDF 100 MB'tan büyük olamaz.");
        }
        if ($size < 64) {
            throw ApiException::make(415, 'Dosya geçerli bir PDF değil.');
        }
        $fh = @fopen($tmp, 'rb');
        if ($fh === false) {
            throw ApiException::make(400, 'Dosya okunamadı.');
        }
        $head = (string) fread($fh, 1024);
        fseek($fh, max(0, $size - 2048));
        $tail = (string) fread($fh, 2048);
        fclose($fh);
        $mime = (string) (new \finfo(FILEINFO_MIME_TYPE))->file($tmp);
        if (! str_contains($head, '%PDF-') || $mime !== 'application/pdf') {
            throw ApiException::make(415, 'Yalnızca PDF yüklenebilir; dosyanın içeriği PDF değil.');
        }
        if (! str_contains($tail, '%%EOF')) {
            throw ApiException::make(415, 'PDF eksik ya da bozuk görünüyor (dosya sonu yok). Yeniden gönder.');
        }

        return ['tmp' => $tmp, 'size' => $size, 'sha256' => (string) hash_file('sha256', $tmp)];
    }

    /** Denetlenmiş dosyayı rastgele adla klasöre taşır. @return string Dosya adı */
    public function store(UploadedFile $upload): string
    {
        if (! Workspace::deny($this->directory(), 0755)) {
            throw ApiException::make(500, "reports klasörüne yazılamıyor. Dosya Yöneticisi'nde panel klasörünün izinlerini kontrol et.");
        }
        $name = bin2hex(random_bytes(12)).'.pdf';
        try {
            $upload->move($this->directory(), $name);
        } catch (\Throwable) {
            throw ApiException::make(500, 'PDF kaydedilemedi.');
        }

        return $name;
    }

    public function remove(string $name): void
    {
        if (($path = $this->path($name)) !== null) {
            @unlink($path);
        }
    }
}
