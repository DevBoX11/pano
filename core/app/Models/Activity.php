<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\BelongsToProject;
use Illuminate\Database\Eloquent\Model;

/**
 * Projedeki bir olay (bildirim). Aynı kişinin aynı hedefteki aynı işi 10 dakika içinde birleşir (count).
 *
 * @property int $id
 * @property int|null $actor_id
 * @property string $actor_name
 * @property string $module
 * @property string $verb
 * @property string $target_type
 * @property string|null $target_id
 * @property string $target_name
 * @property int $count
 * @property string $created_at
 * @property string $updated_at
 */
class Activity extends Model
{
    use BelongsToProject;

    protected $table = 'pano_activity';

    public $timestamps = false;

    protected $guarded = [];
}
