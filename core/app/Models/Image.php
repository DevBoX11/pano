<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\BelongsToProject;
use Illuminate\Database\Eloquent\Model;

/** Yüklenen görselin kaydı (dosya uploads/ klasöründedir). */
class Image extends Model
{
    use BelongsToProject;

    protected $table = 'pano_images';

    public $timestamps = false;

    protected $guarded = [];
}
