<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Exceptions\ApiException;
use App\Models\AuditEntry;
use App\Models\Meta;
use App\Models\User;
use App\Services\Audit\AuditLog;
use App\Support\Dates;
use Illuminate\Contracts\Hashing\Hasher;
use Illuminate\Support\Sleep;

/** Şifre özetleri: Argon2id (sunucuda yoksa bcrypt). Eski özetler girişte kendiliğinden yenilenir. */
final class Passwords
{
    /** Giriş yapmış kullanıcının şifresini doğrularken 15 dakikada en fazla bu kadar yanlış deneme. */
    public const CONFIRM_TRIES = 5;

    public function __construct(private readonly Hasher $hasher) {}

    public function hash(string $password): string
    {
        return $this->hasher->make($password);
    }

    public function matches(User $user, string $password): bool
    {
        return password_verify($password, (string) $user->password_hash);
    }

    /**
     * Hassas işlemlerden önce (şifre değiştirme, 2FA, güncelleme) kullanıcıdan şifresi yeniden istenir.
     * Yanlışsa işlem 403 ile durur; deneme yanılmayı yavaşlatmak için bir saniye beklenir.
     */
    public function confirm(User $user, string $password): void
    {
        $fails = fn () => AuditEntry::query()->where('event', 'reauth_fail')->where('user_id', $user->id)
            ->where('created_at', '>', Dates::ago(LoginThrottle::WINDOW))->count();
        // Çalınmış bir oturumla şifre tahmin edilemesin: 15 dakikada 5 yanlış şifre oturumu kapatır
        if ($fails() >= self::CONFIRM_TRIES || ! $this->matches($user, $password)) {
            Sleep::for(1)->second();
            app(AuditLog::class)->record('reauth_fail', (int) $user->id);
            if ($fails() >= self::CONFIRM_TRIES) {
                app(SessionRegistry::class)->end();
                throw ApiException::make(429, 'Şifre çok kez yanlış girildi. Güvenlik için oturumun kapatıldı; 15 dakika sonra tekrar giriş yap.');
            }
            throw ApiException::make(403, 'Şifre yanlış.');
        }
        Reauth::mark();
    }

    /** Özet eski bir algoritmayla yapılmışsa şimdiki algoritmaya geçirir (şifre doğrulandıktan sonra çağrılır). */
    public function upgrade(User $user, string $password): void
    {
        if ($this->hasher->needsRehash((string) $user->password_hash)) {
            $user->forceFill(['password_hash' => $this->hash($password)])->save();
        }
    }

    /**
     * Olmayan bir kullanıcı adıyla giriş denendiğinde de gerçek bir özet doğrulaması kadar zaman harcar;
     * böylece yanıt süresinden kullanıcı adının var olup olmadığı anlaşılamaz.
     */
    public function burn(string $password): void
    {
        $dummy = Meta::read('dummy_hash');
        if (! $dummy || $this->hasher->needsRehash($dummy)) {
            $dummy = $this->hash(bin2hex(random_bytes(16)));
            Meta::write('dummy_hash', $dummy);
        }
        password_verify($password, $dummy);
    }

    public function usesArgon(): bool
    {
        return \defined('PASSWORD_ARGON2ID');
    }
}
