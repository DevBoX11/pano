<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Anahtar-değer ayarları (GitHub bağlantısı, son denetim sonucu, şema sürümü). */
class Meta extends Model
{
    protected $table = 'pano_meta';

    protected $primaryKey = 'k';

    public $incrementing = false;

    protected $keyType = 'string';

    public $timestamps = false;

    protected $guarded = [];

    public static function read(string $key): ?string
    {
        $v = static::query()->where('k', $key)->value('v');

        return $v === null ? null : (string) $v;
    }

    /** Değeri yazar; null verilirse siler. */
    public static function write(string $key, ?string $value): void
    {
        if ($value === null) {
            static::query()->where('k', $key)->delete();

            return;
        }
        static::query()->updateOrInsert(['k' => $key], ['v' => $value]);
    }
}
