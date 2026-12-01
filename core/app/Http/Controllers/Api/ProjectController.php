<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\User;
use App\Services\Audit\AuditLog;
use App\Services\Auth\InviteLinks;
use App\Services\Projects\ProjectContext;
use App\Services\Projects\Projects;
use App\Services\Projects\Quota;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Sistem → Projeler (yalnızca sistem yöneticisi). */
final class ProjectController extends Controller
{
    public function __construct(private readonly Projects $projects, private readonly AuditLog $audit) {}

    public function index(): JsonResponse
    {
        return $this->ok(['projects' => $this->projects->list()]);
    }

    public function store(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $name = Projects::cleanName($in->str('name'));
        [$owner, $isNew] = $this->projects->ownerFor($in->str('owner'), $user);
        $id = $this->projects->create($name, $owner, $user, $isNew);
        $this->audit->record('project_create', (int) $user->id, $name.' · sahip: '.$owner->username.($isNew ? ' (yeni hesap, davet gönderildi)' : ''));

        return $this->ok(['id' => $id]);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $this->projects->update($in->int('id'), $in->has('name') ? $in->str('name') : null, $in->has('quota_gb') ? $in->int('quota_gb') : null);
        $this->audit->record('project_update', (int) $user->id, 'proje '.$in->int('id'));

        return $this->ok();
    }

    public function addOwner(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        [$owner, $isNew] = $this->projects->ownerFor($in->str('owner'), $user);
        $this->projects->addOwner($in->int('id'), $owner);
        if ($isNew) {
            app(InviteLinks::class)->send($owner, $user, true);
        }
        $this->audit->record('project_owner_add', (int) $user->id, 'proje '.$in->int('id').' · '.$owner->username);

        return $this->ok();
    }

    public function freeze(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $frozen = $in->flag('frozen');
        $this->projects->freeze($in->int('id'), $frozen);
        $this->audit->record($frozen ? 'project_freeze' : 'project_unfreeze', (int) $user->id, 'proje '.$in->int('id'));

        return $this->ok();
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        $id = Input::json($request)->int('id');
        $name = $this->projects->delete($id);
        $this->audit->record('project_delete', (int) $user->id, $name.' (#'.$id.')');

        return $this->ok();
    }

    /** Projenin alan kullanımı (proje sahibi). */
    public function usage(Quota $quota): JsonResponse
    {
        return $this->ok($quota->status());
    }

    /** Proje sahibi kendi projesinin adını değiştirir. */
    public function rename(Request $request, User $user): JsonResponse
    {
        $id = app(ProjectContext::class)->id();
        $name = Projects::cleanName(Input::json($request)->str('name'));
        $this->projects->update($id, $name, null);
        $this->audit->record('project_rename', (int) $user->id, $name);

        return $this->ok();
    }
}
