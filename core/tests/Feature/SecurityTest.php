<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use App\Services\System\SecurityAudit;
use Tests\TestCase;

/** v4.19 güvenlik sıkılaştırmaları. */
final class SecurityTest extends TestCase
{
    public function test_sensitive_actions_need_a_fresh_password(): void
    {
        $admin = $this->signedIn();
        // Girişten hemen sonra pencere açık
        $admin->post('user_add', ['username' => 'ayse', 'password' => 'Uzun-ve-Guclu-Sifre-2026!', 'role' => 'user'])->assertOk();
        $this->travel(11)->minutes();
        $admin->post('user_add', ['username' => 'veli', 'password' => 'Uzun-ve-Guclu-Sifre-2026!', 'role' => 'admin'])
            ->assertStatus(403)->assertJsonPath('code', 'reauth');
        $admin->post('mail_clear')->assertJsonPath('code', 'reauth');
        $admin->post('reauth', ['password' => 'yanlış'])->assertStatus(403);
        $admin->post('reauth', ['password' => self::PASSWORD])->assertOk();
        $admin->post('user_add', ['username' => 'veli', 'password' => 'Uzun-ve-Guclu-Sifre-2026!', 'role' => 'admin'])->assertOk();
        $this->assertSame('reauth', $admin->get('logs')->json('logs.1.event'));
    }

    public function test_password_guessing_with_a_stolen_session_ends_it(): void
    {
        $b = $this->signedIn('ali', 'editor');
        for ($i = 0; $i < 4; $i++) {
            $b->post('reauth', ['password' => "tahmin{$i}"])->assertStatus(403);
        }
        $b->post('reauth', ['password' => 'tahmin5'])->assertStatus(429);
        $b->get('me')->assertStatus(401); // oturum kapandı
        // Doğru şifreyle yeniden girilebilir, ama aynı oturumda tahmin sürdürülemez
        $c = $this->signedIn('ali', 'editor');
        $c->post('reauth', ['password' => self::PASSWORD])->assertStatus(429);
    }

    public function test_get_cannot_change_state(): void
    {
        $b = $this->signedIn();
        $b->get('logout')->assertStatus(405);
        $b->get('update_cancel')->assertStatus(405);
        $b->get('me')->assertOk();
    }

    public function test_install_wizard_is_admin_only(): void
    {
        $this->signedIn('izleyici', 'viewer')->visit('/install?yeniden=1')->assertOk()->assertSee('Panel zaten kurulu')->assertDontSee('Ayarları yeniden yap');
        $this->signedIn()->visit('/install?yeniden=1')->assertOk()->assertSee('Ayarları yeniden yap');
        User::query()->delete();
        $this->browser()->visit('/install')->assertOk()->assertSee('Kurulum kilitli');
    }

    public function test_php_patch_level_is_checked(): void
    {
        $this->assertFalse(SecurityAudit::phpPatched('8.3.6'));
        $this->assertTrue(SecurityAudit::phpPatched('8.3.36'));
        $this->assertTrue(SecurityAudit::phpPatched('8.4.30-1ubuntu'));
        $this->assertFalse(SecurityAudit::phpPatched('8.5.2'));
        $this->assertTrue(SecurityAudit::phpPatched('8.6.0'));
    }

    public function test_link_preview_only_reaches_public_web_ports(): void
    {
        $b = $this->signedIn('ali', 'editor');
        foreach (['http://100.64.0.1/', 'http://192.0.2.10/', 'http://8.8.8.8:22/', 'https://8.8.8.8:8443/x'] as $url) {
            $b->post('unfurl', ['url' => $url])->assertStatus(400);
        }
    }
}
