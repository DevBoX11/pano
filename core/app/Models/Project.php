<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Proje: bir oyunun verisi ve ekibi.
 *
 * @property int $id
 * @property string $name
 * @property int $quota_bytes
 */
class Project extends Model
{
    public const DEFAULT_QUOTA = 2147483648;

    protected $table = 'pano_projects';

    public $timestamps = false;

    protected $guarded = [];
}
