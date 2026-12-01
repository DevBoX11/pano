<?php

use App\Services\Projects\ProjectBackfill;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * 4.27: Projeler. Projeye ait her tabloya project_id eklenir ve bugünkü veri 1 numaralı projeye bağlanır.
 * Her adım denetimlidir: yarıda kalan geçiş yeniden çalıştırılabilir.
 */
return new class extends Migration
{
    /** Proje olmadan da satır bulunabilen tablolar: sistem olayları */
    private const NULLABLE = ['pano_logs'];

    /** Proje başına tekil olacak kısıtlar: tablo => [eski tekil sütun, yeni sütunlar] */
    private const UNIQUES = [
        'pano_reports' => ['report_date', ['project_id', 'report_date']],
        'pano_approvals' => ['idem_key', ['project_id', 'idem_key']],
        'pano_fin_accounts' => ['code', ['project_id', 'code']],
        'pano_docs' => ['', ['project_id', 'kind']],
    ];

    public function up(): void
    {
        if (! Schema::hasTable('pano_projects')) {
            Schema::create('pano_projects', function (Blueprint $t) {
                $t->id();
                $t->string('name', 80);
                $t->unsignedBigInteger('quota_bytes')->default(ProjectBackfill::DEFAULT_QUOTA);
                $t->unsignedBigInteger('created_by')->nullable();
                $t->dateTime('created_at');
                $t->dateTime('disabled_at')->nullable();
            });
        }
        if (! Schema::hasTable('pano_project_members')) {
            Schema::create('pano_project_members', function (Blueprint $t) {
                $t->id();
                $t->unsignedBigInteger('project_id');
                $t->unsignedBigInteger('user_id')->index();
                $t->string('role', 10);
                $t->dateTime('created_at');
                $t->unique(['project_id', 'user_id']);
            });
        }
        if (! Schema::hasTable('pano_project_settings')) {
            Schema::create('pano_project_settings', function (Blueprint $t) {
                $t->unsignedBigInteger('project_id');
                $t->string('k', 64);
                $t->mediumText('v');
                $t->primary(['project_id', 'k']);
            });
        }

        $tables = [...ProjectBackfill::TABLES, 'pano_logs'];
        foreach ($tables as $table) {
            if (! Schema::hasColumn($table, 'project_id')) {
                Schema::table($table, function (Blueprint $t) {
                    $t->unsignedBigInteger('project_id')->nullable()->default(0)->index();
                });
            }
        }

        // Belgelerin projedeki görevi: arayüz 1 = GDD, 2 = Görev tahtası diye ister; sunucu bunu projenin belgesine çevirir
        if (! Schema::hasColumn('pano_docs', 'kind')) {
            Schema::table('pano_docs', function (Blueprint $t) {
                $t->string('kind', 10)->nullable();
            });
        }

        ProjectBackfill::run();

        foreach ($tables as $table) {
            if ($table === 'pano_logs') {
                DB::table($table)->where('project_id', 0)->update(['project_id' => null]);
            }
            Schema::table($table, function (Blueprint $t) use ($table) {
                // Varsayılan kaldırılır: proje belirtilmeyen satır yazılamaz (fail-closed)
                \in_array($table, self::NULLABLE, true)
                    ? $t->unsignedBigInteger('project_id')->nullable()->default(null)->change()
                    : $t->unsignedBigInteger('project_id')->nullable(false)->default(null)->change();
            });
        }

        foreach (self::UNIQUES as $table => [$old, $columns]) {
            $indexes = array_column(Schema::getIndexes($table), 'name');
            $oldName = $table.'_'.$old.'_unique';
            $newName = $table.'_'.implode('_', $columns).'_unique';
            Schema::table($table, function (Blueprint $t) use ($table, $indexes, $oldName, $newName, $columns) {
                if (in_array($oldName, $indexes, true) && $oldName !== $table.'__unique') {
                    $t->dropUnique($oldName);
                }
                if (! in_array($newName, $indexes, true)) {
                    $t->unique($columns);
                }
            });
        }
    }

    public function down(): void
    {
        // Geri dönüş desteklenmez: proje ayrımı kaldırılırsa veriler karışır. Yedekten geri yükle.
    }
};
