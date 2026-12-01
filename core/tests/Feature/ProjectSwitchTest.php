<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Project;
use App\Models\ProjectMember;
use App\Support\Dates;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Proje seçici ve proje adı. */
final class ProjectSwitchTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Project::query()->create(['id' => 2, 'name' => 'B oyunu', 'created_at' => Dates::now()]);
        Project::query()->create(['id' => 3, 'name' => 'C oyunu', 'created_at' => Dates::now()]);
    }

    public function test_switch_to_member_project(): void
    {
        $user = $this->makeUser('iki', 'admin');
        ProjectMember::query()->create(['project_id' => 2, 'user_id' => $user->id, 'role' => 'owner', 'created_at' => Dates::now()]);
        DB::table('pano_boards')->insert(['project_id' => 2, 'name' => 'B ana', 'rev' => 0]);
        $b = $this->signedIn('iki');
        $this->assertSame(1, $b->get('me')->json('project.id'));
        $this->assertSame(2, $b->post('project_switch', ['id' => 2])->assertOk()->json('me.project.id'));
        $this->assertSame(2, $b->get('me')->json('project.id'));
        $this->assertSame('B ana', $b->get('load')->json('name'));
    }

    public function test_cannot_switch_to_foreign_project(): void
    {
        $b = $this->signedIn('tek', 'admin');
        $b->post('project_switch', ['id' => 3])->assertStatus(404)->assertJson(['error' => 'Bu projeye üye değilsin.']);
        $this->assertSame(1, $b->get('me')->json('project.id'));
    }

    public function test_only_owner_renames(): void
    {
        $this->signedIn('uye', 'editor')->post('project_rename', ['name' => 'Yeni'])->assertStatus(403);
        $this->signedIn('sahip', 'admin')->post('project_rename', ['name' => 'Yeni ad'])->assertOk();
        $this->assertSame('Yeni ad', Project::query()->find(1)->name);
        $this->signedIn('sahip')->post('project_rename', ['name' => ''])->assertStatus(400);
    }
}
