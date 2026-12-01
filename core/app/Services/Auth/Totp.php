<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Support\AppName;

/** Zamana dayalı tek kullanımlık kodlar (RFC 6238; Google Authenticator ve benzerleriyle uyumlu). */
final class Totp
{
    public const PERIOD = 30;

    /** Yeni bir gizli anahtar (160 bit, Base32). */
    public function newSecret(): string
    {
        return Base32::encode(random_bytes(20));
    }

    /** Doğrulama uygulamasının QR koddan okuduğu adres. */
    public function uri(string $secret, string $username): string
    {
        $issuer = AppName::get();
        $label = rawurlencode($issuer.':'.$username);

        return "otpauth://totp/{$label}?secret={$secret}&issuer=".rawurlencode($issuer).'&digits=6&period='.self::PERIOD;
    }

    public function code(string $secret, int $step): string
    {
        $hash = hash_hmac('sha1', pack('N', 0).pack('N', $step), Base32::decode($secret), true);
        $offset = \ord($hash[19]) & 0x0F;
        $value = ((\ord($hash[$offset]) & 0x7F) << 24) | (\ord($hash[$offset + 1]) << 16) | (\ord($hash[$offset + 2]) << 8) | \ord($hash[$offset + 3]);

        return str_pad((string) ($value % 1_000_000), 6, '0', STR_PAD_LEFT);
    }

    /**
     * Kod doğruysa eşleşen 30 saniyelik adımı döner; değilse null.
     * Saat kayması için bir önceki ve bir sonraki adım da kabul edilir. Çağıran, dönen adımı saklayıp
     * aynı kodun ikinci kez kullanılmasını engeller.
     */
    public function matchingStep(string $secret, string $code, ?int $now = null): ?int
    {
        $code = (string) preg_replace('/\D/', '', $code);
        if ($secret === '' || \strlen($code) !== 6) {
            return null;
        }
        $current = intdiv($now ?? time(), self::PERIOD);
        for ($drift = -1; $drift <= 1; $drift++) {
            if (hash_equals($this->code($secret, $current + $drift), $code)) {
                return $current + $drift;
            }
        }

        return null;
    }
}
