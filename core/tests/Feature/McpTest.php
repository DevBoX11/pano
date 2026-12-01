<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Actions\ActionTable;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use App\Services\AiAccess\Grants;
use App\Services\AiAccess\Tokens;
use App\Services\Projects\Perms;
use App\Support\Dates;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** MCP sunucusu: asistan, kişinin verdiği izinle, projedeki menüleri araç olarak kullanır. */
final class McpTest extends TestCase
{
    private const VERIFIER = 'dogrulayici-cok-uzun-ve-rastgele-bir-metin-0123456789abcdef';

    /** Kişi adına asistan belirteci (OAuth akışının sonucu). */
    private function token(User $user, array $perms, bool $owner = false, int $project = 1): string
    {
        $grant = Grants::create($user, $project, 'mgc_test', 'Claude', $perms, $owner);
        $challenge = rtrim(strtr(base64_encode(hash('sha256', self::VERIFIER, true)), '+/', '-_'), '=');
        $tokens = app(Tokens::class);
        $code = $tokens->issueCode($grant, $challenge, 'https://claude.ai/api/mcp/auth_callback', 'http://localhost/mcp.php');

        return $tokens->exchange($code, self::VERIFIER, 'https://claude.ai/api/mcp/auth_callback', 'mgc_test')['access_token'];
    }

    private function rpc(?string $token, string $method, array $params = [], int $id = 1): TestResponse
    {
        $b = $this->browser();
        $b->headers = ['Accept' => 'application/json, text/event-stream'] + ($token !== null ? ['Authorization' => 'Bearer '.$token] : []);

        return $b->raw('POST', '/mcp', [], (string) json_encode(['jsonrpc' => '2.0', 'id' => $id, 'method' => $method, 'params' => $params]), ['Content-Type' => 'application/json']);
    }

    private function use(string $token, string $tool, array $args = []): array
    {
        return $this->rpc($token, 'tools/call', ['name' => $tool, 'arguments' => $args])->assertOk()->json('result');
    }

    /** @return list<string> */
    private function names(string $token): array
    {
        return array_column($this->rpc($token, 'tools/list')->assertOk()->json('result.tools'), 'name');
    }

    public function test_every_project_action_is_a_tool_or_says_why_not(): void
    {
        foreach (ActionTable::all() as $name => $a) {
            if ($a->level === null) {
                $this->assertNull($a->tool, "$name: proje ucu değil, araç olamaz");

                continue;
            }
            $this->assertTrue(($a->tool === null) !== ($a->noTool === null), "$name: ->tool() ya da ->noTool() gerekli (yalnız biri)");
            if ($a->reauth) {
                $this->assertNull($a->tool, "$name: şifre isteyen uç asistana açılamaz");
            }
        }
    }

    public function test_unauthenticated_gets_401_with_metadata_pointer(): void
    {
        $r = $this->rpc(null, 'initialize')->assertStatus(401);
        $this->assertStringContainsString('resource_metadata="http://localhost/oauth.php?meta=resource"', (string) $r->headers->get('WWW-Authenticate'));
        $this->rpc('mga_yanlis', 'tools/list')->assertStatus(401);
    }

    public function test_initialize_and_ping(): void
    {
        $t = $this->token($this->makeUser('sahip', 'admin'), Perms::LEGACY_VIEWER);
        $init = $this->rpc($t, 'initialize', ['protocolVersion' => '2025-06-18', 'capabilities' => [], 'clientInfo' => ['name' => 'claude', 'version' => '1']])->assertOk()->json('result');
        $this->assertSame('2025-06-18', $init['protocolVersion']);
        $this->assertSame('Stüdyo Paneli', $init['serverInfo']['name']);
        $this->assertArrayHasKey('tools', $init['capabilities']);
        $this->rpc($t, 'ping')->assertOk()->assertJsonPath('result', []);
        $b = $this->browser();
        $b->headers = ['Authorization' => 'Bearer '.$t];
        $b->raw('POST', '/mcp', [], (string) json_encode(['jsonrpc' => '2.0', 'method' => 'notifications/initialized']), ['Content-Type' => 'application/json'])->assertStatus(202);
        $this->rpc($t, 'yok/boyle')->assertOk()->assertJsonPath('error.code', -32601);
    }

    public function test_tool_list_follows_grant_and_person(): void
    {
        $u = $this->makeUser('ayse', 'editor');
        $t = $this->token($u, ['board' => 'view', 'finance' => 'none']);
        $names = $this->names($t);
        $this->assertContains('load', $names);
        $this->assertNotContains('save', $names);
        $this->assertNotContains('fin_load', $names);
        $this->assertNotContains('report_file', $names);
        $this->assertNotContains('members', $names, 'sahip işi değil');
        $this->assertContains('notifications', $names);
        $tool = collect($this->rpc($t, 'tools/list')->json('result.tools'))->firstWhere('name', 'load');
        $this->assertTrue($tool['annotations']['readOnlyHint']);
        $this->assertSame('object', $tool['inputSchema']['type']);

        // Kişinin yetkisi sonradan düşerse asistanınki de düşer
        ProjectMember::query()->where('user_id', $u->id)->update(['perms' => json_encode(['board' => 'none'])]);
        $this->assertNotContains('load', $this->names($t));
    }

