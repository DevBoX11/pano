<?php

declare(strict_types=1);

namespace App\Http;

use Illuminate\Http\JsonResponse;

/** API yanıtlarının ortak biçimi. */
final class Json
{
    public const FLAGS = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE;

    /** @param array<string, mixed> $body */
    public static function response(array $body, int $status = 200): JsonResponse
    {
        return new JsonResponse($body, $status, [
            'Content-Type' => 'application/json; charset=utf-8',
            'Cache-Control' => 'no-store',
        ], self::FLAGS);
    }

    /** @param array<string, mixed> $data */
    public static function ok(array $data = []): JsonResponse
    {
        return self::response(['ok' => true] + $data);
    }
}
