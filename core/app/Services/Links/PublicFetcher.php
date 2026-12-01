<?php

declare(strict_types=1);

namespace App\Services\Links;

use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Dış adreslerden güvenli şekilde sayfa okur (bağlantı önizlemesi için).
 *
 * Sunucunun iç ağına istek atılmasını (SSRF) engellemek için:
 *  - yalnızca http ve https kabul edilir,
 *  - alan adının çözüldüğü bütün adresler herkese açık olmalıdır (özel ve ayrılmış aralıklar reddedilir),
 *  - bağlantı, denetlenen adrese sabitlenir (denetim ile bağlantı arasında DNS değiştirilemez),
 *  - yönlendirmeler tek tek izlenir ve her adım aynı denetimden geçer.
 */
final class PublicFetcher
{
    private const MAX_REDIRECTS = 4;

    private const USER_AGENT = 'Mozilla/5.0 (compatible; StudioPanel/4.0)';

    /** @return array{host: string, ip: string, port: int}|null Adres herkese açık bir sunucuyu gösteriyorsa hedef bilgisi */
    public function target(string $url): ?array
    {
        $parts = parse_url($url);
        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = (string) ($parts['host'] ?? '');
        if (! \in_array($scheme, ['http', 'https'], true) || $host === '') {
            return null;
        }
        $ips = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : $this->resolve($host);
        if ($ips === []) {
            return null;
        }
        foreach ($ips as $ip) {
            // Yalnızca internete açık adresler: özel, ayrılmış, paylaşımlı (100.64/10), belgeleme ve yerel aralıklar reddedilir
            if (! filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE | FILTER_FLAG_GLOBAL_RANGE)) {
                return null;
            }
        }
        $port = (int) ($parts['port'] ?? ($scheme === 'https' ? 443 : 80));
        // Sunucu başka sitelerin farklı kapılarını yoklamak için kullanılamasın
        if (! \in_array($port, [80, 443], true)) {
            return null;
        }

        return ['host' => $host, 'ip' => $ips[0], 'port' => $port];
    }

    /**
     * Sayfayı indirir. Gövde $maxBytes sınırını aşarsa indirme kesilir ve o ana kadar gelen kısım döner
     * (başlık ve kapak bilgisi sayfanın başındadır).
     *
     * @return array{0: string, 1: string}|null [son adres, gövde]
     */
    public function get(string $url, int $maxBytes = 600_000): ?array
    {
        for ($hop = 0; $hop < self::MAX_REDIRECTS; $hop++) {
            $target = $this->target($url);
            if ($target === null) {
                return null;
            }
            $buffer = fopen('php://temp', 'w+');
            $status = 0;
            $overflow = false;
            try {
                $response = Http::withOptions([
                    'allow_redirects' => false,
                    'curl' => [CURLOPT_RESOLVE => ["{$target['host']}:{$target['port']}:{$target['ip']}"]],
                    'sink' => $buffer,
                    'on_headers' => function ($response) use (&$status): void {
                        $status = $response->getStatusCode();
                    },
                    'progress' => function ($total, $downloaded) use ($maxBytes, &$overflow): void {
                        if ($downloaded > $maxBytes) {
                            $overflow = true;
                            throw new \RuntimeException('Yanıt çok büyük.');
                        }
                    },
                ])->timeout(6)->connectTimeout(4)->withUserAgent(self::USER_AGENT)->withHeaders([
                    'Accept' => 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5',
                    'Accept-Language' => 'tr,en;q=0.8',
                ])->get($url);
            } catch (Throwable) {
                if (! $overflow || $status < 200 || $status >= 300) {
                    return null;
                }
                rewind($buffer);

                return [$url, substr((string) stream_get_contents($buffer), 0, $maxBytes)];
            }
            $location = (string) $response->header('Location');
            if ($response->redirect() && $location !== '') {
                $url = $this->absolute($location, $url);

                continue;
            }

            return $response->successful() ? [$url, $response->body()] : null;
        }

        return null;
    }

    /** Göreli adresi, bulunduğu sayfaya göre tam adrese çevirir. */
    public function absolute(string $relative, string $base): string
    {
        if (preg_match('#^https?://#i', $relative)) {
            return $relative;
        }
        $b = parse_url($base) ?: [];
        if (str_starts_with($relative, '//')) {
            return ($b['scheme'] ?? 'https').':'.$relative;
        }
        $root = ($b['scheme'] ?? 'https').'://'.($b['host'] ?? '').(isset($b['port']) ? ':'.$b['port'] : '');
        if (str_starts_with($relative, '/')) {
            return $root.$relative;
        }

        return $root.preg_replace('#/[^/]*$#', '/', $b['path'] ?? '/').$relative;
    }

    /** @return list<string> */
    protected function resolve(string $host): array
    {
        return gethostbynamel($host) ?: [];
    }
}
