<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Http\Csp;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Güvenlik başlıkları. Tür: 'api' (JSON uçları), 'page' (panel ve giriş sayfası), 'install' (kurulum sihirbazı).
 * Sayfa betikleri yalnızca o isteğe özel tek kullanımlık anahtarla (nonce) çalışır.
 */
final class SecurityHeaders
{
    private const PERMISSIONS = 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=(), publickey-credentials-get=(self), publickey-credentials-create=(self)';

    public function handle(Request $request, Closure $next, string $kind = 'page'): Response
    {
        /** @var Response $response */
        $response = $next($request);
        @header_remove('X-Powered-By');

        $headers = [
            'X-Content-Type-Options' => 'nosniff',
            'X-Frame-Options' => 'DENY',
            'Referrer-Policy' => 'no-referrer',
            'X-Robots-Tag' => 'noindex, nofollow, noarchive',
            'Cross-Origin-Opener-Policy' => 'same-origin',
            'Cross-Origin-Resource-Policy' => 'same-origin',
            'Permissions-Policy' => self::PERMISSIONS,
            'X-Permitted-Cross-Domain-Policies' => 'none',
            'Origin-Agent-Cluster' => '?1',
        ];
        if ($request->isSecure()) {
            $headers['Strict-Transport-Security'] = 'max-age=31536000';
        }
        if ($kind === 'api') {
            $headers['Content-Security-Policy'] = "default-src 'none'; frame-ancestors 'none'; sandbox";
        } else {
            $headers['Cache-Control'] = 'no-store, private';
            $headers['Content-Security-Policy'] = Csp::policy($request, $kind);
        }
        $response->headers->add($headers);

        return $response;
    }
}
