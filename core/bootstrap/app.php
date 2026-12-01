<?php

use App\Exceptions\ApiException;
use App\Exceptions\ErrorRenderer;
use App\Http\Middleware\EnsureInstalled;
use App\Http\Middleware\Gzip;
use App\Http\Middleware\SecurityHeaders;
use App\Http\Middleware\StartPanoSession;
use App\Http\Middleware\VerifyRequestOrigin;
use App\Support\PanoConfig;
use App\Support\Workspace;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Foundation\Http\Middleware\ConvertEmptyStringsToNull;
use Illuminate\Foundation\Http\Middleware\TrimStrings;
use Illuminate\Http\Request;

$app = Application::configure(basePath: dirname(__DIR__))
    // Yollar 'web' grubuna sarılmadan yüklenir: her yol kendi katmanlarını açıkça seçer (bkz. routes/web.php)
    ->withRouting(
        using: fn () => require __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Gelen veri olduğu gibi kalmalı: şifrelerdeki boşluklar kırpılmaz, pano verisindeki boş metinler null olmaz.
        $middleware->remove([TrimStrings::class, ConvertEmptyStringsToNull::class]);

        // Paylaşımlı sunucu HTTPS'i vekil arkasında sonlandırabilir: yalnızca protokol başlığına güvenilir.
        // İstemci adresi her zaman doğrudan bağlantıdan (REMOTE_ADDR) alınır.
        $middleware->trustProxies(at: '*', headers: Request::HEADER_X_FORWARDED_PROTO);

        // Oturum katmanı. CSRF koruması belirteçle değil kökenle yapılır (VerifyRequestOrigin),
        // bu yüzden Laravel'in belirteç katmanı yoktur.
        $middleware->group('web', [EncryptCookies::class, AddQueuedCookiesToResponse::class, StartPanoSession::class]);
        // Panel kod dosyaları oturumu yalnızca okur: çerez yenilenmez, oturum yazılmaz
        $middleware->group('web.read', [EncryptCookies::class, StartPanoSession::class.':read']);

        // Arayüz seçimi çerezini tarayıcıdaki betik de yazar; şifrelenmez
        $middleware->encryptCookies(except: ['pano_ui']);

        $middleware->alias([
            'installed' => EnsureInstalled::class,
            'origin' => VerifyRequestOrigin::class,
            'headers' => SecurityHeaders::class,
            'gzip' => Gzip::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->dontReport([ApiException::class]);
        $exceptions->render(fn (Throwable $e, Request $request) => ErrorRenderer::render($e, $request));
    })
    ->create();

// Kod klasörü (core/) salt okunur kalır; yazılan her şey kökteki storage/ klasörüne gider.
$app->useStoragePath(PanoConfig::storage());
Workspace::prepare(PanoConfig::storage());

return $app;
