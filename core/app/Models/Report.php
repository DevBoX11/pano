<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\BelongsToProject;
use Illuminate\Database\Eloquent\Model;

/** Günlük rapor (gün başına bir tane; güncel PDF). */
class Report extends Model
{
    use BelongsToProject;

    protected $table = 'pano_reports';

    public $timestamps = false;

    protected $guarded = [];
}
