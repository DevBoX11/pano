<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\BelongsToProject;
use Illuminate\Database\Eloquent\Model;

/** Bir raporun yerini yenisine bırakmış eski PDF'i. */
class ReportVersion extends Model
{
    use BelongsToProject;

    protected $table = 'pano_report_versions';

    public $timestamps = false;

    protected $guarded = [];
}
