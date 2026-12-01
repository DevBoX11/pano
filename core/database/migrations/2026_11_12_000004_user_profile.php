<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** 4.5: kullanıcı bilgileri (ad soyad, görev, telefon). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pano_users', function (Blueprint $t) {
            foreach (['full_name' => 80, 'title' => 80, 'phone' => 32] as $col => $len) {
                if (! Schema::hasColumn('pano_users', $col)) {
                    $t->string($col, $len)->nullable();
                }
            }
        });
    }

    public function down(): void {}
};
