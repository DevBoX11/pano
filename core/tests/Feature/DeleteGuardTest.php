<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\ProjectMember;
use App\Services\Projects\Perms;
use Tests\Browser;
use Tests\TestCase;

/** "Düzenler" yetkisi kaydederken bile silemez; "Siler" yetkisi siler. */
final class DeleteGuardTest extends TestCase
{
    private function member(array $perms, string $name): Browser
    {
        $u = $this->makeUser($name, 'viewer');
        ProjectMember::query()->where('user_id', $u->id)->update(['perms' => json_encode(Perms::normalize($perms))]);

        return $this->signedIn($name);
    }

    private static function board(array $ids): array
    {
        return ['v' => 2, 'cards' => array_map(fn ($id) => ['id' => $id, 'type' => 'note', 'x' => 0, 'y' => 0, 'text' => $id], $ids), 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]];
    }

    public function test_editor_cannot_remove_cards_but_can_add_and_move(): void
    {
        $owner = $this->signedIn('sahip', 'admin');
        $owner->post('save', ['rev' => 0, 'data' => self::board(['a', 'b'])])->assertOk();
        $ed = $this->member(['board' => 'edit'], 'duzen');

        $ed->post('save', ['rev' => 1, 'data' => self::board(['a'])])->assertStatus(403)->assertJson(['error' => 'Bu modülde silme yetkin yok.']);
        $this->assertCount(2, $owner->get('load')->json('data.cards'));
        $ed->post('save', ['rev' => 1, 'data' => self::board(['b', 'a', 'c'])])->assertOk();

        $del = $this->member(['board' => 'delete'], 'silen');
        $del->post('save', ['rev' => 2, 'data' => self::board(['c'])])->assertOk();
    }

    public function test_editor_cannot_remove_tasks_or_sections(): void
    {
        $owner = $this->signedIn('sahip', 'admin');
        $tasks = fn (array $ids) => ['title' => 'T', 'milestones' => [], 'tasks' => array_map(fn ($id) => ['id' => $id, 'title' => $id], $ids)];
        $rev = (int) $owner->get('doc_load', ['doc' => 2])->json('rev');
        $owner->post('doc_save', ['doc' => 2, 'rev' => $rev, 'data' => $tasks(['t1', 't2'])])->assertOk();
        $ed = $this->member(['tasks' => 'edit', 'gdd' => 'edit'], 'duzen');
        $ed->post('doc_save', ['doc' => 2, 'rev' => $rev + 1, 'data' => $tasks(['t1'])])->assertStatus(403);
        $ed->post('doc_save', ['doc' => 2, 'rev' => $rev + 1, 'data' => $tasks(['t1', 't2', 't3'])])->assertOk();

        $secs = fn (array $ids) => ['title' => 'G', 'sections' => array_map(fn ($id) => ['id' => $id, 'title' => $id, 'body' => ''], $ids)];
        $grev = (int) $owner->get('doc_load', ['doc' => 1])->json('rev');
        $owner->post('doc_save', ['doc' => 1, 'rev' => $grev, 'data' => $secs(['s1', 's2'])])->assertOk();
        $ed->post('doc_save', ['doc' => 1, 'rev' => $grev + 1, 'data' => $secs(['s2'])])->assertStatus(403);
    }

    public function test_restoring_an_old_version_needs_delete(): void
    {
        $this->signedIn('sahip', 'admin')->post('save', ['rev' => 0, 'data' => self::board(['a'])])->assertOk();
        $this->member(['board' => 'edit'], 'duzen')->post('version_restore', ['id' => 1])->assertStatus(403);
    }
}
