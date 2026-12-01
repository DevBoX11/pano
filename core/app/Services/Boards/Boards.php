<?php

declare(strict_types=1);

namespace App\Services\Boards;

use App\Exceptions\ApiException;
use App\Models\Board;
use App\Models\BoardVersion;
use App\Support\ContentIds;
use App\Support\Dates;
use App\Support\Text;
use Illuminate\Support\Facades\DB;

/**
 * Panolar: yükleme, kaydetme (iyimser kilit), sürüm geçmişi ve arama.
 * Bir panonun kartları ve bağlantıları tek bir JSON metninde durur; her kayıtta "rev" bir artar.
 */
final class Boards
{
    /** İki otomatik anlık görüntü arasındaki en kısa süre. */
    private const AUTO_SNAPSHOT_EVERY = 10 * 60;

    private const SEARCH_LIMIT = 80;

    private const TYPE_LIMIT = 200;

    /** Arama yapılan kart alanları. */
    private const TEXT_FIELDS = ['text', 'name', 'title', 'trait', 'notes', 'habitat', 'url', 'site', 'color'];

    /** Kart bağlantısı yalnızca http(s) olabilir: javascript:, data: gibi adresler tıklanınca kod çalıştırmasın. */
    public static function safeLinks(mixed $card): mixed
    {
        if (\is_array($card) && isset($card['url']) && \is_string($card['url']) && $card['url'] !== '' && preg_match('#^https?://#i', trim($card['url'])) !== 1) {
            $card['url'] = '';
        }

        return $card;
    }

    /** Pano numarası: 0 ya da verilmemişse etkin projenin ilk panosu (yoksa "Ana pano" oluşturulur). */
    public function id(int $id): int
    {
        if ($id > 0) {
            return $id;
        }
        $first = Board::query()->orderBy('id')->value('id');

        return $first !== null ? (int) $first : (int) Board::query()->create(['name' => 'Ana pano', 'rev' => 0, 'updated_at' => Dates::now()])->id;
    }

    /** Tarayıcıya giden pano verisi; pano yoksa null. */
    public function payload(int $id): ?array
    {
        $board = Board::query()->find($id);

        return $board === null ? null : [
            'ok' => true, 'board' => (int) $board->id, 'name' => $board->name, 'rev' => (int) $board->rev, 'data' => $board->decoded(),
        ];
    }

    /** @return list<array{id: int, name: string, cards: int, updated: ?string}> */
    public function all(): array
    {
        return Board::query()->orderBy('id')->get(['id', 'name', 'card_count', 'updated_at'])
            ->map(fn (Board $b) => ['id' => (int) $b->id, 'name' => $b->name, 'cards' => (int) $b->card_count, 'updated' => Dates::iso($b->updated_at)])
            ->all();
    }

    public function create(string $name, int $userId): Board
    {
        return Board::query()->create([
            'name' => Text::clean($name, 120, 'Yeni pano'),
            'rev' => 0,
            'data' => json_encode(['cards' => [], 'links' => []]),
            'card_count' => 0,
            'updated_by' => $userId,
            'updated_at' => Dates::now(),
        ]);
    }

    public function rename(int $id, string $name): void
    {
        Board::query()->whereKey($id)->update(['name' => $name, 'updated_at' => Dates::now()]);
    }

    public function revision(int $id): int
    {
        return (int) Board::query()->whereKey($id)->value('rev');
    }

    /**
     * Panoyu kaydeder. Tarayıcının bildiği sürüm (rev) sunucudakiyle aynı değilse kayıt yapılmaz ve
     * güncel veri 409 ile geri döner; böylece iki cihaz birbirinin değişikliğini ezmez.
     *
     * @param  array{cards: array, links: array}  $data
     * @return int Yeni sürüm numarası
     */
    public function save(int $id, int $knownRev, array $data, ?string $name, int $userId, bool $mayDelete = true): int
    {
        $data['cards'] = array_map(self::safeLinks(...), (array) $data['cards']);
        $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $cards = \count($data['cards']);

        $rev = DB::transaction(function () use ($id, $knownRev, $json, $cards, $name, $userId, $mayDelete): int {
            $board = Board::query()->lockForUpdate()->find($id);
            if ($board === null) {
                throw ApiException::make(404, 'Bu pano bulunamadı. Silinmiş olabilir.');
            }
            if ($knownRev !== (int) $board->rev) {
                throw new ApiException(409, ['ok' => false, 'rev' => (int) $board->rev, 'data' => $board->decoded()]);
            }
            if (! $mayDelete && ContentIds::missing((array) $board->decoded(), json_decode($json, true)) !== []) {
                throw ApiException::make(403, 'Bu modülde silme yetkin yok.');
            }
            $board->forceFill(['rev' => $board->rev + 1, 'data' => $json, 'card_count' => $cards, 'updated_by' => $userId, 'updated_at' => Dates::now()]);
            if ($name !== null && trim($name) !== '') {
                $board->name = Text::limit(trim($name), 120);
            }
            $board->save();

            return (int) $board->rev;
        });

        // Sürüm geçmişi: 10 dakikada en fazla bir otomatik anlık görüntü
        $recent = BoardVersion::query()->where('board_id', $id)->where('created_at', '>', Dates::ago(self::AUTO_SNAPSHOT_EVERY))->exists();
        if (! $recent) {
            $this->snapshot($id, $rev, (string) $json, $cards, $userId, 'Otomatik');
        }

        return $rev;
    }

