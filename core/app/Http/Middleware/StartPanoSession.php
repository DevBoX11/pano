<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Http\Actions\ActionTable;
use Closure;
use Illuminate\Contracts\Session\Session;
use Illuminate\Http\Request;
use Illuminate\Session\SessionManager;
use Illuminate\Support\Arr;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;

/**
 * Oturumu başlatır. Laravel'in kendi oturum katmanından iki farkı vardır:
 *
 *  1. Oturum yalnızca değiştiyse kaydedilir. Panel aynı anda birkaç istek atar; hepsi oturumu sonda yeniden yazsaydı
 *     yavaş biten bir istek, arada yapılan değişikliği (ör. yeni başlatılan 2FA kurulumu) eski haliyle ezerdi.
 *     Giriş yapmamış ziyaretçiler için de sunucuda boş oturum dosyası birikmez.
 *  2. 'read' kipinde (kod dosyaları) oturum yalnızca okunur: çerez gönderilmez, hiçbir şey yazılmaz.
 *
 * Rapor anahtarıyla gelen isteklerde (report_add, approval_add) oturum hiç açılmaz, çerez verilmez.
 *
 * Çerez HTTPS'te "__Host-" önekiyle verilir: yalnızca bu alan adına, yalnızca şifreli bağlantıda gönderilir.
 */
final class StartPanoSession
{
    public function __construct(private readonly SessionManager $manager) {}

    public function handle(Request $request, Closure $next, string $mode = 'write'): Response
    {
        if (ActionTable::isBearer($request)) {
            return $next($request);
        }
        $secure = $request->isSecure();
        $name = ($secure ? '__Host-' : '').config('session.cookie');

        $session = $this->manager->driver();
        $session->setName($name);
        $session->setId($request->cookies->get($name));
        $session->start();
        $request->setLaravelSession($session);
        $before = $this->fingerprint($session);

        /** @var Response $response */
        $response = $next($request);

        if ($mode !== 'read') {
            if ($this->fingerprint($session) !== $before) {
                $session->save();
            }
            $response->headers->setCookie(new Cookie(
                $name, $session->getId(), time() + (int) config('session.lifetime') * 60,
                '/', null, $secure, true, false, Cookie::SAMESITE_STRICT,
            ));
            $this->collectGarbage($session);
        }

        return $response;
    }

    /** Oturumun kimliği ve içeriği; Laravel'in kendi iç alanları (flash, önceki adres, belirteç) sayılmaz. */
    private function fingerprint(Session $session): string
    {
        return hash('xxh128', $session->getId().'|'.serialize(Arr::except($session->all(), ['_flash', '_previous', '_token'])));
    }

    /** Süresi dolmuş oturum dosyalarını ara sıra temizler. */
    private function collectGarbage(Session $session): void
    {
        [$chance, $outOf] = config('session.lottery');
        if (random_int(1, (int) $outOf) <= (int) $chance) {
            $session->getHandler()->gc((int) config('session.lifetime') * 60);
        }
    }
}
