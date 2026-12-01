<?php

declare(strict_types=1);

namespace App\Http;

use App\Exceptions\ApiException;
use Illuminate\Http\Request;

/**
 * İstekle gelen veriye tür güvenli erişim. Değerler olduğu gibi okunur (kırpılmaz, boş metin null yapılmaz);
 * beklenen türde olmayan değer varsayılana düşer.
 */
final class Input
{
    /** @param array<array-key, mixed> $data */
    public function __construct(private readonly array $data) {}

    /** JSON gövdesi. Sınırı aşan gövde 413 ile reddedilir. */
    public static function json(Request $request): self
    {
        $raw = (string) $request->getContent();
        if (\strlen($raw) > (int) config('pano.limits.board')) {
            throw ApiException::make(413, 'Pano çok büyük.');
        }
        $data = json_decode($raw, true);

        return new self(\is_array($data) ? $data : []);
    }

    /** Adres satırındaki parametreler. */
    public static function query(Request $request): self
    {
        return new self($request->query->all());
    }

    /** Form alanları (dosya yüklemelerinde). */
    public static function form(Request $request): self
    {
        return new self($request->request->all());
    }

    /** @return array<array-key, mixed> */
    public function all(): array
    {
        return $this->data;
    }

    public function has(string $key): bool
    {
        return isset($this->data[$key]);
    }

    public function raw(string $key, mixed $default = null): mixed
    {
        return $this->data[$key] ?? $default;
    }

    public function str(string $key, string $default = ''): string
    {
        $v = $this->data[$key] ?? null;

        return \is_scalar($v) ? (string) $v : $default;
    }

    public function int(string $key, int $default = 0): int
    {
        $v = $this->data[$key] ?? null;

        return \is_scalar($v) ? (int) $v : $default;
    }

    /** Boş olmayan her değer (true, 1, "1"…) evet sayılır. */
    public function flag(string $key): bool
    {
        return ! empty($this->data[$key]);
    }

    /** @return array<array-key, mixed>|null */
    public function arr(string $key): ?array
    {
        $v = $this->data[$key] ?? null;

        return \is_array($v) ? $v : null;
    }

    /** Pano numarası: verilmemişse ya da geçersizse 1. */
    public function board(): int
    {
        return max(0, $this->int('board', 0)); // 0: projenin ilk panosu (Boards::id)
    }

    /** Belge numarası: verilmemişse ya da geçersizse 1. */
    public function doc(): int
    {
        return max(1, $this->int('doc', 1));
    }
}
