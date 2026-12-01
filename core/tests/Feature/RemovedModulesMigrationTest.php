<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Support\PanoConfig;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/** v4.31: Development Journal ve Unity kaldırıldı; geçiş eski kurulumdaki izlerini siler. */
final class RemovedModulesMigrationTest extends TestCase
{
    public function test_fresh_install_has_no_journal_or_unity_tables(): void
    {
        foreach (['pano_journal_events', 'pano_journal_reports', 'pano_journal_prints', 'pano_unity_pairings', 'pano_unity_devices', 'pano_unity_items', 'pano_unity_builds'] as $table) {
            $this->assertFalse(Schema::hasTable($table), $table);
        }
        $this->assertFalse(Schema::hasColumn('pano_report_keys', 'kind'));
    }

    public function test_migration_removes_old_tables_keys_and_files(): void
    {
        Schema::create('pano_unity_items', fn (Blueprint $t) => $t->id());
        Schema::create('pano_journal_events', fn (Blueprint $t) => $t->id());
        Schema::table('pano_report_keys', function (Blueprint $t) {
            $t->string('kind', 8)->default('report');
            $t->string('scopes', 120)->nullable();
        });
        $row = ['project_id' => 1, 'name' => 'k', 'hint' => 'abcd', 'created_by' => 1, 'created_at' => '2026-11-30 10:00:00'];
        DB::table('pano_report_keys')->insert($row + ['key_hash' => str_repeat('a', 64), 'kind' => 'report']);
        DB::table('pano_report_keys')->insert($row + ['key_hash' => str_repeat('b', 64), 'kind' => 'journal']);
        DB::table('pano_activity')->insert([
            'project_id' => 1, 'actor_name' => 'x', 'module' => 'unity', 'verb' => 'item_added', 'target_type' => 'item', 'target_name' => 'x',
            'created_at' => '2026-11-30 10:00:00', 'updated_at' => '2026-11-30 10:00:00',
        ]);
        $dir = PanoConfig::root().'/journal/1';
        @mkdir($dir, 0755, true);
        file_put_contents($dir.'/r-r0.pdf', '%PDF-');

        $migration = require database_path('migrations/2026_12_01_000014_remove_journal_unity.php');
        $migration->up();

        $this->assertFalse(Schema::hasTable('pano_unity_items'));
        $this->assertFalse(Schema::hasTable('pano_journal_events'));
        $this->assertFalse(Schema::hasColumn('pano_report_keys', 'kind'));
        $this->assertFalse(Schema::hasColumn('pano_report_keys', 'scopes'));
        $this->assertSame([str_repeat('a', 64)], DB::table('pano_report_keys')->pluck('key_hash')->all());
        $this->assertSame(0, DB::table('pano_activity')->where('module', 'unity')->count());
        $this->assertDirectoryDoesNotExist(PanoConfig::root().'/journal');

        // İkinci çalıştırma sorunsuz
        $migration->up();
    }
}
