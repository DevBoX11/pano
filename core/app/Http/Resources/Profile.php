<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Enums\Role;
use App\Models\Project;
use App\Models\User;
use App\Services\Mail\Mailer;
use App\Services\Projects\Perms;
use App\Services\Projects\ProjectAccess;
use App\Services\Projects\ProjectContext;

/** Giriş yapmış kullanıcının hesap özeti (API'nin "me" yanıtı ve sayfaya gömülen açılış verisi). */
final class Profile
{
    public static function of(User $user): array
    {
        $role = $user->role();

        return [
            'ok' => true,
            'id' => (int) $user->id,
            'user' => $user->username,
            'role' => $role->value,
            'roleLabel' => $role->label(),
            'totp' => $user->hasTotp(),
            'recovery_left' => \count($user->recoveryHashes()),
            'passkeys' => $user->passkeys()->count(),
            'argon' => \defined('PASSWORD_ARGON2ID'),
            'email' => $user->email,
            'alerts' => (bool) ($user->alerts ?? true),
            'mail_ready' => app(Mailer::class)->ready(),
            'system' => $role === Role::Admin,
            'project' => self::project($user),
            'projects' => self::projects($user),
        ];
    }

    /** Etkin proje ve kişinin oradaki yetkisi; üyeliği yoksa null. Sahipte her modül "delete". */
    public static function project(User $user): ?array
    {
        $context = app(ProjectContext::class);
        $preferred = session('project_id');
        $id = $context->has() ? $context->id() : ProjectContext::forUser($user, is_numeric($preferred) ? (int) $preferred : null);
        $member = $id !== null ? ProjectAccess::member($user, $id) : null;
        $project = $member !== null ? Project::query()->find($id) : null;
        if ($project === null) {
            return null;
        }
        $owner = $member->role === 'owner';

        return [
            'id' => (int) $project->id, 'name' => (string) $project->name, 'owner' => $owner,
            'perms' => $owner ? Perms::all() : Perms::normalize($member->perms), 'frozen' => $project->disabled_at !== null,
        ];
    }

    /** @return list<array{id: int, name: string}> */
    public static function projects(User $user): array
    {
        return Project::query()->join('pano_project_members as m', 'm.project_id', '=', 'pano_projects.id')
            ->where('m.user_id', $user->id)->orderBy('pano_projects.id')
            ->get(['pano_projects.id', 'pano_projects.name'])
            ->map(fn ($p) => ['id' => (int) $p->id, 'name' => (string) $p->name])->all();
    }
}
