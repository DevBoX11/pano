<?php

declare(strict_types=1);

namespace App\Services\AiAccess;

use App\Enums\Access;
use App\Enums\Module;
use App\Models\AiGrant;
use App\Models\User;
use App\Services\Projects\Perms;
use App\Services\Projects\ProjectAccess;
use App\Services\Projects\ProjectContext;
use App\Support\Dates;

/**
 * Kişinin asistana verdiği izin. Asistanın etkin yetkisi her çağrıda: min(kişinin bugünkü seviyesi, iznin seviyesi).
 */
final class Grants
{
    /** İzin oluşturur; istenen seviyeler kişinin o projedeki seviyesine kırpılır, sahip işleri yalnız sahipse. */
    public static function create(User $user, int $project, string $clientId, string $clientName, array $perms, bool $ownerActions): AiGrant
    {
        $wanted = Perms::normalize($perms);
        $clipped = [];
        foreach (Module::cases() as $m) {
            $mine = ProjectAccess::level($user, $project, $m);
            $ask = Access::from($wanted[$m->value]);
            $clipped[$m->value] = ($mine->atLeast($ask) ? $ask : self::grantable($mine))->value;
        }
        $owner = $ownerActions && ProjectAccess::level($user, $project, null) === Access::Owner;

        return app(ProjectContext::class)->run($project, fn () => AiGrant::query()->create([
            'user_id' => $user->id, 'client_id' => $clientId, 'client_name' => $clientName,
            'perms' => (string) json_encode($clipped), 'owner_actions' => $owner, 'created_at' => Dates::now(),
        ]));
    }

    /** Asistanın bu modüldeki etkin seviyesi. */
    public static function level(AiGrant $grant, User $user, ?Module $module): Access
    {
        $mine = ProjectAccess::level($user, (int) $grant->project_id, $module);
        if ($mine === Access::None) {
            return Access::None;
        }
        if ($module === null) {
            return $grant->owner_actions && $mine === Access::Owner ? Access::Owner : Access::View;
        }
        $given = Access::from(Perms::normalize($grant->perms)[$module->value]);

        return $mine->atLeast($given) ? $given : self::grantable($mine);
    }

    /** Sahip işi isteyen uç (Access::Owner): kişi hâlâ sahip ve izin sahip işlerine açık olmalı. */
    public static function allows(AiGrant $grant, User $user, ?Module $module, Access $needed): bool
    {
        if ($needed === Access::Owner) {
            return $grant->owner_actions && ProjectAccess::level($user, (int) $grant->project_id, null) === Access::Owner;
        }

        return self::level($grant, $user, $module)->atLeast($needed);
    }

    private static function grantable(Access $level): Access
    {
        return $level === Access::Owner ? Access::Delete : $level;
    }
}
