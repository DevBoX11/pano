<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Exceptions\ApiException;
use App\Http\Actions\ActionTable;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Siteler arası istek sahteciliği (CSRF) koruması. Belirteç yerine isteğin kökeni denetlenir:
 *  - veri değiştiren (POST) isteklerde, başka sitelerin ekleyemeyeceği özel başlık zorunludur,
 *  - tarayıcının bildirdiği köken (Sec-Fetch-Site, Origin) panelin kendi adresi olmalıdır.
 * Oturum çerezi ayrıca SameSite=Strict'tir; bu katman ikinci savunmadır.
 *
 * İstisna: rapor anahtarıyla çağrılan iki uç (report_add, approval_add). Onlar çerez değil "Authorization: Bearer"
 * başlığı kullanır; tarayıcı bu başlığı başka siteden ön onay (CORS) almadan gönderemez, panel de onay vermez.
 */
final class VerifyRequestOrigin
{
    public function handle(Request $request, Closure $next): Response
    {
        if (ActionTable::isBearer($request)) {
            return $next($request);
        }
        $post = $request->isMethod('POST');
        if ($post && $request->headers->get('X-Pano') !== '1') {
            throw $this->invalid();
        }
        $site = (string) $request->headers->get('Sec-Fetch-Site', '');
        if ($site !== '' && $site !== 'same-origin' && $site !== 'none') {
            throw $this->invalid();
        }
        if ($post && $request->headers->has('Origin')) {
            $origin = parse_url((string) $request->headers->get('Origin')) ?: [];
            $host = strtolower(($origin['host'] ?? '').(isset($origin['port']) ? ':'.$origin['port'] : ''));
            if ($host !== strtolower((string) $request->headers->get('Host', ''))) {
                throw $this->invalid();
            }
        }

        return $next($request);
    }

    private function invalid(): ApiException
    {
        return ApiException::make(403, 'Geçersiz istek.');
    }
}
