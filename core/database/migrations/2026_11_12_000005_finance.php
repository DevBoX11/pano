<?php

use App\Services\Finance\ChartOfAccounts;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * 4.11: Finans. Hesap planı, kayıtlar (fiş), yevmiye satırları (çift kayıt) ve kayıtlara eklenen belgeler.
 * Tutarlar kuruş hassasiyetinde ondalık olarak saklanır; yevmiye satırları her zaman TL'dir.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('pano_fin_accounts')) {
            Schema::create('pano_fin_accounts', function (Blueprint $t) {
                $t->id();
                $t->string('code', 20)->unique();
                $t->string('name', 80);
                $t->string('type', 10);
                $t->string('icon', 24)->nullable();
                $t->string('note', 200)->nullable();
                $t->boolean('active')->default(true);
                $t->boolean('system')->default(false);
            });
        }
        if (! Schema::hasTable('pano_fin_entries')) {
            Schema::create('pano_fin_entries', function (Blueprint $t) {
                $t->id();
                $t->date('date')->index();
                $t->string('kind', 10);                  // expense | income | transfer
                $t->string('account_code', 20)->index(); // gider/gelir hesabı ya da aktarımda giden hesap
                $t->string('pay_code', 20)->index();     // ödeme/tahsilat hesabı ya da aktarımda kaynak
                $t->decimal('amount', 16, 2);            // kayıt para biriminde, KDV dahil
                $t->string('currency', 3)->default('TRY');
                $t->decimal('rate', 16, 6)->default(1);  // 1 birim döviz kaç TL
                $t->decimal('amount_try', 16, 2);
                $t->decimal('vat_rate', 5, 2)->default(0);
                $t->string('description', 300);
                $t->string('party', 120)->nullable();    // karşı taraf: OpenAI, Hostinger…
                $t->string('project', 80)->nullable();
                $t->text('tags')->nullable();            // JSON dizi
                $t->string('status', 12)->default('paid'); // pending | paid | cancelled
                $t->unsignedBigInteger('stamped_by')->nullable(); // onay damgası: doluysa kayıt kilitli
                $t->dateTime('stamped_at')->nullable();
                $t->unsignedBigInteger('created_by')->nullable();
                $t->unsignedBigInteger('updated_by')->nullable();
                $t->dateTime('created_at')->nullable();
                $t->dateTime('updated_at')->nullable();
            });
        }
        if (! Schema::hasTable('pano_fin_lines')) {
            Schema::create('pano_fin_lines', function (Blueprint $t) {
                $t->id();
                $t->unsignedBigInteger('entry_id')->index();
                $t->string('account_code', 20)->index();
                $t->decimal('debit', 16, 2)->default(0);
                $t->decimal('credit', 16, 2)->default(0);
            });
        }
        if (! Schema::hasTable('pano_fin_files')) {
            Schema::create('pano_fin_files', function (Blueprint $t) {
                $t->id();
                $t->unsignedBigInteger('entry_id')->index();
                $t->string('name', 40);       // diskteki rastgele ad
                $t->string('original', 160);  // kullanıcının yüklediği ad
                $t->string('mime', 60);
                $t->unsignedInteger('size');
                $t->unsignedBigInteger('created_by')->nullable();
                $t->dateTime('created_at')->nullable();
            });
        }
        if (DB::table('pano_fin_accounts')->count() === 0) {
            DB::table('pano_fin_accounts')->insert(array_map(fn (array $a) => [
                'code' => $a[0], 'name' => $a[1], 'type' => $a[2], 'icon' => $a[3], 'note' => $a[4] ?? null, 'active' => true, 'system' => true,
            ], ChartOfAccounts::DEFAULTS));
        }
    }

    public function down(): void {}
};
