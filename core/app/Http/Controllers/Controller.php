<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Exceptions\ApiException;
use App\Http\Json;
use Illuminate\Http\JsonResponse;

abstract class Controller
{
    /** @param array<string, mixed> $data */
    protected function ok(array $data = []): JsonResponse
    {
        return Json::ok($data);
    }

    /** @param array<string, mixed> $extra */
    protected function fail(int $status, ?string $error = null, array $extra = []): never
    {
        throw ApiException::make($status, $error, $extra);
    }
}
