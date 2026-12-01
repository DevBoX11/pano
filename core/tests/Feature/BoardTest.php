<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\BoardVersion;
use App\Models\DocVersion;
use Tests\TestCase;

final class BoardTest extends TestCase
{
    private function data(int $cards): array
    {
        $list = [];
        for ($i = 0; $i < $cards; $i++) {
            $list[] = ['id' => "c{$i}", 'type' => 'note', 'text' => "Kurbağa notu {$i}", 'x' => $i, 'tags' => ['göl']];
        }

        return ['v' => 2, 'cards' => $list, 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]];
    }

    public function test_save_load_and_conflict(): void
    {
        $b = $this->signedIn();
        $b->get('load')->assertOk()->assertExactJson(['ok' => true, 'board' => 1, 'name' => 'Ana pano', 'rev' => 0, 'data' => null]);
        $b->post('save', ['rev' => 0, 'data' => $this->data(2), 'name' => 'Göl panosu'])->assertOk()->assertExactJson(['ok' => true, 'rev' => 1]);
        $b->get('load')->assertJson(['rev' => 1, 'name' => 'Göl panosu', 'data' => $this->data(2)]);
        $b->get('rev')->assertExactJson(['ok' => true, 'rev' => 1]);

        // Başka cihaz eski sürümle kaydetmeye çalışır: güncel veri geri döner
        $b->post('save', ['rev' => 0, 'data' => $this->data(5)])->assertStatus(409)->assertJson(['ok' => false, 'rev' => 1, 'data' => $this->data(2)]);
        $b->post('save', ['rev' => 1, 'data' => ['v' => 2, 'cards' => []]])->assertStatus(400)->assertJson(['error' => 'Pano verisi okunamadı.']);
        $b->post('save', ['rev' => 0, 'board' => 99, 'data' => $this->data(1)])->assertStatus(404);
        $b->get('boards')->assertJson(['boards' => [['id' => 1, 'name' => 'Göl panosu', 'cards' => 2]]]);
    }

    public function test_empty_strings_and_whitespace_survive_unchanged(): void
    {
        $b = $this->signedIn();
        $data = ['v' => 2, 'cards' => [['id' => 'a', 'text' => '  boşluklu  ', 'title' => '']], 'links' => []];
        $b->post('save', ['rev' => 0, 'data' => $data])->assertOk();
        $this->assertSame($data, $b->get('load')->json('data'));
    }

    public function test_boards_search_and_versions(): void
    {
        $b = $this->signedIn();
        $id = $b->post('board_create', ['name' => '  '])->assertOk()->assertJson(['name' => 'Yeni pano'])->json('board');
        $b->post('board_rename', ['board' => $id, 'name' => ''])->assertStatus(400);
        $b->post('board_rename', ['board' => $id, 'name' => 'Yaratıklar'])->assertOk();
        $b->post('save', ['board' => $id, 'rev' => 0, 'data' => ['v' => 2, 'cards' => [['id' => 'k', 'type' => 'creature', 'name' => 'Kurbağa Kral', 'habitat' => 'Sazlık']], 'links' => []]])->assertOk();
        $b->post('save', ['rev' => 0, 'data' => $this->data(3)])->assertOk();

        $b->post('search', ['q' => 'k'])->assertExactJson(['ok' => true, 'results' => []]);
        $results = $b->post('search', ['q' => 'KURBAĞA'])->assertOk()->json('results');
        $this->assertCount(4, $results);
        $this->assertSame(['board' => $id, 'boardName' => 'Yaratıklar', 'id' => 'k', 'type' => 'creature', 'text' => 'Kurbağa Kral · Sazlık'], $results[3]);
        $b->get('cards_by_type', ['type' => 'creature'])->assertJson(['cards' => [['name' => 'Kurbağa Kral', '_board' => 'Yaratıklar']]]);
        $b->get('cards_by_type', ['type' => 'x'])->assertStatus(400)->assertExactJson(['ok' => false]);

        // Otomatik anlık görüntü 10 dakikada bir
        $this->assertSame(1, BoardVersion::query()->where('board_id', 1)->count());
        $b->post('save', ['rev' => 1, 'data' => $this->data(4)])->assertOk();
        $this->assertSame(1, BoardVersion::query()->where('board_id', 1)->count());
        $b->post('version_save', ['note' => 'Önemli an'])->assertOk();
        $versions = $b->get('versions')->assertOk()->json('versions');
        $this->assertSame('Önemli an', $versions[0]['note']);
        $this->assertSame(4, $versions[0]['card_count']);
        $this->assertMatchesRegularExpression('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/', $versions[0]['created_at']);
        $this->assertSame('yonetici', $versions[0]['username']);

        // Eski sürüme dön: şimdiki hali de geçmişe yazılır
        $b->post('version_restore', ['id' => $versions[1]['id']])->assertOk()->assertJson(['rev' => 3, 'data' => $this->data(3)]);
        $this->assertSame('Geri dönmeden önceki hali', BoardVersion::query()->orderByDesc('id')->value('note'));
        $b->post('version_restore', ['id' => 9999])->assertStatus(404);
        $b->post('version_save', ['board' => 77])->assertStatus(404)->assertJson(['error' => 'Kaydedilecek bir şey yok.']);
    }

    public function test_history_keeps_sixty_versions(): void
    {
        $b = $this->signedIn();
        $b->post('save', ['rev' => 0, 'data' => $this->data(1)]);
        for ($i = 0; $i < 65; $i++) {
            $b->post('version_save');
        }
        $this->assertSame(60, BoardVersion::query()->count());
    }

    public function test_docs_and_task_board(): void
    {
        $b = $this->signedIn();
        $b->get('doc_load')->assertExactJson(['ok' => true, 'doc' => 1, 'title' => 'Oyun tasarım belgesi', 'rev' => 0, 'data' => null]);
        $b->get('doc_load', ['doc' => 2])->assertJson(['title' => 'Görev tahtası']);
        $b->post('doc_save', ['rev' => 0, 'data' => ['foo' => 1]])->assertStatus(400);
        $doc = ['title' => 'Ornek GDD', 'sections' => [['id' => 's1', 'body' => '# Merhaba']]];
        $b->post('doc_save', ['rev' => 0, 'data' => $doc])->assertExactJson(['ok' => true, 'rev' => 1]);
        $b->post('doc_save', ['rev' => 0, 'data' => $doc])->assertStatus(409)->assertJson(['rev' => 1, 'data' => $doc]);
        $b->get('doc_rev')->assertExactJson(['ok' => true, 'rev' => 1]);
        $b->get('doc_load')->assertJson(['title' => 'Ornek GDD']);
        $b->post('doc_save', ['doc' => 2, 'rev' => 0, 'data' => ['tasks' => [['id' => 't', 'title' => 'Balık tut']]]])->assertOk();
        $b->get('doc_load', ['doc' => 2])->assertJson(['title' => 'Oyun tasarım belgesi', 'data' => ['tasks' => [['title' => 'Balık tut']]]]);

        $b->post('doc_version_save')->assertOk();
        $versions = $b->get('doc_versions')->json('versions');
        $this->assertCount(2, $versions);
        $this->assertSame(strlen((string) json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)), $versions[0]['size']);
        $b->post('doc_save', ['rev' => 1, 'data' => ['sections' => []]])->assertOk();
        $b->post('doc_restore', ['id' => $versions[0]['id']])->assertOk()->assertJson(['rev' => 3, 'data' => $doc]);
        $this->assertSame(3, DocVersion::query()->where('doc_id', 1)->count());
    }

    /** Panelin eski sürümü açık kalmış bir sekme, tanımadığı yeni kart türlerini silerek kaydedemez. */
    public function test_saves_from_an_outdated_page_are_refused(): void
    {
        $b = $this->signedIn();
        $b->post('save', ['rev' => 0, 'data' => ['cards' => [], 'links' => []]])->assertStatus(409)->assertJson(['code' => 'stale']);
        $b->post('save', ['rev' => 0, 'data' => ['v' => 1, 'cards' => [], 'links' => []]])->assertStatus(409);
        $b->post('save', ['rev' => 0, 'data' => $this->data(1)])->assertOk();
    }
}
