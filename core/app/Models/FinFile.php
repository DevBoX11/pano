<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\BelongsToProject;
use Illuminate\Database\Eloquent\Model;

/** Finans: pano_fin_files */
class FinFile extends Model
{
    use BelongsToProject;

    protected $table = 'pano_fin_files';

    public $timestamps = false;

    protected $guarded = [];
}
