<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\User;
use App\Services\Activity\Activity;
use App\Services\Audit\AuditLog;
use App\Services\Mail\Mailer;
use App\Services\Projects\Members;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Proje ayarları → Üyeler (yalnızca proje sahibi). */
final class MemberController extends Controller
{
    public function __construct(private readonly Members $members, private readonly AuditLog $audit) {}

    public function index(Mailer $mailer): JsonResponse
    {
        return $this->ok(['members' => $this->members->list(), 'modules' => Members::modules(), 'mail_ready' => $mailer->ready()]);
    }

    public function store(Request $request, User $user): JsonResponse
    {
        $added = $this->members->add(Input::json($request)->str('who'), $user);
        $this->audit->record('member_add', (int) $user->id, $added->username);
        app(Activity::class)->record(Activity::TEAM, 'joined', 'user', (int) $added->id, $added->full_name ?: $added->username, $user);

        return $this->ok(['user_id' => (int) $added->id]);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $perms = $in->arr('perms');
        $owner = $in->has('owner') ? $in->flag('owner') : null;
        $m = $this->members->update($in->int('user_id'), $perms, $owner);
        $name = (string) User::query()->whereKey($m->user_id)->value('username');
        $this->audit->record('member_update', (int) $user->id, $name.($owner !== null ? ($owner ? ' · sahip yapıldı' : ' · sahiplik alındı') : ' · yetkiler'));
        app(Activity::class)->record(Activity::TEAM, 'perms_changed', 'user', (int) $m->user_id, $name, $user);

        return $this->ok();
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        $id = Input::json($request)->int('user_id');
        $name = (string) User::query()->whereKey($id)->value('username');
        $this->members->remove($id);
        $this->audit->record('member_remove', (int) $user->id, $name);
        app(Activity::class)->record(Activity::TEAM, 'removed', 'user', $id, $name, $user);

        return $this->ok();
    }
}
