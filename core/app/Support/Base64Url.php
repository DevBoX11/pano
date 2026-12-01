<?php

declare(strict_types=1);

namespace App\Support;

/** URL güvenli Base64 (dolgusuz); WebAuthn ve imzalı adresler bu biçimi kullanır. */
final class Base64Url
{
    public static function encode(string $binary): string
    {
        return rtrim(strtr(base64_encode($binary), '+/', '-_'), '=');
    }

    /** Çözülemezse boş metin döner. */
    public static function decode(string $text): string
    {
        $text = strtr($text, '-_', '+/');
        $decoded = base64_decode($text.str_repeat('=', (4 - \strlen($text) % 4) % 4), true);

        return $decoded === false ? '' : $decoded;
    }
}
