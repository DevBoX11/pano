<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\BelongsToProject;
use Illuminate\Database\Eloquent\Model;

/** Bir panonun geçmiş anlık görüntüsü. */
class BoardVersion extends Model
{
    use BelongsToProject;

    protected $table = 'pano_board_versions';

    public $timestamps = false;

    protected $guarded = [];
}
