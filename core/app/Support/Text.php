<?php

declare(strict_types=1);

namespace App\Support;

/** Metin yardımcıları (çok baytlı, Türkçe karakterlere duyarlı). */
final class Text
{
    /** Metni en fazla $max karaktere kısaltır. */
    public static function limit(string $value, int $max): string
    {
        return mb_substr($value, 0, $max, 'UTF-8');
    }

    /** Kırpar, kısaltır; boş kalırsa $fallback döner. */
    public static function clean(string $value, int $max, string $fallback = ''): string
    {
        $v = self::limit(trim($value), $max);

        return $v !== '' ? $v : $fallback;
    }

    public static function lower(string $value): string
    {
        return mb_strtolower($value, 'UTF-8');
    }

    /** Denetim karakterlerini atar (günlüklere yazılan dış veri için). */
    public static function printable(string $value): string
    {
        return (string) preg_replace('/[\x00-\x1F\x7F]/', '', $value);
    }
}
