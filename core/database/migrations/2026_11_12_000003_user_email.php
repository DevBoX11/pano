<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * 4.4: hesaplara e-posta adresi. Şifre sıfırlama bağlantısı ve güvenlik uyarıları bu adrese gider.
 * Sıfırlama anahtarının yalnızca özeti (SHA-256) saklanır.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pano_users', function (Blueprint $t) {
            if (! Schema::hasColumn('pano_users', 'email')) {
                $t->string('email', 254)->nullable();
            }
            if (! Schema::hasColumn('pano_users', 'alerts')) {
                $t->boolean('alerts')->default(true);
            }
            if (! Schema::hasColumn('pano_users', 'reset_hash')) {
                $t->char('reset_hash', 64)->charset('ascii')->nullable();
            }
            if (! Schema::hasColumn('pano_users', 'reset_expires')) {
                $t->dateTime('reset_expires')->nullable();
            }
        });
    }

    public function down(): void {}
};
