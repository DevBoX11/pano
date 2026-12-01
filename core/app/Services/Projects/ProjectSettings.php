<?php

declare(strict_types=1);

namespace App\Services\Projects;

use Illuminate\Support\Facades\DB;

/**
 * Etkin projenin ayarları (pano_project_settings): yapay zekâ anahtarları ve kullanımı, döviz kuru tercihi.
 * Meta ile aynı imza; sırlar çağıran tarafta Sealer ile şifrelenir.
 */
final class ProjectSettings
{
    public static function read(string $key): ?string
    {
        $v = DB::table('pano_project_settings')->where(['project_id' => self::project(), 'k' => $key])->value('v');

        return $v === null ? null : (string) $v;
    }

    public static function write(string $key, ?string $value): void
    {
        $where = ['project_id' => self::project(), 'k' => $key];
        if ($value === null) {
            DB::table('pano_project_settings')->where($where)->delete();

            return;
        }
        DB::table('pano_project_settings')->updateOrInsert($where, ['v' => $value]);
    }

    private static function project(): int
    {
        return app(ProjectContext::class)->id();
    }
}
