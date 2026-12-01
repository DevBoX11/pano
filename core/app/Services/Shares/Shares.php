<?php

declare(strict_types=1);

namespace App\Services\Shares;

use App\Exceptions\ApiException;
use App\Models\Board;
use App\Models\Share;
use App\Services\Projects\ProjectContext;
use App\Support\Dates;

/** Salt okunur paylaşım bağlantıları. Bağlantı, paylaşılan panoyu ve içindeki pano kartlarıyla ulaşılan alt panoları açar. */
final class Shares
{
    public const DURATIONS = [0, 1, 7, 30]; // gün; 0 = süresiz

    private const MAX_BOARDS = 200;

    /**
     * Geçerli (kaldırılmamış, süresi dolmamış) paylaşımı bulur ve etkin projeyi paylaşımın projesi yapar.
     * Başka bir proje zaten etkinse ve paylaşım o projenin değilse bulunmamış sayılır.
     */
    public function find(string $token): ?Share
    {
        if (! preg_match('/^[a-f0-9]{40}$/', $token)) {
            return null;
        }
        $share = $this->active()->allProjects()->where('token', $token)->first();
        if ($share === null) {
            return null;
        }
        $ctx = app(ProjectContext::class);
        if ($ctx->has() && $ctx->id() !== (int) $share->project_id) {
            return null;
        }
        $ctx->set((int) $share->project_id);

        return $share;
    }

    /**
     * İstenen pano bu paylaşıma dahil mi? Dahilse pano numarasını döner.
     *
     * @return array{0: Share, 1: int}
     */
    public function resolve(string $token, ?int $boardId): array
    {
        $share = $this->find($token);
        if ($share === null) {
            throw ApiException::make(404, 'Bu paylaşım bağlantısı geçersiz, süresi dolmuş ya da kaldırılmış.', ['code' => 'share']);
        }
        $root = (int) $share->board_id;
        $board = $boardId ?? $root;
        if (! \in_array($board, $this->reachableBoards($root), true)) {
            throw ApiException::make(403, 'Bu pano paylaşıma dahil değil.');
        }

        return [$share, $board];
    }

    /** @return list<int> Paylaşılan pano ve içindeki pano kartlarıyla ulaşılabilen alt panolar */
    public function reachableBoards(int $root): array
    {
        $seen = [$root => true];
        $queue = [$root];
        while ($queue && \count($seen) < self::MAX_BOARDS) {
            $board = Board::query()->find(array_shift($queue), ['id', 'data']);
            foreach ((array) (($board?->decoded() ?? [])['cards'] ?? []) as $card) {
                if (\is_array($card) && ($card['type'] ?? '') === 'board' && is_numeric($card['boardId'] ?? null)) {
                    $id = (int) $card['boardId'];
                    if (! isset($seen[$id])) {
                        $seen[$id] = true;
                        $queue[] = $id;
                    }
                }
            }
        }

        return array_keys($seen);
    }

    /** Görsel, paylaşıma dahil panolardan birinde kullanılıyor mu? */
    public function showsImage(Share $share, string $name): bool
    {
        if (preg_match('/^[a-f0-9]{24}\.(webp|jpg|png|gif)$/', $name) !== 1) {
            return false;
        }
        foreach (array_chunk($this->reachableBoards((int) $share->board_id), 50) as $ids) {
            if (Board::query()->whereIn('id', $ids)->where('data', 'like', '%'.$name.'%')->exists()) {
                return true;
            }
        }

        return false;
    }

    public function countView(Share $share): void
    {
        Share::query()->whereKey($share->id)->update(['views' => $share->views + 1, 'last_view_at' => Dates::now()]);
    }

    /** @return list<array<string, mixed>> Bir panonun geçerli paylaşımları, en yenisi başta */
    public function forBoard(int $boardId): array
    {
        return $this->active()->where('board_id', $boardId)->orderByDesc('id')->get()
            ->map(fn (Share $s) => [
                'id' => (int) $s->id, 'token' => $s->token, 'created_at' => Dates::iso($s->created_at), 'expires_at' => Dates::iso($s->expires_at),
                'views' => (int) $s->views, 'last_view_at' => Dates::iso($s->last_view_at),
            ])->all();
    }

    /** @param int $days Geçerlilik süresi (gün); 0 süresiz */
    public function create(int $boardId, int $days, int $userId): string
    {
        if (! Board::query()->whereKey($boardId)->exists()) {
            throw ApiException::make(404, 'Bu pano bulunamadı.');
        }
        $token = bin2hex(random_bytes(20));
        Share::query()->insert([
            'token' => $token, 'board_id' => $boardId, 'created_by' => $userId, 'created_at' => Dates::now(),
            'expires_at' => $days > 0 ? Dates::in($days * 86400) : null,
        ]);

        return $token;
    }

    public function revoke(int $id): void
    {
        Share::query()->whereKey($id)->update(['revoked' => 1]);
    }

    private function active()
    {
        return Share::query()->where('revoked', 0)
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', Dates::now()));
    }
}
