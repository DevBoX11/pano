<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\Access;
use App\Enums\Module;
use App\Exceptions\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Http\Json;
use App\Models\Board;
use App\Models\User;
use App\Services\Activity\Activity;
use App\Services\Audit\AuditLog;
use App\Services\Boards\Boards;
use App\Services\Projects\ProjectAccess;
use App\Support\Text;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Panolar: yükleme, kaydetme, arama ve sürüm geçmişi. */
final class BoardController extends Controller
{
    /** Belgeye aktarılabilen kart türleri. */
    private const EXPORTABLE_TYPES = ['creature', 'color', 'title', 'todo', 'decision', 'image'];

    public function __construct(private readonly Boards $boards, private readonly AuditLog $audit) {}

    public function show(Request $request): JsonResponse
    {
        $payload = $this->boards->payload($this->boards->id(Input::query($request)->board()));

        return $payload !== null ? Json::response($payload) : $this->fail(404, 'Bu pano bulunamadı. Silinmiş olabilir.');
    }

    public function index(): JsonResponse
    {
        return $this->ok(['boards' => $this->boards->all()]);
    }

    public function store(Request $request, User $user): JsonResponse
    {
        $board = $this->boards->create(Input::json($request)->str('name', 'Yeni pano'), (int) $user->id);
        app(Activity::class)->record('board', 'created', 'board', (int) $board->id, (string) $board->getAttribute('name'), $user);

        return $this->ok(['board' => (int) $board->id, 'name' => $board->name]);
    }

    public function rename(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $name = Text::clean($in->str('name'), 120);
        if ($name === '') {
            $this->fail(400, 'Pano adı boş olamaz.');
        }
        $this->boards->rename($id = $this->boards->id($in->board()), $name);
        app(Activity::class)->record('board', 'renamed', 'board', $id, $name, $user);

        return $this->ok();
    }

    public function revision(Request $request): JsonResponse
    {
        return $this->ok(['rev' => $this->boards->revision($this->boards->id(Input::query($request)->board()))]);
    }

    public function save(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $data = $in->arr('data');
        if ($data === null || ! \is_array($data['cards'] ?? null) || ! \is_array($data['links'] ?? null)) {
            $this->fail(400, 'Pano verisi okunamadı.');
        }
        // Panelin eski sürümü açık kalmış bir sekme yeni kart türlerini tanımaz ve onları silerek kaydedebilir: reddedilir.
        if ((int) ($data['v'] ?? 1) < (int) config('pano.board_schema')) {
            $this->fail(409, 'Panel güncellendi. Değişikliklerin kaybolmasın diye bu sayfa kaydedemiyor; sayfayı yenile.', ['code' => 'stale']);
        }
        $name = \is_string($in->raw('name')) ? $in->raw('name') : null;
        $id = $this->boards->id($in->board());
        $rev = $this->boards->save($id, $in->int('rev', -1), $data, $name, (int) $user->id, ProjectAccess::can($user, Module::Board, Access::Delete));
        app(Activity::class)->record('board', 'edited', 'board', $id, (string) Board::query()->whereKey($id)->value('name'), $user);

        // Kayıt günlüğü: her kaydı değil, 10 dakikada bir özet olarak yaz
        if (! $this->audit->recently('save', (int) $user->id, 600)) {
            $this->audit->record('save', (int) $user->id, \count($data['cards']).' kart');
        }

        return $this->ok(['rev' => $rev]);
    }

    public function search(Request $request): JsonResponse
    {
        $query = trim(Input::json($request)->str('q'));

        return $this->ok(['results' => mb_strlen($query, 'UTF-8') < 2 ? [] : $this->boards->search($query)]);
    }

    public function cardsByType(Request $request): JsonResponse
    {
        $type = Input::query($request)->str('type');
        if (! \in_array($type, self::EXPORTABLE_TYPES, true)) {
            throw new ApiException(400, ['ok' => false]);
        }

        return $this->ok(['cards' => $this->boards->cardsOfType($type)]);
    }

    /* ---------- sürüm geçmişi ---------- */

    public function versions(Request $request): JsonResponse
    {
        return $this->ok(['versions' => $this->boards->versions($this->boards->id(Input::query($request)->board()))]);
    }

    public function saveVersion(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $note = Text::limit(trim($in->str('note', 'Elle kaydedildi')), 120);
        if (! $this->boards->snapshotCurrent($this->boards->id($in->board()), (int) $user->id, $note)) {
            $this->fail(404, 'Kaydedilecek bir şey yok.');
        }
        $id = $this->boards->id($in->board());
        app(Activity::class)->record('board', 'version_saved', 'board', $id, (string) Board::query()->whereKey($id)->value('name'), $user);

        return $this->ok();
    }

    public function restoreVersion(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $result = $this->boards->restore($this->boards->id($in->board()), $in->int('id'), (int) $user->id);
        $this->audit->record('restore', (int) $user->id, 'pano '.$this->boards->id($in->board()).' · '.$result['created_at']);
        $id = $this->boards->id($in->board());
        app(Activity::class)->record('board', 'restored', 'board', $id, (string) Board::query()->whereKey($id)->value('name'), $user);

        return $this->ok(['rev' => $result['rev'], 'data' => $result['data']]);
    }
}
