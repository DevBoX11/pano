<?php

use App\Support\PanoConfig;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * 4.31: Development Journal ve Unity bağlantısı kaldırıldı. Tabloları, Journal anahtarları ve journal/ klasörü silinir.
 * Geri dönüşü yok: sürüm notu kurmadan önce Tam yedek almayı söyler.
 */
return new class extends Migration
{
    private const TABLES = [
        'pano_journal_events', 'pano_journal_reports', 'pano_journal_prints',
        'pano_unity_pairings', 'pano_unity_devices', 'pano_unity_items', 'pano_unity_builds',
    ];

    public function up(): void
    {
        foreach (self::TABLES as $table) {
            Schema::dropIfExists($table);
        }
        if (Schema::hasColumn('pano_report_keys', 'kind')) {
            DB::table('pano_report_keys')->where('kind', '!=', 'report')->delete();
            Schema::table('pano_report_keys', fn ($t) => $t->dropColumn('kind'));
        }
        if (Schema::hasColumn('pano_report_keys', 'scopes')) {
            Schema::table('pano_report_keys', fn ($t) => $t->dropColumn('scopes'));
        }
        if (Schema::hasTable('pano_activity')) {
            DB::table('pano_activity')->where('module', 'unity')->delete();
        }
        $this->removeDirectory(PanoConfig::root().'/journal');
    }

    public function down(): void
    {
        // Silinen veri geri getirilemez
    }

    private function removeDirectory(string $dir): void
    {
        if (! is_dir($dir) || is_link($dir)) {
            return;
        }
        foreach (scandir($dir) ?: [] as $name) {
            if ($name === '.' || $name === '..') {
                continue;
            }
            $path = $dir.'/'.$name;
            is_dir($path) && ! is_link($path) ? $this->removeDirectory($path) : @unlink($path);
        }
        @rmdir($dir);
    }
};
