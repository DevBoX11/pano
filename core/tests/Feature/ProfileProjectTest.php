<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\ShellController;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use App\Support\Dates;
use Tests\TestCase;

/** Hesap özeti (me) etkin projeyi ve yetkileri taşır; kullanıcı listesi projeleri gösterir. */
final class ProfileProjectTest extends TestCase
{
    public function test_owner_sees_every_module_as_delete(): void
    {
        $me = $this->signedIn('sahip', 'admin')->get('me')->assertOk()->json();
        $this->assertTrue($me['system']);
        $this->assertSame(1, $me['project']['id']);
        $this->assertSame('İlk proje', $me['project']['name']);
        $this->assertTrue($me['project']['owner']);
        $this->assertFalse($me['project']['frozen']);
        $this->assertCount(7, $me['project']['perms']);
        $this->assertSame(['delete'], array_values(array_unique($me['project']['perms'])));
        $this->assertSame([['id' => 1, 'name' => 'İlk proje']], $me['projects']);
    }

    public function test_legacy_viewer_perms_are_reported(): void
    {
        $me = $this->signedIn('izleyen', 'viewer')->get('me')->json();
        $this->assertFalse($me['system']);
        $this->assertFalse($me['project']['owner']);
        $this->assertSame('none', $me['project']['perms']['finance']);
        $this->assertSame('view', $me['project']['perms']['board']);
    }

    public function test_user_without_project_gets_null(): void
    {
        $u = $this->makeUser('yalniz', 'viewer');
        ProjectMember::query()->where('user_id', $u->id)->delete();
        $me = $this->signedIn('yalniz')->get('me')->assertOk()->json();
        $this->assertNull($me['project']);
        $this->assertSame([], $me['projects']);
    }

    public function test_user_list_shows_projects(): void
    {
        $admin = $this->signedIn('sahip', 'admin');
        Project::query()->create(['id' => 2, 'name' => 'B oyunu', 'created_at' => Dates::now()]);
        $u = $this->makeUser('ikili', 'viewer');
        ProjectMember::query()->create(['project_id' => 2, 'user_id' => $u->id, 'role' => 'owner', 'created_at' => Dates::now()]);
        $row = collect($admin->get('users')->assertOk()->json('users'))->firstWhere('username', 'ikili');
        $this->assertSame([['id' => 1, 'name' => 'İlk proje', 'owner' => false], ['id' => 2, 'name' => 'B oyunu', 'owner' => true]], $row['projects']);
        $admin->post('user_add', ['username' => 'yeni', 'password' => 'dalgalı göl kenarı', 'role' => 'editor'])->assertStatus(400);
    }

    public function test_boot_payload_matches_me(): void
    {
        $this->signedIn('sahip', 'admin');
        $shell = $this->app->make(ShellController::class);
        $boot = $shell->boot(User::query()->where('username', 'sahip')->firstOrFail());
        $this->assertSame(1, $boot['me']['project']['id']);
    }

    public function test_boot_skips_board_without_board_access(): void
    {
        $u = $this->makeUser('korsuz', 'viewer');
        ProjectMember::query()->where('user_id', $u->id)->update(['perms' => json_encode(['finance' => 'view'])]);
        $boot = $this->app->make(ShellController::class)->boot($u);
        $this->assertArrayNotHasKey('board', $boot);
        $this->assertSame('none', $boot['me']['project']['perms']['board']);
    }
}
