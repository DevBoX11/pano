<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\ProjectMember;
use App\Services\Projects\Perms;
use Illuminate\Support\Facades\DB;
use Tests\Browser;
use Tests\TestCase;

/** Asistanın küçük düzenleme araçları: oku → değiştir → kaydet, aynı yetki ve silme koruması. */
final class AiEditTest extends TestCase
{
    private function as(array $perms, string $name = 'uye'): Browser
    {
        $u = $this->makeUser($name, 'viewer');
        ProjectMember::query()->where('user_id', $u->id)->update(['perms' => json_encode(Perms::normalize($perms))]);

        return $this->signedIn($name);
    }

    public function test_board_card_tools(): void
    {
        $b = $this->as(['board' => 'delete']);
        $ids = $b->post('board_add_cards', ['cards' => [['text' => 'Fener'], ['text' => 'Kıyı', 'type' => 'note', 'color' => 'yellow']]])->assertOk()->json('ids');
        $this->assertCount(2, $ids);
        $cards = $b->get('load')->json('data.cards');
        $this->assertSame(['Fener', 'Kıyı'], array_column($cards, 'text'));
        $this->assertNotSame($cards[0]['x'].$cards[0]['y'], $cards[1]['x'].$cards[1]['y'], 'üst üste binmez');

        $b->post('board_update_card', ['id' => $ids[0], 'fields' => ['text' => 'Deniz feneri', 'id' => 'ele-gecirme']])->assertOk();
        $this->assertSame('Deniz feneri', $b->get('load')->json('data.cards.0.text'));
        $this->assertSame($ids[0], $b->get('load')->json('data.cards.0.id'), 'kimlik değiştirilemez');
        $b->post('board_update_card', ['id' => 'yok', 'fields' => ['text' => 'x']])->assertStatus(404);

        $b->post('board_delete_cards', ['ids' => [$ids[1]]])->assertOk();
        $this->assertCount(1, $b->get('load')->json('data.cards'));
    }

    public function test_edit_level_cannot_delete_with_tools(): void
    {
        $b = $this->as(['board' => 'edit', 'tasks' => 'edit']);
        $ids = $b->post('board_add_cards', ['cards' => [['text' => 'A']]])->assertOk()->json('ids');
        $b->post('board_delete_cards', ['ids' => $ids])->assertStatus(403);
        $task = $b->post('task_add', ['title' => 'Haritayı çiz'])->assertOk()->json('id');
        $b->post('task_delete', ['id' => $task])->assertStatus(403);
    }

    public function test_task_tools(): void
    {
        $b = $this->as(['tasks' => 'delete']);
        $id = $b->post('task_add', ['title' => 'Fener görevi', 'col' => 'doing', 'due' => '2026-12-01', 'notes' => 'gece ışığı'])->assertOk()->json('id');
        $tasks = $b->get('doc_load', ['doc' => 2])->json('data.tasks');
        $t = collect($tasks)->firstWhere('id', $id);
        $this->assertSame(['Fener görevi', 'doing', '2026-12-01'], [$t['title'], $t['col'], $t['due']]);
        $b->post('task_update', ['id' => $id, 'fields' => ['col' => 'done']])->assertOk();
        $this->assertSame('done', collect($b->get('doc_load', ['doc' => 2])->json('data.tasks'))->firstWhere('id', $id)['col']);
        $b->post('task_add', ['title' => ''])->assertStatus(400);
        $b->post('task_update', ['id' => $id, 'fields' => ['col' => 'çöp']])->assertStatus(400);
        $b->post('task_delete', ['id' => $id])->assertOk();
        $this->assertNull(collect($b->get('doc_load', ['doc' => 2])->json('data.tasks'))->firstWhere('id', $id));
    }

    public function test_gdd_section_tool(): void
    {
        $o = $this->signedIn('sahip', 'admin');
        $rev = (int) $o->get('doc_load', ['doc' => 1])->json('rev');
        $o->post('doc_save', ['doc' => 1, 'rev' => $rev, 'data' => ['title' => 'G', 'sections' => [['id' => 's1', 'title' => 'Hikâye', 'body' => '', 'status' => 'empty']]]])->assertOk();
        $b = $this->as(['gdd' => 'edit']);
        $b->post('gdd_section_update', ['id' => 's1', 'body' => 'Ada bir fenerle başlar.', 'status' => 'draft'])->assertOk();
        $s = $b->get('doc_load', ['doc' => 1])->json('data.sections.0');
        $this->assertSame(['Ada bir fenerle başlar.', 'draft'], [$s['body'], $s['status']]);
        $b->post('gdd_section_update', ['id' => 'yok', 'body' => 'x'])->assertStatus(404);
        $this->as(['gdd' => 'view'], 'bakan')->post('gdd_section_update', ['id' => 's1', 'body' => 'x'])->assertStatus(403);
    }

    public function test_edits_notify(): void
    {
        $this->as(['board' => 'edit'])->post('board_add_cards', ['cards' => [['text' => 'A']]])->assertOk();
        $this->assertSame('board', DB::table('pano_activity')->orderByDesc('id')->value('module'));
    }
}
