<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Concerns\BelongsToProject;
use Illuminate\Database\Eloquent\Model;

/** Pano: kartlar ve bağlantılar tek bir JSON metninde (data) durur; rev her kayıtta artar (iyimser kilit). */
class Board extends Model
{
    use BelongsToProject;

    protected $table = 'pano_boards';

    public $timestamps = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return ['rev' => 'integer', 'card_count' => 'integer'];
    }

    /** Kayıtlı veriyi dizi olarak verir (henüz kaydedilmemişse null). */
    public function decoded(): ?array
    {
        return $this->data !== null ? json_decode((string) $this->data, true) : null;
    }
}
