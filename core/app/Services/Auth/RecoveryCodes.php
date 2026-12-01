<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Models\User;

/** İki adımlı doğrulamanın tek kullanımlık kurtarma kodları. Veritabanında yalnızca özetleri durur. */
final class RecoveryCodes
{
    public const COUNT = 8;

    /** @return array{0: list<string>, 1: list<string>} [kullanıcıya bir kez gösterilecek kodlar, saklanacak özetler] */
    public function generate(): array
    {
        $plain = $hashes = [];
        for ($i = 0; $i < self::COUNT; $i++) {
            $code = substr(bin2hex(random_bytes(4)), 0, 4).'-'.substr(bin2hex(random_bytes(4)), 0, 4);
            $plain[] = $code;
            $hashes[] = password_hash($code, PASSWORD_DEFAULT);
        }

        return [$plain, $hashes];
    }

    /** Kodu dener; doğruysa harcar (listeden siler). */
    public function redeem(User $user, string $code): bool
    {
        $code = strtolower(trim($code));
        if (! preg_match('/^[a-f0-9]{4}-?[a-f0-9]{4}$/', $code)) {
            return false;
        }
        if (! str_contains($code, '-')) {
            $code = substr($code, 0, 4).'-'.substr($code, 4);
        }
        $hashes = $user->recoveryHashes();
        foreach ($hashes as $i => $hash) {
            if (password_verify($code, $hash)) {
                array_splice($hashes, $i, 1);
                $user->forceFill(['totp_recovery' => json_encode(array_values($hashes))])->save();

                return true;
            }
        }

        return false;
    }
}
