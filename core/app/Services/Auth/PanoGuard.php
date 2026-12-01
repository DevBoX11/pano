<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Models\User;
use Illuminate\Auth\GuardHelpers;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Auth\Guard;
use Illuminate\Http\Request;

/**
 * Panelin kimlik koruyucusu. Kullanıcı, oturum kaydı (SessionRegistry) geçerliyse tanınır;
 * kaydı silinmiş ya da süresi dolmuş bir oturum çerezi tek başına yetmez.
 */
final class PanoGuard implements Guard
{
    use GuardHelpers;

    private bool $resolved = false;

    private bool $accountMissing = false;

    public function __construct(private readonly SessionRegistry $registry) {}

    /** Her yeni istekte önceki isteğin sonucu unutulur. */
    public function setRequest(Request $request): static
    {
        $this->user = null;
        $this->resolved = false;
        $this->accountMissing = false;

        return $this;
    }

    public function user(): ?Authenticatable
    {
        if ($this->resolved) {
            return $this->user;
        }
        $this->resolved = true;
        $uid = $this->registry->validate();
        if ($uid === null) {
            return null;
        }
        $user = User::query()->find($uid);
        if ($user === null) {
            // Hesap silinmiş: oturum da kapanır
            $this->registry->end();
            $this->accountMissing = true;

            return null;
        }

        return $this->user = $user;
    }

    /** Oturum geçerliydi ama hesabı artık yok mu? (Kullanıcıya doğru açıklamayı göstermek için.) */
    public function accountMissing(): bool
    {
        return $this->accountMissing;
    }

    /** Bu koruyucu kimlik bilgisiyle doğrulama yapmaz; giriş akışı AuthController'dadır. */
    public function validate(array $credentials = []): bool
    {
        return false;
    }

    /** @param string $method Giriş yöntemi: password, totp, recovery, passkey, setup */
    public function login(User $user, string $method = 'password'): void
    {
        $this->registry->begin($user, $method);
        $this->user = $user;
        $this->resolved = true;
    }

    public function logout(): void
    {
        $this->registry->end();
        $this->user = null;
        $this->resolved = true;
    }
}
