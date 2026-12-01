<?php

declare(strict_types=1);

namespace App\Http;

use App\Support\Base64Url;
use Illuminate\Http\Request;

/** İçerik güvenlik politikası (CSP) ve sayfa betiklerinin tek kullanımlık anahtarı. */
final class Csp
{
    /** Bu isteğe özel anahtar; sayfadaki her <script> ve <style> etiketi bunu taşır. */
    public static function nonce(Request $request): string
    {
        $nonce = $request->attributes->get('csp_nonce');
        if (! \is_string($nonce)) {
            $nonce = Base64Url::encode(random_bytes(18));
            $request->attributes->set('csp_nonce', $nonce);
        }

        return $nonce;
    }

    /** Panel sayfası, yerel yapay zekâya (LM Studio; http://localhost ya da ağdaki bilgisayar) bağlanabilmelidir. */
    public static function allowExternalConnections(Request $request): void
    {
        $request->attributes->set('csp_connect_any', true);
    }

    public static function policy(Request $request, string $kind): string
    {
        $nonce = $request->attributes->get('csp_nonce');

        return implode('; ', [
            "default-src 'self'",
            \is_string($nonce) ? "script-src 'nonce-{$nonce}'" : "script-src 'self'",
            "style-src 'self' 'unsafe-inline'",
            "font-src 'self'",
            "img-src 'self' data: blob: https:",
            $request->attributes->get('csp_connect_any') ? "connect-src 'self' http: https:" : "connect-src 'self'",
            "media-src 'self' blob:",
            "frame-src 'none'",
            "worker-src 'self' blob:",
            "object-src 'none'",
            "base-uri 'none'",
            "form-action 'self'",
            "frame-ancestors 'none'",
        ]);
    }
}
