<?php

declare(strict_types=1);

namespace App\Http\Actions;

use Illuminate\Http\Request;

/** routes/actions.php tablosu. İstek başına bir kez okunur; köken ve oturum katmanları da buradan bakar. */
final class ActionTable
{
    /** @var array<string, Action>|null */
    private static ?array $actions = null;

    /** @return array<string, Action> */
    public static function all(): array
    {
        return self::$actions ??= require base_path('routes/actions.php');
    }

    public static function find(string $name): ?Action
    {
        return self::all()[$name] ?? null;
    }

    /** İstek, rapor anahtarıyla çağrılan bir işleme mi (report_add, approval_add)? */
    public static function isBearer(Request $request): bool
    {
        return self::find((string) $request->query('action', ''))?->bearer === true;
    }
}
