<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * 4.31: Panelin adı ayar oldu (`app_name`). Önceden kurulmuş panel bugüne kadarki adıyla devam eder;
 * yeni kurulumda adı kurulum ekranı yazar.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('pano_users') || ! DB::table('pano_users')->exists()) {
            return;
        }
        if (! DB::table('pano_meta')->where('k', 'app_name')->exists()) {
            DB::table('pano_meta')->insert(['k' => 'app_name', 'v' => 'Moganbox Console']);
        }
    }

    public function down(): void
    {
        // Ad ayarı kalır
    }
};
