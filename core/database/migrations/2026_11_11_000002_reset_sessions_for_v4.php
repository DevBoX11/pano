<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * 4.0: oturum çerezi ve saklama biçimi değişti. Eski oturum kayıtları artık hiçbir tarayıcıyla eşleşmez;
 * "Açık oturumlar" listesinde ölü satır kalmasın diye temizlenir (herkes bir kez yeniden giriş yapar).
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('pano_sessions')->delete();
    }

    public function down(): void {}
};
