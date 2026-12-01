<?php

use App\Services\Projects\Perms;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Sistem rolü ile proje yetkisi ayrılır.
 * - pano_users.role: admin (sistem yöneticisi) ya da user.
 * - pano_project_members.role: owner ya da member; üyenin modül yetkileri perms'te.
 * Bugünkü düzenleyici ve görüntüleyici, bugün yapabildiğinin aynısını yapar (Perms::LEGACY_*).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pano_project_members', function (Blueprint $t) {
            if (! Schema::hasColumn('pano_project_members', 'perms')) {
                $t->text('perms')->nullable();
            }
            if (! Schema::hasColumn('pano_project_members', 'seen_at')) {
                $t->dateTime('seen_at')->nullable();
            }
        });
        foreach (['editor' => Perms::LEGACY_EDITOR, 'viewer' => Perms::LEGACY_VIEWER] as $old => $perms) {
            DB::table('pano_project_members')->where('role', $old)->update(['role' => 'member', 'perms' => json_encode($perms)]);
        }
        DB::table('pano_users')->where('role', '!=', 'admin')->update(['role' => 'user']);
    }

    public function down(): void
    {
        // Geri dönüş desteklenmez; yedekten geri yükle.
    }
};
