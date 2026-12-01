<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\Access;
use App\Enums\Module;
use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Http\Json;
use App\Models\User;
use App\Services\Activity\Activity;
use App\Services\Audit\AuditLog;
use App\Services\Docs\Docs;
use App\Services\Projects\ProjectAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Belgeler: oyun tasarım belgesi ve görev tahtası. */
final class DocController extends Controller
{
    public function __construct(private readonly Docs $docs, private readonly AuditLog $audit) {}

    public function show(Request $request): JsonResponse
    {
        $payload = $this->docs->payload(Input::query($request)->doc());

        return $payload !== null ? Json::response($payload) : $this->fail(404, 'Belge bulunamadı.');
    }

    public function revision(Request $request): JsonResponse
    {
        return $this->ok(['rev' => $this->docs->revision(Input::query($request)->doc())]);
    }

    public function save(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $data = $in->arr('data');
        // Belge "sections", görev tahtası "tasks" taşır
        if ($data === null || (! \is_array($data['sections'] ?? null) && ! \is_array($data['tasks'] ?? null))) {
            $this->fail(400, 'Belge verisi okunamadı.');
        }

        $module = $in->doc() === 2 ? Module::Tasks : Module::Gdd;
        $rev = $this->docs->save($in->doc(), $in->int('rev', -1), $data, (int) $user->id, ProjectAccess::can($user, $module, Access::Delete));
        app(Activity::class)->record($module->value, 'edited', 'doc', $in->doc(), $module === Module::Tasks ? 'Görev tahtası' : 'Tasarım belgesi', $user);

        return $this->ok(['rev' => $rev]);
    }

    public function versions(Request $request): JsonResponse
    {
        return $this->ok(['versions' => $this->docs->versions(Input::query($request)->doc())]);
    }

    public function saveVersion(Request $request, User $user): JsonResponse
    {
        if (! $this->docs->snapshotCurrent(Input::json($request)->doc(), (int) $user->id, 'Elle kaydedildi')) {
            $this->fail(404, 'Kaydedilecek bir şey yok.');
        }

        return $this->ok();
    }

    public function restore(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $result = $this->docs->restore($in->doc(), $in->int('id'), (int) $user->id);
        $this->audit->record('doc_restore', (int) $user->id, $result['created_at']);
        $doc = $in->doc();
        app(Activity::class)->record($doc === 2 ? 'tasks' : 'gdd', 'restored', 'doc', $doc, $doc === 2 ? 'Görev tahtası' : 'Tasarım belgesi', $user);

        return $this->ok(['rev' => $result['rev'], 'data' => $result['data']]);
    }
}
