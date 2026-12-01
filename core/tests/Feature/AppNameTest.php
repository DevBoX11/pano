<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Support\AppName;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Panelin adı: kurulumda belirlenir, Sistem sayfasından değişir, her yerde görünür. */
final class AppNameTest extends TestCase
{
    public function test_default_name_on_a_fresh_panel(): void
    {
        $this->assertSame(AppName::DEFAULT, AppName::get());
        $this->assertSame(AppName::DEFAULT, $this->browser()->get('status')->json('name'));
        $this->browser()->visit('/')->assertOk()->assertSee('<title>Giriş · '.AppName::DEFAULT.'</title>', false);
    }

    public function test_admin_renames_the_panel(): void
    {
        $admin = $this->signedIn();
        $admin->post('app_name_save', ['name' => '  Gece   Stüdyosu '])->assertOk()->assertJson(['name' => 'Gece Stüdyosu']);
        AppName::forget();
        $this->assertSame('Gece Stüdyosu', AppName::get());
        $this->assertSame('Gece Stüdyosu', $admin->get('sys_info')->json('name'));
        $this->assertSame('app_name_change', $admin->get('logs')->json('logs.0.event'));

        $this->browser()->visit('/')->assertOk()->assertSee('Gece Stüdyosu')->assertDontSee('Moganbox');
        $this->assertStringContainsString('issuer=Gece%20St', (string) $admin->post('totp_begin')->json('uri'));

        $admin->post('app_name_save', ['name' => ''])->assertStatus(400);
        $admin->post('app_name_save', ['name' => str_repeat('a', 41)])->assertStatus(400);
        $this->signedIn('uye', 'user')->post('app_name_save', ['name' => 'Başka'])->assertStatus(403);
    }

    public function test_existing_install_keeps_its_old_name(): void
    {
        DB::table('pano_meta')->where('k', 'app_name')->delete();
        $this->makeUser();
        $migration = require database_path('migrations/2026_12_01_000015_app_name.php');
        $migration->up();
        AppName::forget();
        $this->assertSame('Moganbox Console', AppName::get());
    }
}
