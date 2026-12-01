<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\ProjectMember;
use App\Services\AiAccess\Tokens;
use App\Services\Projects\Perms;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\Browser;
use Tests\TestCase;

/** Panelin OAuth 2.1 yetkilendirme sunucusu: asistan (Claude, ChatGPT) bir kişi adına, seçilen projede bağlanır. */
final class OAuthTest extends TestCase
{
    private const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';

    private const VERIFIER = 'dogrulayici-cok-uzun-ve-rastgele-bir-metin-0123456789abcdef';

    private static function challenge(string $verifier = self::VERIFIER): string
    {
        return rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '=');
    }

    private function register(string $redirect = self::CLAUDE): string
    {
        $r = $this->browser()->raw('POST', '/oauth?step=register', [], (string) json_encode([
            'client_name' => 'Claude', 'redirect_uris' => [$redirect], 'token_endpoint_auth_method' => 'none',
            'grant_types' => ['authorization_code', 'refresh_token'], 'response_types' => ['code'],
        ]), ['Content-Type' => 'application/json']);
        $r->assertStatus(201);

        return (string) $r->json('client_id');
    }

    private function authorizeQuery(string $client, string $redirect = self::CLAUDE): string
    {
        return http_build_query([
            'step' => 'authorize', 'response_type' => 'code', 'client_id' => $client, 'redirect_uri' => $redirect,
            'code_challenge' => self::challenge(), 'code_challenge_method' => 'S256', 'state' => 'durum-1',
            'resource' => 'http://localhost/mcp.php', 'scope' => 'panel',
        ]);
    }

    /** Giriş yapmış kişi izin verir; dönen yönlendirme adresindeki kod. */
    private function approve(Browser $b, string $client, array $perms = [], bool $owner = false, string $redirect = self::CLAUDE): string
    {
        $page = $b->visit('/oauth?'.$this->authorizeQuery($client, $redirect))->assertOk();
        preg_match('/name="csrf" value="([^"]+)"/', (string) $page->getContent(), $m);
        $form = ['csrf' => $m[1] ?? '', 'decision' => 'allow', 'project' => 1, 'perm' => $perms, 'owner_actions' => $owner ? '1' : '', 'password' => self::PASSWORD];
        $done = $b->raw('POST', '/oauth?'.$this->authorizeQuery($client, $redirect), $form)->assertOk();
        $this->assertMatchesRegularExpression('#'.preg_quote($redirect, '#').'\?code=#', html_entity_decode((string) $done->getContent()));
        preg_match('/[?&]code=([A-Za-z0-9_-]+)/', html_entity_decode((string) $done->getContent()), $c);
        $this->assertStringContainsString('iss=', html_entity_decode((string) $done->getContent()));

        return $c[1] ?? '';
    }

    private function token(array $form)
    {
        return $this->browser()->raw('POST', '/oauth?step=token', $form);
    }

    private function exchange(string $client, string $code, string $verifier = self::VERIFIER, string $redirect = self::CLAUDE)
    {
        return $this->token(['grant_type' => 'authorization_code', 'code' => $code, 'code_verifier' => $verifier, 'redirect_uri' => $redirect, 'client_id' => $client, 'resource' => 'http://localhost/mcp.php']);
    }

    public function test_metadata(): void
    {
        $res = $this->browser()->raw('GET', '/oauth?meta=resource')->assertOk()->json();
        $this->assertSame('http://localhost/mcp.php', $res['resource']);
        $this->assertSame(['http://localhost'], $res['authorization_servers']);
        $srv = $this->browser()->raw('GET', '/oauth?meta=server')->assertOk()->json();
        $this->assertSame('http://localhost', $srv['issuer']);
        $this->assertSame(['S256'], $srv['code_challenge_methods_supported']);
        $this->assertTrue($srv['client_id_metadata_document_supported']);
        $this->assertTrue($srv['authorization_response_iss_parameter_supported']);
        $this->assertSame(['none'], $srv['token_endpoint_auth_methods_supported']);
        foreach (['authorization_endpoint', 'token_endpoint', 'registration_endpoint', 'revocation_endpoint'] as $k) {
            $this->assertStringStartsWith('http://localhost/oauth.php?step=', $srv[$k]);
        }
    }

    public function test_registration_rejects_unknown_redirects(): void
    {
        $this->browser()->raw('POST', '/oauth?step=register', [], (string) json_encode(['client_name' => 'Kötü', 'redirect_uris' => ['https://evil.example/cb']]), ['Content-Type' => 'application/json'])->assertStatus(400);
        $this->assertNotSame('', $this->register('http://127.0.0.1:4567/callback'));
    }

    public function test_cimd_client_is_fetched(): void
    {
        Http::fake(['https://claude.ai/oauth/claude-code-client-metadata' => Http::response([
            'client_id' => 'https://claude.ai/oauth/claude-code-client-metadata', 'client_name' => 'Claude Code',
            'redirect_uris' => ['http://localhost/callback', 'http://127.0.0.1/callback'], 'token_endpoint_auth_method' => 'none',
        ])]);
        $b = $this->signedIn('sahip', 'admin');
        $code = $this->approve($b, 'https://claude.ai/oauth/claude-code-client-metadata', [], false, 'http://localhost:51234/callback');
        $this->exchange('https://claude.ai/oauth/claude-code-client-metadata', $code, self::VERIFIER, 'http://localhost:51234/callback')->assertOk();
    }

    public function test_login_page_when_signed_out_and_consent_when_signed_in(): void
    {
        $client = $this->register();
        $this->assertStringContainsString('id="u"', (string) $this->browser()->visit('/oauth?'.$this->authorizeQuery($client))->assertOk()->getContent());
        $page = (string) $this->signedIn('sahip', 'admin')->visit('/oauth?'.$this->authorizeQuery($client))->assertOk()->getContent();
        $this->assertStringContainsString('Claude', $page);
        $this->assertStringContainsString('claude.ai', $page);
        $this->assertStringContainsString('İlk proje', $page);
    }

    public function test_full_flow_and_perms_are_clipped_to_the_person(): void
    {
        $client = $this->register();
        $u = $this->makeUser('ayse', 'viewer'); // eski görüntüleyici: finans yok
        $code = $this->approve($this->signedIn('ayse'), $client, ['finance' => 'delete', 'board' => 'view'], true);
        $t = $this->exchange($client, $code)->assertOk()->json();
        $this->assertStringStartsWith('mga_', $t['access_token']);
        $this->assertStringStartsWith('mgf_', $t['refresh_token']);
        $this->assertSame('Bearer', $t['token_type']);
        $this->assertSame(3600, $t['expires_in']);
        $grant = DB::table('pano_ai_grants')->where('user_id', $u->id)->first();
        $perms = json_decode($grant->perms, true);
        $this->assertSame('none', $perms['finance'], 'kişinin yetkisinden fazla verilemez');
        $this->assertSame('view', $perms['board']);
        $this->assertSame(0, (int) $grant->owner_actions, 'sahip olmayan sahip işi alamaz');
        $this->assertSame('Claude', $grant->client_name);
        $this->assertSame(0, DB::table('pano_oauth_tokens')->where('hash', $t['access_token'])->count(), 'düz metin saklanmaz');
    }

    public function test_code_rules(): void
    {
        $client = $this->register();
        $b = $this->signedIn('sahip', 'admin');
        $this->exchange($client, $this->approve($b, $client), 'yanlis-dogrulayici-yanlis-dogrulayici-yanlis-dogrulayici')->assertStatus(400)->assertJson(['error' => 'invalid_grant']);
        $code = $this->approve($b, $client);
        $this->exchange($client, $code)->assertOk();
        $this->exchange($client, $code)->assertStatus(400)->assertJson(['error' => 'invalid_grant']);
        $late = $this->approve($b, $client);
        $this->travel(61)->seconds();
        $this->exchange($client, $late)->assertStatus(400)->assertJson(['error' => 'invalid_grant']);
        $this->travelBack();
        $other = $this->approve($b, $client);
        $this->exchange($client, $other, self::VERIFIER, 'http://127.0.0.1:9/callback')->assertStatus(400)->assertJson(['error' => 'invalid_grant']);
    }

    public function test_refresh_rotates_and_reuse_kills_the_family(): void
    {
        $client = $this->register();
        $t = $this->exchange($client, $this->approve($this->signedIn('sahip', 'admin'), $client))->json();
        $n = $this->token(['grant_type' => 'refresh_token', 'refresh_token' => $t['refresh_token'], 'client_id' => $client])->assertOk()->json();
        $this->assertNotSame($t['refresh_token'], $n['refresh_token']);
        // Eski yenileme belirteci yeniden gelirse (çalınmış olabilir) zincirin hepsi iptal
        $this->token(['grant_type' => 'refresh_token', 'refresh_token' => $t['refresh_token'], 'client_id' => $client])->assertStatus(400)->assertJson(['error' => 'invalid_grant']);
        $this->token(['grant_type' => 'refresh_token', 'refresh_token' => $n['refresh_token'], 'client_id' => $client])->assertStatus(400);
        $this->assertNull(app(Tokens::class)->authenticate($n['access_token']));
    }

    public function test_consent_needs_password_and_csrf(): void
    {
        $client = $this->register();
        $b = $this->signedIn('sahip', 'admin');
        $page = $b->visit('/oauth?'.$this->authorizeQuery($client))->assertOk();
        preg_match('/name="csrf" value="([^"]+)"/', (string) $page->getContent(), $m);
        $b->raw('POST', '/oauth?'.$this->authorizeQuery($client), ['csrf' => 'yanlis', 'decision' => 'allow', 'project' => 1, 'password' => self::PASSWORD])->assertStatus(400);
        $this->travel(11)->minutes(); // girişteki şifre doğrulamasının süresi geçsin: izin şifre istemeli
        $page = $b->visit('/oauth?'.$this->authorizeQuery($client))->assertOk();
        $this->assertStringContainsString('name="password"', (string) $page->getContent());
        $wrong = $b->raw('POST', '/oauth?'.$this->authorizeQuery($client), ['csrf' => $m[1], 'decision' => 'allow', 'project' => 1, 'password' => 'yanlis-sifre'])->assertOk();
        $this->assertStringNotContainsString('code=', (string) $wrong->getContent());
        $deny = $b->raw('POST', '/oauth?'.$this->authorizeQuery($client), ['csrf' => $m[1], 'decision' => 'deny'])->assertOk();
        $this->assertStringContainsString('error=access_denied', html_entity_decode((string) $deny->getContent()));
    }

    public function test_foreign_project_cannot_be_chosen(): void
    {
        $client = $this->register();
        DB::table('pano_projects')->insert(['id' => 2, 'name' => 'B', 'quota_bytes' => 1, 'created_at' => '2026-11-25 10:00:00']);
        $b = $this->signedIn('sahip', 'admin');
        $page = $b->visit('/oauth?'.$this->authorizeQuery($client))->assertOk();
        preg_match('/name="csrf" value="([^"]+)"/', (string) $page->getContent(), $m);
        $b->raw('POST', '/oauth?'.$this->authorizeQuery($client), ['csrf' => $m[1], 'decision' => 'allow', 'project' => 2, 'password' => self::PASSWORD])->assertStatus(400);
    }

    public function test_revoke(): void
    {
        $client = $this->register();
        $t = $this->exchange($client, $this->approve($this->signedIn('sahip', 'admin'), $client))->json();
        $this->token([])->assertStatus(400);
        $this->browser()->raw('POST', '/oauth?step=revoke', ['token' => $t['refresh_token'], 'client_id' => $client])->assertOk();
        $this->assertNull(app(Tokens::class)->authenticate($t['access_token']));
    }

    public function test_member_removed_or_deleted_loses_token(): void
    {
        $client = $this->register();
        $u = $this->makeUser('ayse', 'editor');
        $t = $this->exchange($client, $this->approve($this->signedIn('ayse'), $client, Perms::LEGACY_EDITOR))->json();
        $this->assertNotNull(app(Tokens::class)->authenticate($t['access_token']));
        ProjectMember::query()->where('user_id', $u->id)->delete();
        $this->assertNull(app(Tokens::class)->authenticate($t['access_token']));
    }
}
