<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Exceptions\ApiException;
use App\Services\System\Upgrade;
use App\Support\PanoConfig;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Panel kurulmamışsa isteği durdurur; kuruluysa yeni sürümün ilk açılış işlerini (veritabanı göçleri) yaptırır. */
final class EnsureInstalled
{
    public function __construct(private readonly Upgrade $upgrade) {}

    public function handle(Request $request, Closure $next): Response
    {
        if (! PanoConfig::installed()) {
            throw ApiException::make(503, 'Panel henüz kurulmamış. Kurulum sihirbazını açıp veritabanı bilgilerini gir.', ['code' => 'config']);
        }
        $this->upgrade->ensure();

        return $next($request);
    }
}
