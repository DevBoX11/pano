<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\BelongsToProject;
use Illuminate\Database\Eloquent\Model;

/** Rapor aracının anahtarı (yalnızca özeti). */
class ReportKey extends Model
{
    use BelongsToProject;

    protected $table = 'pano_report_keys';

    public $timestamps = false;

    protected $guarded = [];
}