    public function test_calls_work_and_are_attributed(): void
    {
        $u = $this->makeUser('ayse', 'editor');
        $t = $this->token($u, Perms::LEGACY_EDITOR);
        $load = $this->use($t, 'load');
        $this->assertFalse($load['isError']);
        $board = json_decode($load['content'][0]['text'], true);
        $saved = $this->use($t, 'save', ['board' => $board['board'], 'rev' => $board['rev'], 'data' => ['v' => 2, 'cards' => [['id' => 'k1', 'type' => 'note', 'x' => 0, 'y' => 0, 'text' => 'Claude yazdı']], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]]]);
        $this->assertFalse($saved['isError'], $saved['content'][0]['text'] ?? '');
        $this->assertSame('ayse · Claude ile', DB::table('pano_activity')->orderByDesc('id')->value('actor_name'));
        $this->assertStringContainsString('Claude ile', (string) DB::table('pano_logs')->where('event', 'save')->orderByDesc('id')->value('detail'));
    }

    public function test_denied_and_hidden_tools_return_errors(): void
    {
        $t = $this->token($this->makeUser('ayse', 'editor'), ['board' => 'view']);
        $r = $this->use($t, 'save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [], 'links' => []]]);
        $this->assertTrue($r['isError']);
        $this->assertStringContainsString('yetkin yok', $r['content'][0]['text']);
        $this->rpc($t, 'tools/call', ['name' => 'report_file', 'arguments' => []])->assertOk()->assertJsonPath('error.code', -32602);
        $this->rpc($t, 'tools/call', ['name' => 'users', 'arguments' => []])->assertOk()->assertJsonPath('error.code', -32602);
    }

    public function test_owner_tools_need_owner_actions(): void
    {
        $owner = $this->makeUser('sahip', 'admin');
        $this->assertNotContains('members', $this->names($this->token($owner, Perms::all(), false)));
        $this->assertContains('members', $this->names($this->token($owner, Perms::all(), true)));
    }

    public function test_removed_member_and_revoked_grant_lose_access(): void
    {
        $u = $this->makeUser('ayse', 'editor');
        $t = $this->token($u, Perms::LEGACY_EDITOR);
        $this->rpc($t, 'tools/list')->assertOk();
        ProjectMember::query()->where('user_id', $u->id)->delete();
        $this->rpc($t, 'tools/list')->assertStatus(401);

        $v = $this->makeUser('veli', 'editor');
        $t2 = $this->token($v, Perms::LEGACY_EDITOR);
        app(Tokens::class)->revokeGrant((int) DB::table('pano_ai_grants')->where('user_id', $v->id)->value('id'));
        $this->rpc($t2, 'tools/list')->assertStatus(401);
    }

    public function test_frozen_project_refuses_writes(): void
    {
        $t = $this->token($this->makeUser('ayse', 'editor'), Perms::LEGACY_EDITOR);
        Project::query()->whereKey(1)->update(['disabled_at' => Dates::now()]);
        $this->assertFalse($this->use($t, 'boards')['isError']);
        $r = $this->use($t, 'board_create', ['name' => 'X']);
        $this->assertTrue($r['isError']);
        $this->assertStringContainsString('donduruldu', $r['content'][0]['text']);
    }

    public function test_other_projects_data_never_reachable(): void
    {
        Project::query()->create(['id' => 2, 'name' => 'B', 'created_at' => Dates::now()]);
        $foreign = (int) DB::table('pano_boards')->insertGetId(['project_id' => 2, 'name' => 'B GIZLI', 'rev' => 0, 'data' => '{"cards":[{"id":"x","text":"B-GIZLI"}],"links":[]}']);
        $t = $this->token($this->makeUser('ayse', 'editor'), Perms::LEGACY_EDITOR);
        $r = $this->use($t, 'load', ['board' => $foreign]);
        $this->assertTrue($r['isError']);
        $this->assertStringNotContainsString('B-GIZLI', json_encode($r));
        $this->assertStringNotContainsString('B GIZLI', json_encode($this->use($t, 'boards')));
    }

    public function test_rate_limit(): void
    {
        $t = $this->token($this->makeUser('ayse', 'editor'), Perms::LEGACY_EDITOR);
        for ($i = 0; $i < 120; $i++) {
            $this->rpc($t, 'tools/call', ['name' => 'rev', 'arguments' => []])->assertOk();
        }
        $this->rpc($t, 'tools/call', ['name' => 'rev', 'arguments' => []])->assertStatus(429);
    }
}
