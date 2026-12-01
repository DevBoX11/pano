<?php

declare(strict_types=1);

namespace App\Services\AiAccess;

use App\Exceptions\ApiException;
use App\Models\Board;
use App\Models\User;
use App\Services\Activity\Activity;
use App\Services\Boards\Boards;
use App\Services\Docs\Docs;
use App\Support\Text;

/**
 * Asistanın (ve panelin) küçük düzenlemeleri: bütün panoyu ya da belgeyi göndermeden kart, görev ve bölüm değiştirir.
 * Oku → değiştir → kaydet; sürüm çakışırsa bir kez yeniden dener. Silme koruması ve yetki kaydetmede aynen geçerli.
 */
final class Edits
{
    public const COLS = ['todo', 'doing', 'done'];

    public const SECTION_STATUS = ['empty', 'draft', 'review', 'done'];

    public function __construct(private readonly Boards $boards, private readonly Docs $docs, private readonly Activity $activity) {}

    /** @param array<mixed> $cards @return list<string> yeni kart kimlikleri */
    public function addCards(int $board, array $cards, User $user): array
    {
        if ($cards === [] || \count($cards) > 50) {
            throw ApiException::make(400, 'cards: 1-50 kart gönder.');
        }
        $ids = [];
        $this->board($board, $user, function (array $data) use ($cards, &$ids): array {
            $ids = [];
            $x = 0;
            foreach ((array) $data['cards'] as $c) {
                $x = max($x, (int) ($c['x'] ?? 0) + (int) ($c['w'] ?? 240));
            }
            foreach (array_values($cards) as $i => $c) {
                if (! \is_array($c)) {
                    continue;
                }
                $id = 'c'.bin2hex(random_bytes(5));
                $ids[] = $id;
                $data['cards'][] = [
                    'id' => $id, 'type' => \is_string($c['type'] ?? null) ? $c['type'] : 'note',
                    'x' => is_numeric($c['x'] ?? null) ? (int) $c['x'] : $x + 60 + ($i % 4) * 280,
                    'y' => is_numeric($c['y'] ?? null) ? (int) $c['y'] : intdiv($i, 4) * 200,
                    'w' => 240, 'h' => 160, 'text' => Text::limit((string) ($c['text'] ?? ''), 5000),
                ] + (\is_string($c['color'] ?? null) ? ['color' => $c['color']] : []);
            }

            return $data;
        });

        return $ids;
    }

    /** @param array<string, mixed> $fields */
    public function updateCard(int $board, string $id, array $fields, User $user): void
    {
        unset($fields['id']);
        $this->board($board, $user, function (array $data) use ($id, $fields): array {
            foreach ($data['cards'] as $i => $c) {
                if (($c['id'] ?? null) === $id) {
                    $data['cards'][$i] = array_merge($c, $fields, ['id' => $id]);

                    return $data;
                }
            }
            throw ApiException::make(404, 'Kart bulunamadı.');
        });
    }

    /** @param list<string> $ids */
    public function deleteCards(int $board, array $ids, User $user, bool $mayDelete): void
    {
        $this->board($board, $user, function (array $data) use ($ids): array {
            $data['cards'] = array_values(array_filter($data['cards'], fn ($c) => ! \in_array($c['id'] ?? null, $ids, true)));
            $data['links'] = array_values(array_filter((array) ($data['links'] ?? []), fn ($l) => ! \in_array($l['from'] ?? null, $ids, true) && ! \in_array($l['to'] ?? null, $ids, true)));

            return $data;
        }, $mayDelete);
    }

    /** @param array<string, mixed> $in */
    public function addTask(array $in, User $user, bool $mayDelete): string
    {
        $title = Text::limit(trim((string) ($in['title'] ?? '')), 300);
        if ($title === '') {
            throw ApiException::make(400, 'Görevin başlığı boş olamaz.');
        }
        $id = 't'.bin2hex(random_bytes(5));
        $task = self::taskFields(['id' => $id, 'title' => $title, 'col' => 'todo', 'ms' => '', 'due' => '', 'prio' => 1, 'notes' => '',
            'created' => gmdate('Y-m-d\TH:i:s.v\Z'), 'doneAt' => ''], $in);
        $this->doc(2, $user, 'tasks', function (array $data) use ($task): array {
            $data['tasks'][] = $task;

            return $data;
        }, $mayDelete);

        return $id;
    }

    /** @param array<string, mixed> $fields */
    public function updateTask(string $id, array $fields, User $user, bool $mayDelete): void
    {
        $this->doc(2, $user, 'tasks', function (array $data) use ($id, $fields): array {
            foreach ($data['tasks'] as $i => $t) {
                if (($t['id'] ?? null) === $id) {
                    $data['tasks'][$i] = self::taskFields($t, $fields);

                    return $data;
                }
            }
            throw ApiException::make(404, 'Görev bulunamadı.');
        }, $mayDelete);
    }

