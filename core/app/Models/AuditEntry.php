<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Olay günlüğü satırı. */
class AuditEntry extends Model
{
    protected $table = 'pano_logs';

    public $timestamps = false;

    protected $guarded = [];
}
