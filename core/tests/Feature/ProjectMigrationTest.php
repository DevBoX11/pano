<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Meta;
use App\Services\Projects\Perms;
use App\Services\Projects\ProjectBackfill;
use App\Support\PanoConfig;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class ProjectMigrationTest extends TestCase
{
    public function test_project_one_exists_after_migration(): void
    {
        $p = DB::table('pano_projects')->where('id', 1)->first();
        $this->assertNotNull($p);
        $this->assertSame('İlk proje', $p->name);
        $this->assertSame(2147483648, (int) $p->quota_bytes);
    }

    public function test_project_columns_are_required(): void
    {
        $this->expectException(QueryException::class);
        DB::table('pano_boards')->insert(['name' => 'x', 'rev' => 0]);
    }

    public function test_backfill_assigns_legacy_rows_and_members(): void
    {
        DB::table('pano_boards')->insert(['id' => 50, 'name' => 'Eski', 'rev' => 0, 'project_id' => 0]);
        DB::table('pano_approvals')->insert(['approval_date' => '2026-11-25', 'topic' => 'T', 'summary' => 'S', 'idem_key' => 'k', 'project_id' => 0, 'created_at' => '2026-11-25 10:00:00']);
        foreach (['admin', 'editor', 'viewer'] as $i => $role) {
            DB::table('pano_users')->insert(['id' => 100 + $i, 'username' => 'u'.$role, 'password_hash' => 'x', 'role' => $role]);
        }
        Meta::write('ai_gemini_key', 'muhurlu');
        Meta::write('fin_rate_type', 'banknote');

        ProjectBackfill::run();
        ProjectBackfill::run(); // ikinci çalışma bir şey değiştirmez

        $this->assertSame(1, (int) DB::table('pano_boards')->where('id', 50)->value('project_id'));
        $this->assertSame(1, (int) DB::table('pano_approvals')->value('project_id'));
        $this->assertSame(['owner', 'member', 'member'], DB::table('pano_project_members')->whereIn('user_id', [100, 101, 102])->orderBy('user_id')->pluck('role')->all());
        $this->assertSame([null, json_encode(Perms::LEGACY_EDITOR), json_encode(Perms::LEGACY_VIEWER)], DB::table('pano_project_members')->whereIn('user_id', [100, 101, 102])->orderBy('user_id')->pluck('perms')->all());
        $this->assertSame(3, DB::table('pano_project_members')->whereIn('user_id', [100, 101, 102])->count());
        $this->assertSame('muhurlu', DB::table('pano_project_settings')->where(['project_id' => 1, 'k' => 'ai_gemini_key'])->value('v'));
        $this->assertSame('banknote', DB::table('pano_project_settings')->where(['project_id' => 1, 'k' => 'fin_rate_type'])->value('v'));
        $this->assertNull(Meta::read('ai_gemini_key'));
        $this->assertNull(Meta::read('fin_rate_type'));
    }

    public function test_same_report_date_in_two_projects(): void
    {
        DB::table('pano_projects')->insert(['id' => 2, 'name' => 'B', 'quota_bytes' => 1, 'created_at' => '2026-11-25 10:00:00']);
        $row = ['report_date' => '2026-11-25', 'title' => 't', 'topics' => '[]', 'file' => 'a', 'size' => 1, 'sha256' => str_repeat('a', 64), 'version' => 1, 'created_at' => '2026-11-25 10:00:00', 'updated_at' => '2026-11-25 10:00:00'];
        DB::table('pano_reports')->insert($row + ['project_id' => 1]);
        DB::table('pano_reports')->insert($row + ['project_id' => 2]);
        $this->assertSame(2, DB::table('pano_reports')->count());
        $this->expectException(QueryException::class);
        DB::table('pano_reports')->insert($row + ['project_id' => 2]);
    }

    public function test_backfill_adopts_image_files_without_rows(): void
    {
        $dir = PanoConfig::root().'/uploads';
        file_put_contents($dir.'/'.str_repeat('a', 24).'.png', 'x');
        ProjectBackfill::run();
        $this->assertSame(1, (int) DB::table('pano_images')->where('file_name', str_repeat('a', 24).'.png')->value('project_id'));
    }
}
