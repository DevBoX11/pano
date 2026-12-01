<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Exceptions\ApiException;

/**
 * Yeniden doğrulama penceresi ("sudo kipi").
 *
 * Hesapları, yetkileri, e-posta sunucusunu ya da dış hizmet anahtarlarını değiştiren işlemler, şifrenin son
 * 10 dakika içinde girilmiş olmasını ister. Böylece başkasının eline geçmiş açık bir oturum tek başına panelin
 * kontrolünü ele geçirmeye yetmez. Giriş yapmak ve şifre onayı istenen herhangi bir işlem pencereyi açar.
 */
final class Reauth
{
    public const WINDOW = 10 * 60;

    public static function mark(): void
    {
        if (request()->hasSession()) {
            session(['reauth_at' => now()->getTimestamp()]);
        }
    }

    public static function fresh(): bool
    {
        return now()->getTimestamp() - (int) session('reauth_at', 0) < self::WINDOW;
    }

    /** Pencere kapalıysa 403 ve 'reauth' koduyla durur; panel şifreyi sorup işlemi tekrarlar. */
    public static function require(): void
    {
        if (! self::fresh()) {
            throw ApiException::make(403, 'Bu işlem için şifreni yeniden doğrula.', ['code' => 'reauth']);
        }
    }
}
