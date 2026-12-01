<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\BelongsToProject;
use Illuminate\Database\Eloquent\Model;

/**
 * Bir kişinin bir asistana (Claude, ChatGPT…) bir projede verdiği izin.
 *
 * @property int $id
 * @property int $project_id
 * @property int $user_id
 * @property string $client_id
 * @property string $client_name
 * @property string $perms
 * @property bool $owner_actions
 * @property string $created_at
 * @property string|null $last_used_at
 * @property string|null $revoked_at
 */
class AiGrant extends Model
{
    use BelongsToProject;

    protected $table = 'pano_ai_grants';

    public $timestamps = false;

    protected $guarded = [];

    protected $casts = ['owner_actions' => 'boolean'];
}
