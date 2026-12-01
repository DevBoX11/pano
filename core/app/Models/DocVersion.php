<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\BelongsToProject;
use Illuminate\Database\Eloquent\Model;

/** Bir belgenin geçmiş anlık görüntüsü. */
class DocVersion extends Model
{
    use BelongsToProject;

    protected $table = 'pano_doc_versions';

    public $timestamps = false;

    protected $guarded = [];
}
