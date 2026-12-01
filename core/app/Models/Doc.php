<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\BelongsToProject;
use Illuminate\Database\Eloquent\Model;

/** Belge: 1 = oyun tasarım belgesi, 2 = görev tahtası. Veri JSON metni olarak durur. */
class Doc extends Model
{
    use BelongsToProject;

    protected $table = 'pano_docs';

    public $timestamps = false;

    protected $guarded = [];

    public const DESIGN = 1;

    public const TASKS = 2;

    protected function casts(): array
    {
        return ['rev' => 'integer'];
    }

    public function decoded(): ?array
    {
        return $this->data !== null ? json_decode((string) $this->data, true) : null;
    }
}
