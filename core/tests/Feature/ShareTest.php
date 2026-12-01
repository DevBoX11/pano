<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Share;
use Tests\TestCase;

final class ShareTest extends TestCase
{
    public function test_share_link_opens_board_and_reachable_children_only(): void
    {
        $b = $this->signedIn();
        $child = $b->post('board_create', ['name' => 'Alt pano'])->json('board');
        $other = $b->post('board_create', ['name' => 'Gizli pano'])->json('board');
        $b->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [['id' => 'p', 'type' => 'board', 'boardId' => $child]], 'links' => []]])->assertOk();

        $token = $b->post('share_create', ['days' => 3])->assertOk()->json('token'); // geçersiz süre 7 gün olur
        $this->assertMatchesRegularExpression('/^[a-f0-9]{40}$/', $token);
        $share = Share::query()->first();
        $this->assertEqualsWithDelta(time() + 7 * 86400, strtotime($share->expires_at.' UTC'), 5);

        $guest = $this->browser();
        $guest->get('share_load', ['s' => $token])->assertOk()->assertJson(['board' => 1, 'root' => 1, 'rootName' => 'Ana pano', 'rev' => 1]);
        $guest->get('share_load', ['s' => $token, 'board' => $child])->assertOk()->assertJson(['board' => $child, 'name' => 'Alt pano', 'rootName' => 'Ana pano']);
        $guest->get('share_load', ['s' => $token, 'board' => $other])->assertStatus(403)->assertJson(['error' => 'Bu pano paylaşıma dahil değil.']);
        $guest->get('share_rev', ['s' => $token])->assertExactJson(['ok' => true, 'rev' => 1]);
        $guest->get('load')->assertStatus(401);
        $this->assertSame(1, $share->refresh()->views, 'yalnızca kök panonun açılışı sayılır');

        $list = $b->get('shares')->assertOk()->json('shares');
        $this->assertSame($token, $list[0]['token']);
        $b->post('share_revoke', ['id' => $list[0]['id']])->assertOk();
        $guest->get('share_load', ['s' => $token])->assertStatus(404)->assertJson(['code' => 'share']);
        $guest->get('share_load', ['s' => 'bozuk'])->assertStatus(404);
    }

    public function test_expired_share_is_refused(): void
    {
        $b = $this->signedIn();
        $token = $b->post('share_create', ['days' => 1])->json('token');
        $this->assertSame([], array_filter([$b->post('share_create', ['days' => 0])->json('token')], fn ($t) => strlen($t) !== 40));
        $this->travel(25)->hours();
        $this->browser()->get('share_load', ['s' => $token])->assertStatus(404);
        $this->assertCount(1, $this->signedIn()->get('shares')->json('shares'), 'süresiz paylaşım kalır');
    }
}
