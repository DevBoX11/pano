<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\BelongsToProject;
use Illuminate\Database\Eloquent\Model;

/** Salt okunur paylaşım bağlantısı. */
class Share extends Model
{
    use BelongsToProject;

    protected $table = 'pano_shares';

    public $timestamps = false;

    protected $guarded = [];
}
