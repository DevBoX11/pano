<?php

declare(strict_types=1);

namespace App\Services\Auth;

/** RFC 4648 Base32 (doğrulama uygulamalarının anahtar biçimi). */
final class Base32
{
    private const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    public static function encode(string $binary): string
    {
        $bits = '';
        foreach (str_split($binary) as $char) {
            $bits .= str_pad(decbin(\ord($char)), 8, '0', STR_PAD_LEFT);
        }
        $out = '';
        foreach (str_split($bits, 5) as $chunk) {
            $out .= self::ALPHABET[bindec(str_pad($chunk, 5, '0'))];
        }

        return $out;
    }

    public static function decode(string $text): string
    {
        $text = strtoupper((string) preg_replace('/[^A-Za-z2-7]/', '', $text));
        if ($text === '') {
            return '';
        }
        $bits = '';
        foreach (str_split($text) as $char) {
            $bits .= str_pad(decbin((int) strpos(self::ALPHABET, $char)), 5, '0', STR_PAD_LEFT);
        }
        $out = '';
        foreach (str_split($bits, 8) as $byte) {
            if (\strlen($byte) === 8) {
                $out .= \chr((int) bindec($byte));
            }
        }

        return $out;
    }
}
