<?php

declare(strict_types=1);

namespace App\Services\Projects;

use App\Enums\Access;
use App\Enums\Module;
use App\Exceptions\ApiException;
use App\Models\ProjectMember;
use App\Models\User;

/** Kişinin projedeki yetkisi: sahip her şeyi yapar, üyenin modül seviyeleri perms'tedir. */
final class ProjectAccess
{
    public static function member(User $user, int $projectId): ?ProjectMember
    {
        return ProjectMember::query()->where('project_id', $projectId)->where('user_id', $user->id)->first();
    }

    public static function level(User $user, int $projectId, ?Module $module): Access
    {
        $m = self::member($user, $projectId);
        if ($m === null) {
            return Access::None;
        }
        if ($m->role === 'owner') {
            return Access::Owner;
        }
        if ($module === null) {
            return Access::View; // modülsüz uç (bildirimler gibi): üye olmak yeter
        }

        return Access::from(Perms::normalize($m->perms)[$module->value]);
    }

    public static function isOwner(User $user, ?int $projectId = null): bool
    {
        $projectId ??= app(ProjectContext::class)->id();

        return self::member($user, $projectId)?->role === 'owner';
    }

    /** Etkin projede yetkisi var mı */
    public static function can(User $user, ?Module $module, Access $needed): bool
    {
        return self::level($user, app(ProjectContext::class)->id(), $module)->atLeast($needed);
    }

    public static function require(User $user, ?Module $module, Access $needed): void
    {
        if (self::can($user, $module, $needed)) {
            return;
        }
        throw ApiException::make(403, match ($needed) {
            Access::Owner => 'Bu işlemi yalnızca proje sahibi yapabilir.',
            Access::Delete => 'Bu modülde silme yetkin yok.',
            default => 'Bu işlem için yetkin yok.',
        });
    }
}
