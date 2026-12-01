<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Http\Input;
use App\Services\Assets\AssetVault;
use App\Services\Shares\Shares;
use App\Support\PanoConfig;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Panelin CSS ve JavaScript dosyalarını yalnızca yetkili isteklere verir (asset.php?f=…).
 *
 * Bir dosya ancak şu koşulların hepsi tutarsa gönderilir:
 *   1. Adres bu oturum için imzalanmış (HMAC-SHA256: oturum + dosya + sürüm)
 *   2. Oturum geçerli (giriş yapılmış) ya da sayfa geçerli bir paylaşım bağlantısıyla açılmış
 *   3. İstek panelin kendi sayfasından, stil ya da betik olarak geliyor (adres çubuğundan açılamaz)
 * Aksi halde ne olduğunu belli etmeyen boş bir 404 döner.
 */
final class AssetController extends Controller
{
    public function __invoke(Request $request, AssetVault $assets, Shares $shares): Response
    {
        $in = Input::query($request);
        $name = $in->str('f');
        $kind = PanoConfig::installed() ? $assets->kind($name) : null;
        if ($kind === null) {
            return $this->nothing();
        }

        // Fetch Metadata: yalnızca panel sayfasının kendisi, yalnızca betik ya da stil olarak isteyebilir
        $site = (string) $request->headers->get('Sec-Fetch-Site', '');
        $destination = (string) $request->headers->get('Sec-Fetch-Dest', '');
        if (($site !== '' && $site !== 'same-origin') || ($destination !== '' && $destination !== ($kind === 'js' ? 'script' : 'style'))) {
            return $this->nothing();
        }
        if (! hash_equals($assets->token($name, $request->session()->getId()), $in->str('t'))) {
            return $this->nothing();
        }
        if (! $this->permitted($request, $shares)) {
            return $this->nothing();
        }
        $body = $assets->read($name);
        if ($body === null) {
            return $this->nothing();
        }

        $etag = $assets->etag($name);
        $headers = [
            'Content-Type' => ($kind === 'js' ? 'text/javascript' : 'text/css').'; charset=utf-8',
            'X-Content-Type-Options' => 'nosniff',
            'Cross-Origin-Resource-Policy' => 'same-origin',
            'X-Robots-Tag' => 'noindex, nofollow, noarchive',
            'Referrer-Policy' => 'no-referrer',
            // Adres bu oturuma ve bu sürüme özel: tarayıcı oturum boyunca saklayabilir, yenilemede hiç sormaz.
            // Çıkışta tarayıcıya önbelleği temizlemesi söylenir (Clear-Site-Data). Ortak önbellekler (private) saklayamaz.
            'Cache-Control' => 'private, max-age='.config('pano.session.max').', immutable',
            'ETag' => $etag,
            'Vary' => 'Cookie',
        ];
        if ($request->isSecure()) {
            $headers['Strict-Transport-Security'] = 'max-age=31536000';
        }
        if ($this->notModified($request, $etag)) {
            return response('', 304, $headers);
        }

        return response($body, 200, $headers);
    }

    /**
     * Panel sayfası yetkiyi az önce denetledi ve bu oturuma 5 dakikalık izin yazdı: veritabanına tekrar gidilmez.
     * (Paylaşımlı sunucuda her istek bir PHP işlemi ve bağlantı demek; bu yük açılışı yavaşlatır ve sınırı aşar.)
     */
    private function permitted(Request $request, Shares $shares): bool
    {
        $session = $request->session();
        if ((int) $session->get('assets_until', 0) >= time()) {
            return true;
        }
        try {
            return Auth::check() || (\is_string($session->get('share')) && $shares->find($session->get('share')) !== null);
        } catch (Throwable) {
            return false;
        }
    }

    /** Sunucu sıkıştırması etikete "-gzip" gibi ek koyabilir; karşılaştırırken onlar ayıklanır. */
    private function notModified(Request $request, string $etag): bool
    {
        foreach (explode(',', (string) $request->headers->get('If-None-Match', '')) as $tag) {
            $tag = (string) preg_replace('/^W\//', '', trim($tag));
            if (preg_replace('/-(gzip|br|deflate|zstd)"$/', '"', $tag) === $etag) {
                return true;
            }
        }

        return false;
    }

    private function nothing(): Response
    {
        return response('', 404, ['Cache-Control' => 'no-store', 'Content-Type' => 'text/plain; charset=utf-8']);
    }
}
