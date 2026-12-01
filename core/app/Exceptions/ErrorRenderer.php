<?php

declare(strict_types=1);

namespace App\Exceptions;

use App\Enums\Role;
use App\Http\Json;
use App\Services\Database\ConnectionProblem;
use App\Services\System\Upgrade;
use App\Support\Text;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

/**
 * Beklenmeyen hataların tarayıcıya nasıl gösterileceği.
 * Ayrıntı her zaman sunucu günlüğüne yazılır; giriş yapmamış birine iç yapı hakkında bilgi verilmez.
 */
final class ErrorRenderer
{
    public static function render(Throwable $e, Request $request): ?Response
    {
        if ($e instanceof ApiException) {
            return $e->render();
        }
        if (config('app.debug') && ! $request->is('api')) {
            return null; // geliştirme ortamında Laravel'in ayrıntılı hata sayfası
        }
        if ($request->is('asset')) {
            return response('', 404, ['Cache-Control' => 'no-store', 'Content-Type' => 'text/plain; charset=utf-8']);
        }
        // Tablo ya da sütun bulunamadıysa veritabanı değişmiş olabilir: göç denetimi bir sonraki istekte yeniden yapılsın
        if ($e instanceof QueryException && \in_array($e->getCode(), ['42S02', '42S22'], true)) {
            app(Upgrade::class)->forget();
        }
        if (! $request->is('api')) {
            $status = $e instanceof HttpExceptionInterface ? $e->getStatusCode() : 500;

            return response($status === 404 ? 'Sayfa bulunamadı.' : 'Sunucu hatası. Biraz sonra tekrar dene.', $status, ['Content-Type' => 'text/plain; charset=utf-8', 'Cache-Control' => 'no-store']);
        }
        if (ConnectionProblem::matches($e)) {
            return Json::response(['ok' => false, 'code' => 'db', 'error' => ConnectionProblem::hint($e)], 503);
        }
        if ($e instanceof HttpExceptionInterface) {
            return Json::response(['ok' => false, 'error' => $e->getStatusCode() === 404 ? 'Bilinmeyen işlem.' : 'Geçersiz istek.'], $e->getStatusCode());
        }
        // Hata ayrıntısı (dosya yolu, sorgu) yalnızca yöneticiye gösterilir
        try {
            $signedIn = $request->hasSession() && $request->session()->has('uid') && Auth::user()?->role() === Role::Admin;
        } catch (Throwable) {
            $signedIn = false;
        }

        return Json::response([
            'ok' => false, 'code' => 'server',
            'error' => $signedIn ? 'Sunucu hatası: '.Text::limit($e->getMessage(), 200) : 'Sunucu hatası. Biraz sonra tekrar dene.',
        ], 500);
    }
}
