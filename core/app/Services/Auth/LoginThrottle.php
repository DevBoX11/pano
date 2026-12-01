<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Exceptions\ApiException;
use App\Models\AuditEntry;
use App\Support\Dates;

/**
 * Kaba kuvvet koruması. Sayaç ayrı tutulmaz; olay günlüğündeki hatalı giriş kayıtları sayılır.
 *  - Aynı adresten 15 dakikada 10 hatalı deneme: o adres bekler.
 *  - Aynı hesaba (her adresten) 15 dakikada 20 hatalı deneme: o hesap şifreyle girişe kapanır.
 */
final class LoginThrottle
{
    public const WINDOW = 15 * 60;

    public const PER_IP = 10;

    public const PER_ACCOUNT = 20;

    /** Bu adres kilitliyse 429 ile durdurur. */
    public function guardIp(): void
    {
        $fails = $this->fails()->where('ip', substr((string) request()->ip(), 0, 45))->count();
        if ($fails >= self::PER_IP) {
            throw ApiException::make(429, 'Çok fazla hatalı deneme yapıldı. 15 dakika sonra tekrar dene.');
        }
    }

    /** Bu hesap kilitliyse 429 ile durdurur. */
    public function guardAccount(int $userId): void
    {
        if ($this->fails()->where('user_id', $userId)->count() >= self::PER_ACCOUNT) {
            throw ApiException::make(429, 'Bu hesaba çok fazla hatalı giriş denendi. 15 dakika sonra tekrar dene ya da geçiş anahtarınla gir.');
        }
    }

    /** Bu hesaba son 15 dakikadaki hatalı deneme sayısı. */
    public function accountFails(int $userId): int
    {
        return $this->fails()->where('user_id', $userId)->count();
    }

    private function fails()
    {
        return AuditEntry::query()->where('event', 'login_fail')->where('created_at', '>', Dates::ago(self::WINDOW));
    }
}
