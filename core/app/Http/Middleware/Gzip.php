<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Sunucu zaten sıkıştırmıyorsa yanıtı PHP sıkıştırır (panel kodu yaklaşık 4 kat küçülür). */
final class Gzip
{
    public function handle(Request $request, Closure $next): Response
    {
        /** @var Response $response */
        $response = $next($request);
        $body = $response->getContent();
        if ($response->getStatusCode() !== 200 || ! \is_string($body) || $body === '' || $response->headers->has('Content-Encoding')
            || stripos((string) $request->headers->get('Accept-Encoding', ''), 'gzip') === false
            || filter_var(ini_get('zlib.output_compression'), FILTER_VALIDATE_BOOLEAN)) {
            return $response;
        }
        $response->setContent((string) gzencode($body, 6));
        $response->headers->set('Content-Encoding', 'gzip');
        $response->headers->set('Vary', trim($response->headers->get('Vary', '').', Accept-Encoding', ', '));
        $response->headers->set('Content-Length', (string) \strlen($response->getContent()));

        return $response;
    }
}