    public function deleteTask(string $id, User $user, bool $mayDelete): void
    {
        $this->doc(2, $user, 'tasks', function (array $data) use ($id): array {
            $before = \count($data['tasks']);
            $data['tasks'] = array_values(array_filter($data['tasks'], fn ($t) => ($t['id'] ?? null) !== $id));
            if (\count($data['tasks']) === $before) {
                throw ApiException::make(404, 'Görev bulunamadı.');
            }

            return $data;
        }, $mayDelete);
    }

    /** @param array<string, mixed> $in */
    public function updateSection(string $id, array $in, User $user, bool $mayDelete): void
    {
        if (isset($in['status']) && ! \in_array($in['status'], self::SECTION_STATUS, true)) {
            throw ApiException::make(400, 'status: empty, draft, review ya da done.');
        }
        $this->doc(1, $user, 'gdd', function (array $data) use ($id, $in): array {
            foreach ((array) ($data['sections'] ?? []) as $i => $s) {
                if (($s['id'] ?? null) === $id) {
                    foreach (['title' => 160, 'body' => 100000] as $k => $max) {
                        if (\is_string($in[$k] ?? null)) {
                            $data['sections'][$i][$k] = Text::limit($in[$k], $max);
                        }
                    }
                    if (isset($in['status'])) {
                        $data['sections'][$i]['status'] = $in['status'];
                    }
                    $data['sections'][$i]['updated'] = gmdate('Y-m-d\TH:i:s.v\Z');

                    return $data;
                }
            }
            throw ApiException::make(404, 'Bölüm bulunamadı.');
        }, $mayDelete);
    }

    /** @param array<string, mixed> $task @param array<string, mixed> $in @return array<string, mixed> */
    private static function taskFields(array $task, array $in): array
    {
        if (isset($in['title'])) {
            $title = Text::limit(trim((string) $in['title']), 300);
            if ($title === '') {
                throw ApiException::make(400, 'Görevin başlığı boş olamaz.');
            }
            $task['title'] = $title;
        }
        if (isset($in['col'])) {
            if (! \in_array($in['col'], self::COLS, true)) {
                throw ApiException::make(400, 'col: todo, doing ya da done.');
            }
            $task['doneAt'] = $in['col'] === 'done' && ($task['col'] ?? '') !== 'done' ? gmdate('Y-m-d\TH:i:s.v\Z') : ($in['col'] === 'done' ? ($task['doneAt'] ?? '') : '');
            $task['col'] = $in['col'];
        }
        if (isset($in['due'])) {
            if ($in['due'] !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $in['due']) !== 1) {
                throw ApiException::make(400, 'due: YYYY-MM-DD ya da boş.');
            }
            $task['due'] = (string) $in['due'];
        }
        if (isset($in['prio']) && \in_array((int) $in['prio'], [0, 1, 2], true)) {
            $task['prio'] = (int) $in['prio'];
        }
        foreach (['notes' => 20000, 'ms' => 64] as $k => $max) {
            if (\is_string($in[$k] ?? null)) {
                $task[$k] = Text::limit($in[$k], $max);
            }
        }

        return $task;
    }

    /** Panoyu oku → değiştir → kaydet (çakışmada bir kez yeniden). */
    private function board(int $board, User $user, callable $change, bool $mayDelete = true): void
    {
        $id = $this->boards->id($board);
        for ($try = 0; ; $try++) {
            $p = $this->boards->payload($id) ?? throw ApiException::make(404, 'Pano bulunamadı.');
            $data = \is_array($p['data']) ? $p['data'] : [];
            $data += ['v' => (int) config('pano.board_schema'), 'cards' => [], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]];
            try {
                $this->boards->save($id, (int) $p['rev'], $change($data), null, (int) $user->id, $mayDelete);
                $this->activity->record('board', 'edited', 'board', $id, (string) Board::query()->whereKey($id)->value('name'), $user);

                return;
            } catch (ApiException $e) {
                if ($e->status !== 409 || $try > 0) {
                    throw $e;
                }
            }
        }
    }

    /** Belgeyi oku → değiştir → kaydet (çakışmada bir kez yeniden). */
    private function doc(int $doc, User $user, string $module, callable $change, bool $mayDelete): void
    {
        for ($try = 0; ; $try++) {
            $p = $this->docs->payload($doc) ?? throw ApiException::make(404, 'Belge bulunamadı.');
            $data = \is_array($p['data']) ? $p['data'] : [];
            if ($doc === 2) {
                $data += ['v' => 1, 'title' => 'Görev tahtası', 'milestones' => [], 'tasks' => []];
            }
            try {
                $this->docs->save($doc, (int) $p['rev'], $change($data), (int) $user->id, $mayDelete);
                $this->activity->record($module, 'edited', 'doc', $doc, $doc === 2 ? 'Görev tahtası' : 'Tasarım belgesi', $user);

                return;
            } catch (ApiException $e) {
                if ($e->status !== 409 || $try > 0) {
                    throw $e;
                }
            }
        }
    }
}
