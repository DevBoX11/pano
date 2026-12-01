<?php

declare(strict_types=1);

namespace App\Support;

use App\Exceptions\ApiException;
use Illuminate\Support\Facades\RateLimiter;

/** Basit istek sınırı: aynı anahtarla $seconds içinde en fazla $max istek. */
final class Throttle
{
    public static function hit(string $key, int $max, int $seconds, string $message): void
    {
        if (RateLimiter::tooManyAttempts($key, $max)) {
            throw ApiException::make(429, $message);
        }
        RateLimiter::hit($key, $seconds);
    }

    /** Sınır aşıldıysa durdurur; sayacı artırmaz (ör. yalnızca hatalı denemeleri saymak için). */
    public static function check(string $key, int $max, string $message): void
    {
        if (RateLimiter::tooManyAttempts($key, $max)) {
            throw ApiException::make(429, $message);
        }
    }

    /** Sayacı artırır; sınır denetimi check() ile yapılır. */
    public static function count(string $key, int $seconds): void
    {
        RateLimiter::hit($key, $seconds);
    }
}
