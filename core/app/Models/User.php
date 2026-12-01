<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\Role;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property string $username
 * @property string $password_hash
 * @property string $role
 * @property string|null $totp_secret Şifreli saklanır (bkz. Sealer)
 * @property string|null $totp_recovery Kurtarma kodu özetlerinin JSON listesi
 * @property int|null $totp_last Son kullanılan 30 saniyelik adım (aynı kod iki kez geçmesin)
 * @property string|null $wa_handle WebAuthn kullanıcı tanıtıcısı
 * @property string $created_at UTC, "Y-m-d H:i:s"
 * @property string|null $last_login_at
 * @property string|null $full_name
 * @property string|null $title
 * @property string|null $phone
 * @property string|null $email Şifre sıfırlama ve güvenlik uyarıları için
 * @property bool $alerts Güvenlik uyarısı e-postaları açık mı
 * @property string|null $reset_hash Şifre sıfırlama anahtarının özeti
 * @property string|null $reset_expires
 */
class User extends Model implements Authenticatable
{
    protected $table = 'pano_users';

    public $timestamps = false;

    protected $guarded = [];

    protected $hidden = ['password_hash', 'totp_secret', 'totp_recovery', 'totp_last', 'wa_handle', 'reset_hash', 'reset_expires'];

    protected function casts(): array
    {
        return ['totp_last' => 'integer', 'alerts' => 'boolean'];
    }

    public function role(): Role
    {
        return Role::fromStored($this->role);
    }

    public function hasTotp(): bool
    {
        return (string) $this->totp_secret !== '';
    }

    /** @return list<string> Kurtarma kodu özetleri */
    public function recoveryHashes(): array
    {
        $list = json_decode((string) ($this->totp_recovery ?? '[]'), true);

        return \is_array($list) ? array_values(array_map('strval', $list)) : [];
    }

    public function passkeys(): HasMany
    {
        return $this->hasMany(Passkey::class, 'user_id');
    }

    public function sessions(): HasMany
    {
        return $this->hasMany(LoginSession::class, 'user_id');
    }

    /* ---- Authenticatable ---- */
    public function getAuthIdentifierName(): string
    {
        return 'id';
    }

    public function getAuthIdentifier(): mixed
    {
        return $this->getKey();
    }

    public function getAuthPasswordName(): string
    {
        return 'password_hash';
    }

    public function getAuthPassword(): string
    {
        return (string) $this->password_hash;
    }

    public function getRememberToken(): ?string
    {
        return null;
    }

    public function setRememberToken($value): void {}

    public function getRememberTokenName(): string
    {
        return '';
    }
}
