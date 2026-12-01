<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\BelongsToProject;
use Illuminate\Database\Eloquent\Model;

/** Onaylı değişiklik kaydı. */
class Approval extends Model
{
    use BelongsToProject;

    protected $table = 'pano_approvals';

    public $timestamps = false;

    protected $guarded = [];
}
