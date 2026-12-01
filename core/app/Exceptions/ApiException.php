<?php

declare(strict_types=1);

namespace App\Exceptions;

use App\Http\Json;
use Illuminate\Http\JsonResponse;
use RuntimeException;

/**
 * API'nin bilerek döndürdüğü hata: durum kodu ve tarayıcıya gidecek gövde.
 * Denetleyiciler ve servisler bunu fırlatır; yanıta çevrilmesi tek yerde yapılır.
 */
final class ApiException extends RuntimeException
{
    /** @param array<string, mixed> $body */
    public function __construct(public readonly int $status, public readonly array $body, /** @var array<string, string> */ public readonly array $headers = [])
    {
        parent::__construct((string) ($body['error'] ?? 'API hatası'), $status);
    }

    /** @param array<string, mixed> $extra Gövdeye eklenecek alanlar (ör. code, rev) */
    public static function make(int $status, ?string $error = null, array $extra = []): self
    {
        return new self($status, ['ok' => false] + $extra + ($error !== null ? ['error' => $error] : []));
    }

    public function render(): JsonResponse
    {
        return Json::response($this->body, $this->status)->withHeaders($this->headers);
    }
}
