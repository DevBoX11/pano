<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\Board;
use App\Models\Share;
use App\Models\User;
use App\Services\Activity\Activity;
use App\Services\Audit\AuditLog;
use App\Services\Boards\Boards;
use App\Services\Shares\Shares;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Salt okunur paylaşım bağlantıları: yönetimi ve bağlantıyla gelen ziyaretçinin okuduğu uçlar. */
final class ShareController extends Controller
{
    public function __construct(private readonly Shares $shares, private readonly AuditLog $audit, private readonly Boards $boards) {}

    /* ---------- bağlantıyla gelen ziyaretçi (giriş gerekmez) ---------- */

    public function publicBoard(Request $request, Boards $boards): JsonResponse
    {
        [$share, $boardId] = $this->resolve($request);
        $payload = $boards->payload($boardId) ?? $this->fail(404, 'Pano bulunamadı.');
        $root = (int) $share->board_id;
        if ($boardId === $root) {
            $this->shares->countView($share);
        }

        return $this->ok([
            'board' => $payload['board'], 'name' => $payload['name'], 'rev' => $payload['rev'], 'data' => $payload['data'],
            'root' => $root,
            'rootName' => $boardId === $root ? $payload['name'] : (string) Board::query()->whereKey($root)->value('name'),
            'version' => config('pano.version'),
        ]);
    }

    public function publicRevision(Request $request, Boards $boards): JsonResponse
    {
        [, $boardId] = $this->resolve($request);

        return $this->ok(['rev' => $boards->revision($boardId)]);
    }

    /* ---------- yönetim ---------- */

    public function index(Request $request): JsonResponse
    {
        return $this->ok(['shares' => $this->shares->forBoard($this->boards->id(Input::query($request)->board()))]);
    }

    public function store(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $days = \in_array($in->int('days'), Shares::DURATIONS, true) ? $in->int('days') : 7;
        $boardId = $this->boards->id($in->board());
        $token = $this->shares->create($boardId, $days, (int) $user->id);
        $this->audit->record('share_create', (int) $user->id, 'pano '.$boardId.($days ? " · {$days} gün" : ' · süresiz'));
        app(Activity::class)->record('shares', 'share_created', 'board', $boardId, (string) Board::query()->whereKey($boardId)->value('name'), $user);

        return $this->ok(['token' => $token]);
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        $this->shares->revoke(Input::json($request)->int('id'));
        $this->audit->record('share_revoke', (int) $user->id);
        app(Activity::class)->record('shares', 'share_revoked', 'share', null, 'Paylaşım bağlantısı', $user);

        return $this->ok();
    }

    /** @return array{0: Share, 1: int} */
    private function resolve(Request $request): array
    {
        $in = Input::query($request);

        return $this->shares->resolve($in->str('s'), $in->str('board') !== '' ? $in->board() : null);
    }
}
