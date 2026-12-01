<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * 4.26: Raporlar. Günlük PDF raporları (gün başına bir rapor; yeniden yüklenince eskisi sürüm olarak saklanır),
 * onaylı değişiklikler ve bunları gönderen programların rapor anahtarları. Anahtarların yalnızca SHA-256 özeti saklanır.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('pano_report_keys')) {
            Schema::create('pano_report_keys', function (Blueprint $t) {
                $t->id();
                $t->string('name', 80);
                $t->char('key_hash', 64)->unique();
                $t->string('hint', 8);                    // anahtarın son 4 karakteri (listede tanımak için)
                $t->unsignedBigInteger('created_by')->nullable();
                $t->dateTime('created_at');
                $t->dateTime('last_used_at')->nullable();
                $t->string('last_ip', 45)->nullable();
                $t->dateTime('revoked_at')->nullable();
            });
        }
        if (! Schema::hasTable('pano_reports')) {
            Schema::create('pano_reports', function (Blueprint $t) {
                $t->id();
                $t->date('report_date')->unique();
                $t->string('title', 200);
                $t->text('topics');                       // JSON: [{"name": "Harita", "items": ["…"]}]
                $t->string('file', 40);                   // reports/ içindeki dosya adı
                $t->unsignedInteger('size');
                $t->char('sha256', 64);
                $t->unsignedInteger('version')->default(1);
                $t->unsignedBigInteger('key_id')->nullable();
                $t->dateTime('created_at');
                $t->dateTime('updated_at');
            });
        }
        if (! Schema::hasTable('pano_report_versions')) {
            Schema::create('pano_report_versions', function (Blueprint $t) {
                $t->id();
                $t->unsignedBigInteger('report_id')->index();
                $t->unsignedInteger('version');
                $t->string('title', 200);
                $t->text('topics');
                $t->string('file', 40);
                $t->unsignedInteger('size');
                $t->char('sha256', 64);
                $t->unsignedBigInteger('key_id')->nullable();
                $t->dateTime('created_at');               // bu sürümün yüklendiği an
            });
        }
        if (! Schema::hasTable('pano_approvals')) {
            Schema::create('pano_approvals', function (Blueprint $t) {
                $t->id();
                $t->date('approval_date')->index();
                $t->string('topic', 60)->index();
                $t->string('summary', 500);
                $t->string('commit', 40)->nullable();
                $t->string('idem_key', 100)->unique();    // programın gönderdiği "key": aynısı gelirse yeni kayıt açılmaz
                $t->unsignedBigInteger('key_id')->nullable();
                $t->dateTime('created_at');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('pano_approvals');
        Schema::dropIfExists('pano_report_versions');
        Schema::dropIfExists('pano_reports');
        Schema::dropIfExists('pano_report_keys');
    }
};
