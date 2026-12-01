<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\AiAccess\Grants;
use App\Services\Projects\Perms;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Kişi kendi asistan bağlantılarını görür ve keser; proje sahibi projedekileri görür ve keser. */
final class AiGrantsTest extends TestCase
{
    public function test_person_lists_and_revokes_own_connections(): void
    {
        $ayse = $this->makeUser('ayse', 'editor');
        $veli = $this->makeUser('veli', 'editor');
        $mine = Grants::create($ayse, 1, 'mgc_x', 'Claude', Perms::LEGACY_EDITOR, false);
        $theirs = Grants::create($veli, 1, 'mgc_y', 'ChatGPT', Perms::LEGACY_EDITOR, false);
        $b = $this->signedIn('ayse');
        $r = $b->get('ai_grants')->assertOk()->json();
        $this->assertSame('http://localhost/mcp.php', $r['mcp_url']);
        $this->assertSame(['Claude'], array_column($r['grants'], 'client_name'));
        $this->assertSame('İlk proje', $r['grants'][0]['project']);
        $b->post('ai_grant_revoke', ['id' => $theirs->id])->assertStatus(404);
        $b->post('ai_grant_revoke', ['id' => $mine->id])->assertOk();
        $this->assertSame([], $b->get('ai_grants')->json('grants'));
        $this->assertTrue(DB::table('pano_logs')->where('event', 'ai_revoke')->exists());
    }

    public function test_owner_sees_and_revokes_project_connections(): void
    {
        $ayse = $this->makeUser('ayse', 'editor');
        $g = Grants::create($ayse, 1, 'mgc_x', 'Claude', Perms::LEGACY_EDITOR, false);
        $o = $this->signedIn('sahip', 'admin');
        $list = $o->get('project_ai_grants')->assertOk()->json('grants');
        $this->assertSame('ayse', $list[0]['username']);
        $o->post('project_ai_grant_revoke', ['id' => $g->id])->assertOk();
        $this->assertNotNull(DB::table('pano_ai_grants')->where('id', $g->id)->value('revoked_at'));
        $this->signedIn('uye', 'editor')->get('project_ai_grants')->assertStatus(403);
    }
}
