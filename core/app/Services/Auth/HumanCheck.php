<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Exceptions\ApiException;
use App\Support\PanoConfig;
use Illuminate\Support\Facades\Cache;

/**
 * Robot doğrulaması (iş kanıtı). Google ya da başka bir hizmete bağlanmaz, anahtar istemez.
 *
 * Sunucu gizli bir sayı seçer ve yalnızca "tuz + sayı"nın SHA-256 özetini verir. Tarayıcı bu sayıyı
 * deneyerek bulur (birkaç yüz milisaniye). İnsan için fark edilmez, ama binlerce deneme yapan bir bot için
 * her denemenin bedeli büyür. Bulmaca imzalıdır, 10 dakika geçerlidir ve yalnızca bir kez kullanılabilir.
 */
final class HumanCheck
{
    public const TTL = 600;

    public function enabled(): bool
    {
        return (bool) config('pano.human_check.enabled', true);
    }

    /** @return array{algorithm: string, salt: string, challenge: string, max: int, signature: string} */
    public function issue(): array
    {
        $max = max(1000, (int) config('pano.human_check.max', 50000));
        $salt = bin2hex(random_bytes(12)).'.'.(time() + self::TTL);
        $challenge = hash('sha256', $salt.random_int(0, $max));

        return ['algorithm' => 'SHA-256', 'salt' => $salt, 'challenge' => $challenge, 'max' => $max, 'signature' => $this->sign($challenge)];
    }

    /** Çözüm geçersizse 400 ile durdurur. */
    public function guard(mixed $solution): void
    {
        if (! $this->enabled()) {
            return;
        }
        if (! $this->valid($solution)) {
            throw ApiException::make(400, 'Robot doğrulaması tamamlanmadı. Kutuyu işaretleyip tekrar dene.', ['code' => 'human']);
        }
    }

    public function valid(mixed $s): bool
    {
        if (! \is_array($s)) {
            return false;
        }
        $salt = $s['salt'] ?? null;
        $challenge = $s['challenge'] ?? null;
        $signature = $s['signature'] ?? null;
        $number = $s['number'] ?? null;
        if (! \is_string($salt) || ! \is_string($challenge) || ! \is_string($signature) || ! \is_int($number) || $number < 0
            || ! preg_match('/^[0-9a-f]{24}\.(\d{10})$/', $salt, $m) || ! preg_match('/^[0-9a-f]{64}$/', $challenge)) {
            return false;
        }
        if ((int) $m[1] < time() || (int) $m[1] > time() + self::TTL) {
            return false;
        }
        if (! hash_equals($this->sign($challenge), $signature) || ! hash_equals($challenge, hash('sha256', $salt.$number))) {
            return false;
        }

        // Aynı çözüm ikinci kez kullanılamaz
        return Cache::add('human:'.$challenge, 1, self::TTL);
    }

    private function sign(string $challenge): string
    {
        return hash_hmac('sha256', $challenge, hash_hkdf('sha256', PanoConfig::appKey(), 32, 'moganbox-pano/human-check'));
    }
}
