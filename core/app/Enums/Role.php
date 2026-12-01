<?php

declare(strict_types=1);

namespace App\Enums;

/**
 * Sistem rolü (pano_users.role). Projedeki yetki bundan bağımsızdır: bkz. ProjectAccess, Access, Module.
 * Yönetici güncelleme, kullanıcılar, projeler ve sistem işlerini yapar; diğer herkes kullanıcıdır.
 */
enum Role: string
{
    case User = 'user';
    case Admin = 'admin';

    public function rank(): int
    {
        return $this === self::Admin ? 2 : 1;
    }

    public function label(): string
    {
        return $this === self::Admin ? 'Sistem yöneticisi' : 'Kullanıcı';
    }

    public function atLeast(self $needed): bool
    {
        return $this->rank() >= $needed->rank();
    }

    /** Tanınmayan ya da eski (editor, viewer) değer kullanıcıya düşer. */
    public static function fromStored(?string $value): self
    {
        return $value === 'admin' ? self::Admin : self::User;
    }
}
