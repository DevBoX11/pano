<?php

declare(strict_types=1);

namespace App\Enums;

/**
 * Modüldeki yetki seviyesi. Her seviye bir öncekini kapsar: yok < görür < düzenler < siler.
 * Owner yalnızca proje sahibinde olur; üyeye verilemez.
 */
enum Access: string
{
    case None = 'none';
    case View = 'view';
    case Edit = 'edit';
    case Delete = 'delete';
    case Owner = 'owner';

    public function rank(): int
    {
        return match ($this) {
            self::None => 0,
            self::View => 1,
            self::Edit => 2,
            self::Delete => 3,
            self::Owner => 4,
        };
    }

    public function atLeast(self $needed): bool
    {
        return $this->rank() >= $needed->rank();
    }

    /** Üyeye verilebilen seviyeler */
    public static function grantable(): array
    {
        return [self::None, self::View, self::Edit, self::Delete];
    }
}