    /** Bir panonun anlık görüntüsünü sürüm geçmişine yazar ve en eskileri temizler. */
    public function snapshot(int $boardId, int $rev, string $json, int $cards, ?int $userId, string $note = ''): void
    {
        BoardVersion::query()->insert([
            'board_id' => $boardId, 'rev' => $rev, 'data' => $json, 'card_count' => $cards,
            'note' => Text::limit($note, 120), 'created_by' => $userId, 'created_at' => Dates::now(),
        ]);
        $cut = BoardVersion::query()->where('board_id', $boardId)->orderByDesc('id')->skip((int) config('pano.history.versions'))->limit(1)->value('id');
        if ($cut) {
            BoardVersion::query()->where('board_id', $boardId)->where('id', '<=', $cut)->delete();
        }
    }

    /** Panonun şu anki halini elle sürüm geçmişine kaydeder. Kaydedilecek veri yoksa false. */
    public function snapshotCurrent(int $id, int $userId, string $note): bool
    {
        $board = Board::query()->find($id);
        if ($board === null || $board->data === null) {
            return false;
        }
        $this->snapshot($id, (int) $board->rev, (string) $board->data, (int) $board->card_count, $userId, $note);

        return true;
    }

    /** @return list<array<string, mixed>> Sürüm geçmişi, en yenisi başta */
    public function versions(int $boardId): array
    {
        return BoardVersion::query()->from('pano_board_versions as v')
            ->leftJoin('pano_users as u', 'u.id', '=', 'v.created_by')
            ->where('v.board_id', $boardId)->orderByDesc('v.id')->limit((int) config('pano.history.versions'))
            ->get(['v.id', 'v.rev', 'v.card_count', 'v.note', 'v.created_at', 'u.username'])
            ->map(fn ($v) => [
                'id' => (int) $v->id, 'rev' => (int) $v->rev, 'card_count' => (int) $v->card_count,
                'note' => $v->note, 'created_at' => Dates::iso($v->created_at), 'username' => $v->username,
            ])->all();
    }

    /**
     * Panoyu geçmişteki bir sürüme döndürür. Şimdiki hali önce geçmişe kaydedilir (geri dönüş de geri alınabilsin).
     *
     * @return array{rev: int, data: mixed, created_at: string}
     */
    public function restore(int $boardId, int $versionId, int $userId): array
    {
        $version = BoardVersion::query()->where('id', $versionId)->where('board_id', $boardId)->first();
        if ($version === null) {
            throw ApiException::make(404, 'Sürüm bulunamadı.');
        }

        $rev = DB::transaction(function () use ($boardId, $version, $userId): int {
            $board = Board::query()->lockForUpdate()->find($boardId);
            if ($board === null) {
                throw ApiException::make(404, 'Pano bulunamadı.');
            }
            if ($board->data !== null) {
                $this->snapshot($boardId, (int) $board->rev, (string) $board->data, (int) $board->card_count, $userId, 'Geri dönmeden önceki hali');
            }
            $board->forceFill(['rev' => $board->rev + 1, 'data' => $version->data, 'card_count' => (int) $version->card_count, 'updated_by' => $userId, 'updated_at' => Dates::now()])->save();

            return (int) $board->rev;
        });

        return ['rev' => $rev, 'data' => json_decode((string) $version->data, true), 'created_at' => (string) $version->created_at];
    }

    /** @return list<array<string, mixed>> Bütün panolarda metin araması (en fazla 80 sonuç) */
    public function search(string $query): array
    {
        $needle = Text::lower($query);
        $results = [];
        foreach ($this->cards() as [$board, $card]) {
            $text = $this->cardText($card);
            if ($text !== '' && str_contains(Text::lower($text), $needle)) {
                $results[] = [
                    'board' => (int) $board->id, 'boardName' => $board->name, 'id' => (string) ($card['id'] ?? ''),
                    'type' => (string) ($card['type'] ?? ''), 'text' => Text::limit($text, 140),
                ];
                if (\count($results) >= self::SEARCH_LIMIT) {
                    break;
                }
            }
        }

        return $results;
    }

    /** @return list<array<string, mixed>> Bütün panolardaki belirli türden kartlar (en fazla 200) */
    public function cardsOfType(string $type): array
    {
        $out = [];
        foreach ($this->cards() as [$board, $card]) {
            if (($card['type'] ?? '') === $type) {
                $card['_board'] = $board->name;
                $card['_boardId'] = (int) $board->id;
                $out[] = $card;
                if (\count($out) >= self::TYPE_LIMIT) {
                    break;
                }
            }
        }

        return $out;
    }

    /** @return \Generator<int, array{0: Board, 1: array<string, mixed>}> Bütün panoların kartları */
    private function cards(): \Generator
    {
        foreach (Board::query()->orderBy('id')->cursor() as $board) {
            foreach ((array) (($board->decoded() ?? [])['cards'] ?? []) as $card) {
                if (\is_array($card)) {
                    yield [$board, $card];
                }
            }
        }
    }

    /** Bir kartın aranabilir metni. */
    private function cardText(array $card): string
    {
        $parts = [];
        foreach (self::TEXT_FIELDS as $key) {
            if (! empty($card[$key]) && \is_string($card[$key])) {
                $parts[] = $card[$key];
            }
        }
        foreach ((array) ($card['tags'] ?? []) as $tag) {
            if (\is_string($tag)) {
                $parts[] = $tag;
            }
        }
        foreach ((array) ($card['items'] ?? []) as $item) {
            if (\is_array($item) && ! empty($item['text'])) {
                $parts[] = (string) $item['text'];
            }
        }
        foreach ((array) ($card['routine'] ?? []) as $line) {
            if (\is_string($line)) {
                $parts[] = $line;
            }
        }

        return implode(' · ', $parts);
    }
}
