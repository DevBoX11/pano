<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Access;
use App\Enums\Module;
use App\Models\ProjectMember;
use App\Services\Projects\Perms;
use App\Services\Projects\ProjectAccess;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Proje sahipliği ve üyenin modül yetkileri. */
final class ProjectAccessTest extends TestCase
{
    public function test_owner_has_every_level(): void
    {
        $owner = $this->makeUser('sahip', 'admin');
        foreach (Module::cases() as $m) {
            $this->assertSame(Access::Owner, ProjectAccess::level($owner, 1, $m));
        }
        $this->assertTrue(ProjectAccess::isOwner($owner, 1));
    }

    public function test_member_levels_come_from_perms(): void
    {
        $u = $this->makeUser('uye', 'viewer');
        ProjectMember::query()->where('user_id', $u->id)->update(['perms' => json_encode(['finance' => 'view'])]);
        $this->assertSame(Access::View, ProjectAccess::level($u, 1, Module::Finance));
        $this->assertSame(Access::None, ProjectAccess::level($u, 1, Module::Board));
        $this->assertFalse(ProjectAccess::isOwner($u, 1));
    }

    public function test_non_member_has_none(): void
    {
        $u = $this->makeUser('yabanci', 'viewer');
        ProjectMember::query()->where('user_id', $u->id)->delete();
        $this->assertSame(Access::None, ProjectAccess::level($u, 1, Module::Board));
    }

    public function test_access_levels_are_ordered(): void
    {
        $this->assertTrue(Access::Delete->atLeast(Access::Edit));
        $this->assertTrue(Access::Owner->atLeast(Access::Delete));
        $this->assertFalse(Access::Edit->atLeast(Access::Delete));
    }

    public function test_migration_maps_legacy_roles(): void
    {
        foreach (['editor' => 200, 'viewer' => 201] as $role => $id) {
            DB::table('pano_users')->insert(['id' => $id, 'username' => 'eski'.$role, 'password_hash' => 'x', 'role' => $role]);
            DB::table('pano_project_members')->insert(['project_id' => 1, 'user_id' => $id, 'role' => $role, 'created_at' => '2026-11-25 10:00:00']);
        }
        (require database_path('migrations/2026_11_27_000011_project_access.php'))->up();

        $this->assertSame('user', DB::table('pano_users')->where('id', 200)->value('role'));
        $this->assertSame('user', DB::table('pano_users')->where('id', 201)->value('role'));
        $ed = DB::table('pano_project_members')->where('user_id', 200)->first();
        $vi = DB::table('pano_project_members')->where('user_id', 201)->first();
        $this->assertSame('member', $ed->role);
        $this->assertSame(Perms::LEGACY_EDITOR, json_decode($ed->perms, true));
        $this->assertSame(Perms::LEGACY_VIEWER, json_decode($vi->perms, true));
    }

    public function test_normalize_drops_unknown(): void
    {
        $p = Perms::normalize(['board' => 'delete', 'x' => 'view', 'gdd' => 'boss']);
        $this->assertSame('delete', $p['board']);
        $this->assertSame('none', $p['gdd']);
        $this->assertArrayNotHasKey('x', $p);
        $this->assertCount(\count(Module::cases()), $p);
    }

    public function test_legacy_presets_match_todays_access(): void
    {
        $this->assertSame('none', Perms::LEGACY_VIEWER['finance']);
        $this->assertSame('view', Perms::LEGACY_EDITOR['reports']);
        $this->assertSame('delete', Perms::LEGACY_EDITOR['finance']);
        $this->assertSame(['view'], array_values(array_unique(Perms::NEW_MEMBER)));
    }
}
