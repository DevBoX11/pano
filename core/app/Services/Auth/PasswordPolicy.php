<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Support\Text;

/**
 * Yeni şifre kuralları (NIST SP 800-63B): uzunluk önemlidir, karmaşıklık zorlanmaz;
 * kullanıcı adını içeremez, tek karakterin tekrarı olamaz, bilinen sızıntı listelerinde olamaz.
 */
final class PasswordPolicy
{
    public const MIN = 10;

    public const MAX = 256;

    public const USERNAME_PATTERN = '/^[\p{L}\p{N}._-]{3,32}$/u';

    public const USERNAME_HINT = 'Kullanıcı adı 3-32 karakter olmalı; harf, rakam, nokta, tire kullanabilirsin.';

    public function __construct(private readonly PwnedPasswords $pwned) {}

    /** Şifre kurallara uymuyorsa kullanıcıya gösterilecek açıklama, uyuyorsa null. */
    public function problem(string $password, string $username = ''): ?string
    {
        $length = mb_strlen($password, 'UTF-8');
        if ($length < self::MIN) {
            return 'Şifre en az 10 karakter olmalı. Uzun bir cümle en iyisidir, örneğin: göl kıyısında üç kurbağa.';
        }
        if ($length > self::MAX) {
            return 'Şifre en fazla 256 karakter olabilir.';
        }
        if ($username !== '' && str_contains(Text::lower($password), Text::lower($username))) {
            return 'Şifre kullanıcı adını içermemeli.';
        }
        if (preg_match('/^(.)\1+$/u', $password)) {
            return 'Şifre tek bir karakterin tekrarı olamaz.';
        }
        $seen = $this->pwned->count($password);
        if ($seen !== null && $seen > 0) {
            return 'Bu şifre daha önce '.number_format($seen, 0, ',', '.').' kez veri sızıntılarında görülmüş. Başka bir şifre seç.';
        }

        return null;
    }

    public function validUsername(string $username): bool
    {
        return preg_match(self::USERNAME_PATTERN, $username) === 1;
    }
}
