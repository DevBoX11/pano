<?php

declare(strict_types=1);

namespace App\Models;

use App\Services\Projects\ProjectBackfill;
use Illuminate\Database\Eloquent\Model;

/**
 * Projeye üyelik: owner (sahip, her şeyi yapar) ya da member (üye; modül yetkileri perms'te, bkz. Perms).
 *
 * @property int $project_id
 * @property int $user_id
 * @property string $role
 * @property string|null $perms
 * @property string|null $seen_at
 */
class ProjectMember extends Model
{
    public const ROLES = ['owner', 'member'];

    protected $table = 'pano_project_members';

    public $timestamps = false;

    protected $guarded = [];

    /** Eski panel rolünün proje rolü karşılığı: yönetici → sahip, diğerleri üye. */
    public static function roleFor(string $userRole): string
    {
        return ProjectBackfill::projectRole($userRole);
    }

    /** Eski panel rolünün modül yetkileri (JSON); sahipte null. */
    public static function permsFor(string $userRole): ?string
    {
        return ProjectBackfill::projectPerms($userRole);
    }
}
