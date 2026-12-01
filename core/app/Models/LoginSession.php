<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Açık oturum kaydı. id, oturum anahtarının SHA-256 özetidir; anahtarın kendisi yalnızca sunucudaki oturumda durur. */
class LoginSession extends Model
{
    protected $table = 'pano_sessions';

    public $timestamps = false;

    protected $guarded = [];

    public $incrementing = false;

    protected $keyType = 'string';
}
