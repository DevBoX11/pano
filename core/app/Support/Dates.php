<?php

declare(strict_types=1);

namespace App\Support;

use Carbon\CarbonImmutable;
use DateTimeInterface;

/**
 * Tarih yardımcıları. Veritabanındaki bütün tarihler UTC'dir ve "Y-m-d H:i:s" biçiminde saklanır.
 * Saat her zaman PHP tarafından verilir (veritabanı saatine güvenilmez), böylece karşılaştırmalar tutarlıdır.
 */
final class Dates
{
    public const DB = 'Y-m-d H:i:s';

    public static function now(): string
    {
        return CarbonImmutable::now('UTC')->format(self::DB);
    }

    /** Şu andan $seconds saniye öncesi. */
    public static function ago(int $seconds): string
    {
        return CarbonImmutable::now('UTC')->subSeconds($seconds)->format(self::DB);
    }

    /** Şu andan $seconds saniye sonrası. */
    public static function in(int $seconds): string
    {
        return CarbonImmutable::now('UTC')->addSeconds($seconds)->format(self::DB);
    }

    /** Veritabanı tarihini saniye cinsinden zaman damgasına çevirir. */
    public static function timestamp(mixed $value): int
    {
        if ($value instanceof DateTimeInterface) {
            return $value->getTimestamp();
        }

        return (int) strtotime(((string) $value).' UTC');
    }

    /** Tarayıcıya giden biçim: 2026-11-11T14:15:00Z (boş değer null kalır). */
    public static function iso(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        if ($value instanceof DateTimeInterface) {
            return $value->format('Y-m-d\TH:i:s\Z');
        }

        return str_replace(' ', 'T', (string) $value).'Z';
    }
}
