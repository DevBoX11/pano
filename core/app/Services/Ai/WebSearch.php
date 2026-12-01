<?php

declare(strict_types=1);

namespace App\Services\Ai;

use App\Exceptions\ApiException;
use App\Services\Crypto\Sealer;
use App\Services\Projects\ProjectSettings;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

/**
 * Araştırma ajanının web araması (Tavily).
 *
 * Gemini'nin ücretsiz katmanında Google araması yok; Tavily anahtarı girilirse arama adımları önce Tavily ile
 * web'de arar, bulunan sayfaların özetlerini modele kaynak olarak verir. Ücretsiz plan ayda 1.000 arama (temel arama 1 kredi).
 * Anahtar sunucuda şifreli durur; tarayıcıya yalnızca son 4 karakteri gider.
 */
final class WebSearch
{
    public const BASE = 'https://api.tavily.com';

    /** Bir aramada modele verilen en fazla sonuç ve sonuç başına en fazla karakter */
    private const MAX_RESULTS = 5;

    private const MAX_CONTENT = 1200;

    public function __construct(private readonly Sealer $sealer) {}

    public function hasKey(): bool
    {
        return $this->key() !== '';
    }

    /** @return array{has_key: bool, last4: string, used: int|null, limit: int|null} */
    public function settings(bool $live = true): array
    {
        $key = $this->key();
        $u = $key !== '' && $live ? $this->usage($key) : null;

        return ['has_key' => $key !== '', 'last4' => $key !== '' ? substr($key, -4) : '', 'used' => $u['used'] ?? null, 'limit' => $u['limit'] ?? null];
    }

    /** Boş anahtar "değiştirme", '-' "sil" demektir. Yeni anahtar kaydedilmeden önce Tavily'ye sorulur. */
    public function save(?string $key): void
    {
        if ($key === null || $key === '') {
            return;
        }
        if ($key === '-') {
            ProjectSettings::write('ai_tavily_key', null);

            return;
        }
        $key = (string) preg_replace('/[\s\x{00A0}\x{200B}-\x{200D}\x{2060}\x{FEFF}"\'`]+/u', '', $key);
        if (! preg_match('/^[\x21-\x7E]{16,200}$/', $key)) {
            throw ApiException::make(422, 'Tavily anahtarı eksik ya da bozuk kopyalanmış. app.tavily.com → API Keys bölümünden anahtarın tamamını kopyala.');
        }
        try {
            $r = Http::withToken($key)->acceptJson()->timeout(15)->get(self::BASE.'/usage');
            if (\in_array($r->status(), [401, 403], true)) {
                throw ApiException::make(422, 'Tavily bu anahtarı kabul etmedi. app.tavily.com → API Keys bölümünden yeniden kopyala.');
            }
        } catch (ConnectionException) {
            // Bağlantı sorunu kaydı engellemez; ilk aramada yeniden denenir
        }
        ProjectSettings::write('ai_tavily_key', $this->sealer->seal($key));
    }

    /**
     * Web'de arar.
     *
     * @return list<array{title: string, url: string, content: string}>
     */
    public function search(string $query): array
    {
        $key = $this->key();
        if ($key === '') {
            return [];
        }
        try {
            $r = Http::withToken($key)->acceptJson()->asJson()->timeout(30)->post(self::BASE.'/search', [
                'query' => mb_substr($query, 0, 380),
                'search_depth' => 'basic', // 1 kredi
                'max_results' => self::MAX_RESULTS,
                'include_answer' => false,
                'chunks_per_source' => 2,
            ]);
        } catch (ConnectionException) {
            throw ApiException::make(504, 'Tavily zamanında yanıt vermedi. Bu adımı tekrar dene.');
        }
        if (! $r->successful()) {
            throw match ($r->status()) {
                401, 403 => ApiException::make(422, 'Tavily anahtarı geçersiz. Sistem → Yapay zekâ bölümünden kontrol et.'),
                429 => ApiException::make(429, 'Tavily çok hızlı istek aldı. Biraz bekleyip tekrar dene.'),
                432, 433 => new SearchLimitReached,
                default => ApiException::make(502, 'Tavily hata verdi ('.$r->status().').'),
            };
        }
        $out = [];
        foreach ((array) ($r->json('results') ?? []) as $x) {
            $url = (string) ($x['url'] ?? '');
            if (preg_match('#^https?://[^\s"<>]+$#', $url) !== 1 || \strlen($url) > 1000) {
                continue;
            }
            $out[] = [
                'title' => mb_substr(trim((string) ($x['title'] ?? '')), 0, 160),
                'url' => $url,
                'content' => mb_substr(trim((string) preg_replace('/\s+/u', ' ', (string) ($x['content'] ?? ''))), 0, self::MAX_CONTENT),
            ];
        }

        return $out;
    }

    /** @return array{used: int|null, limit: int|null}|null */
    private function usage(string $key): ?array
    {
        try {
            $r = Http::withToken($key)->acceptJson()->timeout(6)->get(self::BASE.'/usage');
        } catch (ConnectionException) {
            return null;
        }
        if (! $r->successful()) {
            return null;
        }
        $used = $r->json('account.plan_usage') ?? $r->json('key.usage');
        $limit = $r->json('account.plan_limit') ?? $r->json('key.limit');

        return ['used' => is_numeric($used) ? (int) $used : null, 'limit' => is_numeric($limit) ? (int) $limit : null];
    }

    private function key(): string
    {
        $v = ProjectSettings::read('ai_tavily_key');

        return $v ? $this->sealer->unseal($v) : '';
    }
}
