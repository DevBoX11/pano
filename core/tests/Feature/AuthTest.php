<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\AuditEntry;
use App\Models\LoginSession;
use App\Models\User;
use App\Services\Auth\Totp;
use App\Services\Crypto\Sealer;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

final class AuthTest extends TestCase
{
    public function test_first_account_is_created_once_and_signs_in(): void
    {
        $b = $this->browser();
        $b->get('status')->assertOk()->assertJson(['auth' => false, 'setup' => true]);
        $b->post('setup', ['username' => 'ab', 'password' => self::PASSWORD])->assertStatus(400);
        $b->post('setup', ['username' => 'yonetici', 'password' => 'kısa'])->assertStatus(400)->assertJsonPath('error', fn ($e) => str_contains($e, 'en az 10'));
        $b->post('setup', ['username' => 'yonetici', 'password' => 'yonetici-1111'])->assertStatus(400)->assertJsonPath('error', 'Şifre kullanıcı adını içermemeli.');
        $b->post('setup', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertOk()->assertJson(['ok' => true, 'user' => 'yonetici']);

        $b->get('status')->assertJson(['auth' => true, 'setup' => false, 'user' => 'yonetici']);
        $this->assertSame('admin', User::query()->first()->role);
        $this->assertStringStartsWith('$argon2id$', User::query()->first()->password_hash);
        $this->browser()->post('setup', ['username' => 'ikinci', 'password' => self::PASSWORD])->assertStatus(409);
    }

    public function test_first_account_owns_the_first_project(): void
    {
        $b = $this->browser();
        $b->post('setup', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertOk();
        $me = $b->get('me')->assertOk()->json();
        $this->assertSame(1, $me['project']['id']);
        $this->assertTrue($me['project']['owner']);
        $b->get('load')->assertOk();
    }

    public function test_breached_password_is_rejected(): void
    {
        $sha = strtoupper(sha1('correct horse battery'));
        $this->pwned = "0000000000000000000000000000000000A:3\r\n".substr($sha, 5).":51234\r\n";
        $this->browser()->post('setup', ['username' => 'yonetici', 'password' => 'correct horse battery'])
            ->assertStatus(400)->assertJsonPath('error', fn ($e) => str_contains($e, '51.234 kez'));
        // Servise yalnızca özetin ilk 5 karakteri gider
        Http::assertSent(fn ($request) => $request->url() === 'https://api.pwnedpasswords.com/range/'.substr($sha, 0, 5));
    }

    public function test_login_logout_and_session_registry(): void
    {
        $this->makeUser();
        $b = $this->browser();
        $b->post('login', ['username' => 'yonetici', 'password' => 'yanlış şifre!!'])->assertStatus(403)->assertJson(['ok' => false, 'error' => 'Kullanıcı adı ya da şifre yanlış.']);
        $b->post('login', ['username' => 'yok', 'password' => 'yanlış şifre!!'])->assertStatus(403)->assertJson(['error' => 'Kullanıcı adı ya da şifre yanlış.']);
        $b->get('me')->assertStatus(401)->assertJson(['ok' => false, 'error' => 'Giriş gerekli.']);

        $b->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertOk()->assertJson(['user' => 'yonetici']);
        $b->get('me')->assertOk()->assertJson(['user' => 'yonetici', 'role' => 'admin', 'roleLabel' => 'Sistem yöneticisi', 'totp' => false, 'passkeys' => 0]);
        $this->assertSame(1, LoginSession::query()->count());
        $this->assertSame(64, strlen(LoginSession::query()->value('id')));
        $this->assertSame(['login_fail', 'login_fail', 'login_ok'], AuditEntry::query()->orderBy('id')->pluck('event')->all());

        $b->post('logout')->assertOk()->assertHeader('Clear-Site-Data', '"cache"');
        $this->assertSame(0, LoginSession::query()->count());
        $b->get('me')->assertStatus(401);
    }

    public function test_revoked_or_expired_session_stops_working(): void
    {
        $b = $this->signedIn();
        $b->get('me')->assertOk();
        LoginSession::query()->update(['last_seen' => gmdate('Y-m-d H:i:s', time() - 15 * 86400)]);
        $b->get('me')->assertStatus(401);
        $this->assertSame(0, LoginSession::query()->count(), 'süresi dolan kayıt silinir');

        $b = $this->signedIn();
        LoginSession::query()->delete();
        $b->get('me')->assertStatus(401);
    }

    public function test_old_bcrypt_hash_is_upgraded_at_login(): void
    {
        $user = $this->makeUser();
        $user->forceFill(['password_hash' => password_hash(self::PASSWORD, PASSWORD_BCRYPT, ['cost' => 4])])->save();
        $this->browser()->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertOk();
        $this->assertStringStartsWith('$argon2id$', $user->refresh()->password_hash);
    }

    public function test_ip_is_locked_after_ten_failures(): void
    {
        $this->makeUser();
        $b = $this->browser();
        for ($i = 0; $i < 10; $i++) {
            $b->post('login', ['username' => 'yonetici', 'password' => 'yanlış '.$i])->assertStatus(403);
        }
        $b->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertStatus(429);
        $b->post('passkey_login_begin')->assertStatus(429);

        $this->travel(16)->minutes();
        $b->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertOk();
    }

    public function test_two_factor_login_with_replay_protection_and_recovery_code(): void
    {
        $b = $this->signedIn();
        $secret = $b->post('totp_begin')->assertOk()->json('secret');
        $totp = new Totp;
        $step = intdiv(time(), 30);
        $b->post('totp_enable', ['password' => 'yanlış', 'code' => $totp->code($secret, $step)])->assertStatus(403)->assertJson(['error' => 'Şifre yanlış.']);
        $b->post('totp_enable', ['password' => self::PASSWORD, 'code' => '000000'])->assertStatus(400);
        $recovery = $b->post('totp_enable', ['password' => self::PASSWORD, 'code' => $totp->code($secret, $step)])->assertOk()->json('recovery');
        $this->assertCount(8, $recovery);

        $user = User::query()->first();
        $this->assertStringStartsWith('v1:', $user->totp_secret, 'gizli anahtar şifreli saklanır');
        $this->assertSame($secret, app(Sealer::class)->unseal($user->totp_secret));
        $b->post('logout');

        // Şifre doğru: oturum henüz açılmaz
        $b->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertOk()->assertJson(['need2fa' => true]);
        $b->get('status')->assertJson(['auth' => false, 'pending2fa' => true]);
        $b->get('me')->assertStatus(401);
        // Kurulumda kullanılan kod yeniden kullanılamaz
        $b->post('login_2fa', ['code' => $totp->code($secret, $step)])->assertStatus(403)->assertJsonPath('error', fn ($e) => str_contains($e, 'az önce kullanıldı'));
        $b->post('login_2fa', ['code' => '123456'])->assertStatus(403);
        $b->post('login_2fa', ['code' => $totp->code($secret, $step + 1)])->assertOk();
        $b->get('me')->assertOk()->assertJson(['totp' => true, 'recovery_left' => 8]);
        $this->assertSame('totp', LoginSession::query()->value('method'));
        $b->post('logout');

        // Kurtarma kodu bir kez geçer
        $b->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD]);
        $b->post('login_2fa', ['code' => strtoupper(str_replace('-', '', $recovery[0]))])->assertOk();
        $b->get('me')->assertJson(['recovery_left' => 7]);
        $b->post('logout');
        $b->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD]);
        $b->post('login_2fa', ['code' => $recovery[0]])->assertStatus(403);

        // Beş yanlış koddan sonra baştan başlamak gerekir
        for ($i = 0; $i < 4; $i++) {
            $b->post('login_2fa', ['code' => '111111']);
        }
        $b->post('login_2fa', ['code' => $totp->code($secret, $step + 2)])->assertStatus(400)->assertJson(['code' => 'expired']);
    }

    public function test_requests_from_other_sites_are_refused(): void
    {
        $this->makeUser();
        $b = $this->browser();
        $b->headers = [];
        $b->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertStatus(403)->assertJson(['ok' => false, 'error' => 'Geçersiz istek.']);

        $b->headers = ['X-Pano' => '1', 'Sec-Fetch-Site' => 'cross-site'];
        $b->get('status')->assertStatus(403);
        $b->headers = ['X-Pano' => '1', 'Sec-Fetch-Site' => 'same-site'];
        $b->get('status')->assertStatus(403);

        $b->headers = ['X-Pano' => '1', 'Origin' => 'https://evil.example'];
        $b->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertStatus(403);
        $b->headers = ['X-Pano' => '1', 'Origin' => 'http://localhost', 'Sec-Fetch-Site' => 'same-origin'];
        $b->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertOk();
    }

    public function test_roles_limit_what_each_user_can_do(): void
    {
        $this->makeUser('yonetici', 'admin');
        $viewer = $this->signedIn('izleyici', 'viewer');
        $editor = $this->signedIn('editor', 'editor');

        $viewer->get('load')->assertOk();
        $viewer->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [], 'links' => []]])->assertStatus(403)->assertJson(['error' => 'Bu işlem için yetkin yok.']);
        $viewer->get('users')->assertStatus(403)->assertJson(['error' => 'Bu işlem için sistem yöneticisi olman gerekiyor.']);
        $editor->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [], 'links' => []]])->assertOk();
        $editor->get('sys_info')->assertStatus(403);
        $editor->get('save')->assertStatus(405)->assertExactJson(['ok' => false]);
        $this->browser()->get('yok_boyle_bir_sey')->assertStatus(404)->assertJson(['error' => 'Bilinmeyen işlem.']);
        $this->browser()->get('load')->assertStatus(401);
    }

    public function test_api_responses_carry_security_headers(): void
    {
        $this->browser()->get('status')
            ->assertHeader('Content-Type', 'application/json; charset=utf-8')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('X-Frame-Options', 'DENY')
            ->assertHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; sandbox")
            ->assertHeader('Referrer-Policy', 'no-referrer');
    }
}
