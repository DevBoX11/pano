<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Proje bildirimleri: kim neyi değiştirdi (zildeki akış). Güvenlik kaydı (pano_logs) ayrıdır. */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('pano_activity')) {
            Schema::create('pano_activity', function (Blueprint $t) {
                $t->id();
                $t->unsignedBigInteger('project_id');
                $t->unsignedBigInteger('actor_id')->nullable();
                $t->string('actor_name', 80);
                $t->string('module', 12);
                $t->string('verb', 24);
                $t->string('target_type', 16);
                $t->string('target_id', 64)->nullable();
                $t->string('target_name', 160);
                $t->unsignedInteger('count')->default(1);
                $t->dateTime('created_at');
                $t->dateTime('updated_at');
                $t->index(['project_id', 'updated_at']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('pano_activity');
    }
};
