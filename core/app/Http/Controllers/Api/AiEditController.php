<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\Access;
use App\Enums\Module;
use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\User;
use App\Services\AiAccess\Edits;
use App\Services\Projects\ProjectAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Küçük düzenlemeler (asistan araçları; panelden de çağrılabilir). */
final class AiEditController extends Controller
{
    public function __construct(private readonly Edits $edits) {}

    public function addCards(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);

        return $this->ok(['ids' => $this->edits->addCards($in->board(), array_values((array) $in->arr('cards')), $user)]);
    }

    public function updateCard(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $this->edits->updateCard($in->board(), $in->str('id'), (array) $in->arr('fields'), $user);

        return $this->ok();
    }

    public function deleteCards(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $ids = array_values(array_filter((array) $in->arr('ids'), 'is_string'));
        $this->edits->deleteCards($in->board(), $ids, $user, ProjectAccess::can($user, Module::Board, Access::Delete));

        return $this->ok();
    }

    public function addTask(Request $request, User $user): JsonResponse
    {
        return $this->ok(['id' => $this->edits->addTask(Input::json($request)->all(), $user, $this->may($user, Module::Tasks))]);
    }

    public function updateTask(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $this->edits->updateTask($in->str('id'), (array) $in->arr('fields'), $user, $this->may($user, Module::Tasks));

        return $this->ok();
    }

    public function deleteTask(Request $request, User $user): JsonResponse
    {
        $this->edits->deleteTask(Input::json($request)->str('id'), $user, $this->may($user, Module::Tasks));

        return $this->ok();
    }

    public function updateSection(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $this->edits->updateSection($in->str('id'), $in->all(), $user, $this->may($user, Module::Gdd));

        return $this->ok();
    }

    private function may(User $user, Module $module): bool
    {
        return ProjectAccess::can($user, $module, Access::Delete);
    }
}
