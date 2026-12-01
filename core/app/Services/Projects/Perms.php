<?php

declare(strict_types=1);

namespace App\Services\Projects;

use App\Enums\Access;
use App\Enums\Module;

/** Üye yetkilerinin hazır kalıpları ve denetimi (modül => seviye). */
final class Perms
{
    /** v4.27 öncesi düzenleyicinin yapabildikleri: aynısı korunur */
    public const LEGACY_EDITOR = [
        'board' => 'delete', 'tasks' => 'delete', 'gdd' => 'delete', 'finance' => 'delete',
        'reports' => 'view', 'shares' => 'delete', 'ai' => 'edit',
    ];

    /** v4.27 öncesi görüntüleyicinin yapabildikleri: finans ve paylaşım yönetimi kapalıydı */
    public const LEGACY_VIEWER = [
        'board' => 'view', 'tasks' => 'view', 'gdd' => 'view', 'finance' => 'none',
        'reports' => 'view', 'shares' => 'none', 'ai' => 'none',
    ];

    /** Yeni üye her modülü görür; sahip sonra değiştirir */
    public const NEW_MEMBER = [
        'board' => 'view', 'tasks' => 'view', 'gdd' => 'view', 'finance' => 'view',
        'reports' => 'view', 'shares' => 'view', 'ai' => 'view',
    ];

    /**
     * Her modül için geçerli bir seviye; bilinmeyen modül atılır, eksik ya da geçersiz seviye "none" olur.
     *
     * @return array<string, string>
     */
    public static function normalize(mixed $perms): array
    {
        if (\is_string($perms)) {
            $perms = json_decode($perms, true);
        }
        $perms = \is_array($perms) ? $perms : [];
        $out = [];
        foreach (Module::cases() as $m) {
            $level = Access::tryFrom((string) ($perms[$m->value] ?? ''));
            $out[$m->value] = $level !== null && \in_array($level, Access::grantable(), true) ? $level->value : 'none';
        }

        return $out;
    }

    /** Sahibin görünür yetkileri: her modülde silme dahil her şey */
    public static function all(): array
    {
        return array_fill_keys(array_column(Module::cases(), 'value'), 'delete');
    }
}
