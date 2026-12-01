<?php

declare(strict_types=1);

namespace App\Services\Projects;

use App\Services\Images\ImageStore;
use App\Support\Dates;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * v4.27 geçişi: tek projeli eski kurulumu 1 numaralı proje altına alır.
 * Tekrar çalıştırılabilir: yalnızca projesi olmayan satırlara, üyeliği olmayan kullanıcılara ve meta'da kalan ayarlara dokunur.
 */
final class ProjectBackfill
{
    public const FIRST_NAME = 'İlk proje';

    public const DEFAULT_QUOTA = 2147483648;

    /** Projeye ait tablolar. pano_logs ayrıdır: proje olmadan da satır olabilir (sistem olayları). */
    public const TABLES = [
        'pano_boards', 'pano_board_versions', 'pano_docs', 'pano_doc_versions', 'pano_images', 'pano_shares',
        'pano_fin_accounts', 'pano_fin_entries', 'pano_fin_lines', 'pano_fin_files',
        'pano_reports', 'pano_report_versions', 'pano_approvals', 'pano_report_keys',
    ];

    /** Projeye taşınan ayarlar */
    public const SETTINGS = ['ai_gemini_key', 'ai_gemini_model', 'ai_tavily_key', 'ai_limit', 'ai_no_search', 'ai_usage', 'fin_rate_type', 'fin_rate_day'];

    public static function run(): void
    {
        if (! DB::table('pano_projects')->where('id', 1)->exists()) {
            DB::table('pano_projects')->insert([
                'id' => 1, 'name' => self::FIRST_NAME, 'quota_bytes' => self::DEFAULT_QUOTA, 'created_at' => Dates::now(),
            ]);
        }
        foreach (self::TABLES as $table) {
            DB::table($table)->where(fn ($q) => $q->where('project_id', 0)->orWhereNull('project_id'))->update(['project_id' => 1]);
        }
        foreach ([1 => 'gdd', 2 => 'tasks'] as $docId => $kind) {
            DB::table('pano_docs')->where('id', $docId)->where('project_id', 1)->whereNull('kind')->update(['kind' => $kind]);
        }
        // Kaydı olmayan eski görsel dosyaları 1. projeye kaydedilir; yoksa görsel ucu onları vermez
        $images = app(ImageStore::class);
        $known = DB::table('pano_images')->pluck('file_name')->all();
        foreach (array_diff($images->files(), $known) as $file) {
            DB::table('pano_images')->insert([
                'project_id' => 1, 'file_name' => $file, 'mime' => $images->mime($file),
                'size_bytes' => (int) @filesize($images->directory().'/'.$file), 'created_at' => Dates::now(),
            ]);
        }
        $members = DB::table('pano_project_members')->where('project_id', 1)->pluck('user_id')->all();
        // v4.27 geçişi sırasında perms sütunu henüz yoktur: eski rol yazılır, sonraki geçiş (000011) onu üye yetkisine çevirir
        $hasPerms = Schema::hasColumn('pano_project_members', 'perms');
        foreach (DB::table('pano_users')->whereNotIn('id', $members ?: [0])->get(['id', 'role']) as $u) {
            $role = (string) $u->role;
            DB::table('pano_project_members')->insert(['project_id' => 1, 'user_id' => $u->id, 'created_at' => Dates::now()] + ($hasPerms
                ? ['role' => self::projectRole($role), 'perms' => self::projectPerms($role)]
                : ['role' => $role === 'admin' ? 'owner' : ($role === 'editor' ? 'editor' : 'viewer')]));
        }
        foreach (self::SETTINGS as $k) {
            $v = DB::table('pano_meta')->where('k', $k)->value('v');
            if ($v === null) {
                continue;
            }
            if (! DB::table('pano_project_settings')->where(['project_id' => 1, 'k' => $k])->exists()) {
                DB::table('pano_project_settings')->insert(['project_id' => 1, 'k' => $k, 'v' => $v]);
            }
            DB::table('pano_meta')->where('k', $k)->delete();
        }
    }

    /** Eski panel rolünün proje rolü karşılığı: yönetici → sahip, diğerleri üye. */
    public static function projectRole(string $userRole): string
    {
        return $userRole === 'admin' ? 'owner' : 'member';
    }

    /** Eski panel rolünün modül yetkileri (JSON); sahipte boş. Bugünkü erişim aynen korunur. */
    public static function projectPerms(string $userRole): ?string
    {
        return match ($userRole) {
            'admin' => null,
            'editor' => json_encode(Perms::LEGACY_EDITOR),
            default => json_encode(Perms::LEGACY_VIEWER),
        };
    }
}
