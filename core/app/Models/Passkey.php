<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Geçiş anahtarı (WebAuthn): açık anahtar PEM olarak, kimlik base64url olarak saklanır. */
class Passkey extends Model
{
    protected $table = 'pano_passkeys';

    public $timestamps = false;

    protected $guarded = [];

    protected $hidden = ['pubkey', 'cred_id'];
}
