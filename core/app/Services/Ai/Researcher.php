<?php

declare(strict_types=1);

namespace App\Services\Ai;

use App\Exceptions\ApiException;
use App\Services\Crypto\Sealer;
use App\Services\Projects\ProjectSettings;
use App\Support\Text;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Sleep;

/**
 * Benzer oyun araştırma ajanı (Gemini; web araması Tavily ya da Google ile).
 *
 * Araştırma adım adım yapılır; her adım tek bir kısa istek (paylaşımlı sunucudaki süre sınırına takılmasın diye).
 * Tarayıcı adımları sırayla çağırır, sonuçları biriktirip tasarım belgesine kaydeder.
 * Tavily anahtarı varsa arama adımları önce Tavily ile web'de arar, bulunanları modele kaynak olarak verir
 * (Gemini'nin ücretsiz katmanında Google araması yok). Yoksa Gemini'nin kendi Google araması denenir.
 * API anahtarları sunucuda şifreli durur; tarayıcıya hiç gönderilmez.
 */
final class Researcher
{
    public const BASE = 'https://generativelanguage.googleapis.com/v1beta';

    public const STEPS = ['card', 'mechanics', 'players', 'editor', 'lessons'];

    /** Bu adımlar web araması yapar; diğerleri toplanan bilgiden yazar. */
    private const SEARCH = ['card', 'mechanics', 'players'];

    /** Arama adımı başına Tavily sorguları (oyun adı İngilizce aramada daha çok sonuç verir) */
    private const QUERIES = [
        'card' => ['%s video game developer publisher release date platforms price', '%s game how long to beat review score'],
        'mechanics' => ['%s gameplay mechanics core loop progression', '%s game economy systems monetization guide'],
        'players' => ['%s player reviews what players love and hate', '%s reddit opinions complaints'],
    ];

    public function __construct(private readonly Sealer $sealer, private readonly WebSearch $web) {}

    /** @return array<string, mixed> */
    public function settings(): array
    {
        $key = $this->key();
        $usage = $this->usage();

        return [
            'has_key' => $key !== '', 'last4' => $key !== '' ? substr($key, -4) : '',
            'model' => ProjectSettings::read('ai_gemini_model') ?? '', 'limit' => (int) (ProjectSettings::read('ai_limit') ?? 150),
            'used' => $usage['steps'], 'tokens' => $usage['tokens'], 'month' => $usage['month'],
            'search' => $this->web->hasKey() || ! $this->searchUnavailable(),
            'searches' => $usage['searches'],
            'web' => $this->web->settings(),
        ];
    }

    /** Boş anahtar "değiştirme", '-' "sil" demektir. $webKey: Tavily anahtarı (aynı kurallar). */
    public function save(?string $key, string $model, int $limit, ?string $webKey = null): void
    {
        $this->web->save($webKey);
        if ($key === '-') {
            ProjectSettings::write('ai_gemini_key', null);
        } elseif ($key !== null && $key !== '') {
            // Kopyalarken karışan boşluk, satır sonu, görünmez karakter ve tırnaklar atılır
            $key = (string) preg_replace('/[\s\x{00A0}\x{200B}-\x{200D}\x{2060}\x{FEFF}"\'`]+/u', '', $key);
            // Google anahtar biçimini değiştirebiliyor (AIza…, AQ.…): biçime değil, Google'ın cevabına güvenilir
            if (! preg_match('/^[\x21-\x7E]{20,256}$/', $key)) {
                throw ApiException::make(422, 'Anahtar eksik ya da bozuk kopyalanmış. Google AI Studio → API keys bölümünden anahtarın tamamını kopyala.');
            }
            $this->probe($key);
            ProjectSettings::write('ai_gemini_key', $this->sealer->seal($key));
        }
        if ($model !== '') {
            if (! preg_match('/^[a-z0-9.\-]{3,60}$/', $model)) {
                throw ApiException::make(422, 'Model adı geçersiz.');
            }
            ProjectSettings::write('ai_gemini_model', $model);
        }
        ProjectSettings::write('ai_limit', (string) max(0, min(5000, $limit)));
        ProjectSettings::write('ai_no_search', null); // anahtar ya da katman değişmiş olabilir: arama yeniden denenir
    }

    /** @return list<string> generateContent destekleyen Gemini metin modelleri */
    public function models(): array
    {
        $r = $this->http()->get(self::BASE.'/models', ['pageSize' => 200]);
        $this->failOn($r);
        $out = [];
        foreach ((array) ($r->json('models') ?? []) as $m) {
            $name = preg_replace('#^models/#', '', (string) ($m['name'] ?? ''));
            $methods = (array) ($m['supportedGenerationMethods'] ?? []);
            if ($name !== '' && str_starts_with($name, 'gemini') && \in_array('generateContent', $methods, true)
                && ! preg_match('/(embedding|image|tts|audio|live|vision|aqa|robotics|computer)/', $name)) {
                $out[] = $name;
            }
        }
        rsort($out, SORT_NATURAL);

        return array_values(array_unique($out));
    }

    /**
     * Bir araştırma adımı.
     *
     * @param  array<string, mixed>  $known  Önceki adımlarda toplananlar
     * @param  array<string, mixed>  $studio  oyunun özeti ve sütunları (dersler adımı için)
     * @return array{data: array<string, mixed>, sources: list<array{title: string, uri: string}>, queries: list<string>, entry: string}
     */
    public function step(string $step, string $game, array $known, array $studio): array
    {
        if (! \in_array($step, self::STEPS, true)) {
            throw ApiException::make(422, 'Bilinmeyen adım.');
        }
        $game = Text::clean(Text::printable($game), 120);
        if ($game === '') {
            throw ApiException::make(422, 'Oyunun adı eksik.');
        }
        $usage = $this->usage();
        $limit = (int) (ProjectSettings::read('ai_limit') ?? 150);
        if ($usage['steps'] >= $limit) {
            throw ApiException::make(429, "Bu ayın araştırma sınırına ({$limit} adım) ulaşıldı. Sistem → Yapay zekâ bölümünden artırabilirsin.");
        }
        $this->http(); // Gemini anahtarı yoksa Tavily kredisi harcanmadan durur
        $model = ProjectSettings::read('ai_gemini_model') ?: 'gemini-3.8-flash';
        if (\function_exists('set_time_limit')) {
            @set_time_limit(150);
        }

        $body = [
            'systemInstruction' => ['parts' => [['text' => Prompts::SYSTEM]]],
            'contents' => [['role' => 'user', 'parts' => [['text' => Prompts::step($step, $game, $known, $studio)]]]],
        ];
        // Tavily: önce web'de aranır, bulunanlar modele kaynak olarak verilir (Google araç çağrısı gerekmez)
        $found = null;
        $searched = [];
        if (\in_array($step, self::SEARCH, true) && $this->web->hasKey()) {
            try {
                $found = [];
                foreach (self::QUERIES[$step] as $q) {
                    $q = \sprintf($q, $game);
                    $searched[] = $q;
                    // Aynı arama 6 saat saklanır: Gemini hata verip adım tekrarlanırsa arama hakkı yeniden harcanmaz
                    $ck = 'tavily:'.sha1(mb_strtolower($q));
                    $hits = Cache::get($ck);
                    if (! \is_array($hits)) {
                        $hits = $this->web->search($q);
                        $this->countSearch();
                        Cache::put($ck, $hits, 6 * 3600);
                    }
                    foreach ($hits as $hit) {
                        $found[$hit['url']] ??= $hit;
                    }
                }
                $found = \array_slice(array_values($found), 0, 8);
            } catch (SearchLimitReached) {
                $found = null; // aylık hak bitti: aşağıdaki yola düşer (Google araması ya da modelin kendi bilgisi)
                $searched = [];
            }
        }
        if ($found !== null) {
            $body['contents'][0]['parts'][0]['text'] .= Prompts::sources($found);
            $search = false;
        } else {
            $search = \in_array($step, self::SEARCH, true) && ! $this->searchUnavailable();
        }
        $r = $this->generate($model, $found !== null ? $body : ($search ? $body + ['tools' => [['google_search' => (object) []]]] : $this->offline($body, $step)));
        if ($search && self::searchRefused($r)) {
            // Ücretsiz katmanda Google araması yok: bir hafta boyunca aramasız devam edilir (faturalandırma açılırsa sonra yine denenir)
            ProjectSettings::write('ai_no_search', (string) time());
            $search = false;
            $r = $this->generate($model, $this->offline($body, $step));
        }
        $this->failOn($r);

        $cand = (array) ($r->json('candidates.0') ?? []);
        $text = '';
        foreach ((array) ($cand['content']['parts'] ?? []) as $p) {
            if (\is_array($p) && \is_string($p['text'] ?? null) && empty($p['thought'])) {
                $text .= $p['text'];
            }
        }
        $data = self::parseJson($text);
        $this->count((int) ($r->json('usageMetadata.totalTokenCount') ?? 0));
        if ($data === null) {
            throw ApiException::make(502, 'Model düzgün bir yanıt vermedi. Bu adımı tekrar dene.', ['raw' => mb_substr($text, 0, 400)]);
        }
        if ($found !== null) {
            return [
                'data' => $data, 'grounded' => $found !== [], 'entry' => '',
                'sources' => array_map(fn ($h) => ['title' => $h['title'] !== '' ? $h['title'] : (string) parse_url($h['url'], PHP_URL_HOST), 'uri' => $h['url']], $found),
                'queries' => $searched,
            ];
        }
        $meta = (array) ($cand['groundingMetadata'] ?? []);
        $sources = [];
        foreach (\array_slice((array) ($meta['groundingChunks'] ?? []), 0, 30) as $c) {
            $uri = (string) ($c['web']['uri'] ?? '');
            if (preg_match('#^https://#', $uri) === 1) {
                $sources[] = ['title' => mb_substr((string) ($c['web']['title'] ?? ''), 0, 120), 'uri' => mb_substr($uri, 0, 1000)];
            }
        }
        $queries = array_values(array_map(fn ($q) => mb_substr((string) $q, 0, 160), \array_slice((array) ($meta['webSearchQueries'] ?? []), 0, 12)));

        return [
            'data' => $data, 'sources' => $sources, 'queries' => $queries, 'grounded' => $search || ! \in_array($step, self::SEARCH, true),
            // Google, aramayla desteklenen yanıtlarda arama önerilerinin gösterilmesini istiyor
            'entry' => self::safeEntry((string) ($meta['searchEntryPoint']['renderedContent'] ?? '')),
        ];
    }

    /**
     * Gemini'ye istek. Model geçici olarak yoğunsa (503, 500) kısa aralarla iki kez daha denenir;
     * hâlâ yoğunsa aynı ailenin hafif modeli (flash-lite) bir kez denenir.
     */
    private function generate(string $model, array $body): Response
    {
        $r = $this->post($model, $body);
        foreach ([2, 5] as $wait) {
            if (! self::busy($r)) {
                return $r;
            }
            Sleep::for($wait)->seconds();
            $r = $this->post($model, $body);
        }
        if (self::busy($r) && ($alt = $this->lighter($model)) !== null) {
            $second = $this->post($alt, $body);
            if (! self::busy($second)) {
                return $second;
            }
        }

        return $r;
    }

    private function post(string $model, array $body): Response
    {
        try {
            return $this->http()->timeout(100)->post(self::BASE.'/models/'.rawurlencode($model).':generateContent', $body);
        } catch (ConnectionException) {
            throw ApiException::make(504, 'Gemini zamanında yanıt vermedi. Bu adımı tekrar dene.');
        }
    }

    /** Google tarafında geçici yoğunluk ya da arıza */
    private static function busy(Response $r): bool
    {
        return \in_array($r->status(), [500, 503], true);
    }

    /** Yoğunlukta denenecek hafif model: anahtarın erişebildiği modellerden adında flash-lite geçen en yenisi */
    private function lighter(string $model): ?string
    {
        if (str_contains($model, 'lite')) {
            return null;
        }
        try {
            foreach ($this->models() as $m) {
                if (str_contains($m, 'flash-lite') && $m !== $model && ! str_contains($m, 'preview')) {
                    return $m;
                }
            }
        } catch (\Throwable) {
            // model listesi alınamazsa yedek model denenmez
        }

        return null;
    }

    /** Arama adımı aramasız yapılacaksa modele bunu açıkça söyler. */
    private function offline(array $body, string $step): array
    {
        if (\in_array($step, self::SEARCH, true)) {
            $body['contents'][0]['parts'][0]['text'] .= "\n\nÖNEMLİ: Şu an web araması yapamıyorsun. Yalnızca kendi bilgine dayan; emin olmadığın her şeye \"bilinmiyor\" yaz, sayı ve tarih uydurma. Bilgilerinin eğitim tarihine kadar olduğunu unutma.";
        }

        return $body;
    }

    /** Google araması bu anahtarda (ücretsiz katman) kullanılamıyor mu? Bir hafta sonra yeniden denenir. */
    private function searchUnavailable(): bool
    {
        $at = (int) (ProjectSettings::read('ai_no_search') ?? 0);

        return $at > 0 && time() - $at < 7 * 86400;
    }

    /** Gemini, isteği aramayla ilgili bir nedenle mi reddetti (ücretsiz katmanda arama yok, arama kotası 0)? */
    public static function searchRefused(Response $r): bool
    {
        if (! \in_array($r->status(), [400, 403, 429], true)) {
            return false;
        }
        $msg = strtolower((string) ($r->json('error.message') ?? '').' '.json_encode($r->json('error.details') ?? []));

        return str_contains($msg, 'search') || str_contains($msg, 'ground') || ($r->status() === 429 && str_contains($msg, 'limit: 0'));
    }

    /** Yanıttaki ilk JSON nesnesini (```json bloğu ya da düz) çözer. */
    public static function parseJson(string $text): ?array
    {
        if (preg_match('/```(?:json)?\s*(\{.*\})\s*```/s', $text, $m) === 1) {
            $text = $m[1];
        }
        $a = strpos($text, '{');
        $b = strrpos($text, '}');
        if ($a === false || $b === false || $b <= $a) {
            return null;
        }
        $data = json_decode(substr($text, $a, $b - $a + 1), true);

        return \is_array($data) && \strlen((string) json_encode($data)) <= 80000 ? $data : null;
    }

    /** Arama öneri kutusu: betik ve olay öznitelikleri atılır, yalnızca stil ve bağlantılar kalır. */
    public static function safeEntry(string $html): string
    {
        if ($html === '' || \strlen($html) > 40000) {
            return '';
        }
        $html = preg_replace('#<(script|iframe|object|embed|form|meta|link|base)\b[^>]*>.*?</\1>#is', '', $html) ?? '';
        $html = preg_replace('#<(script|iframe|object|embed|form|meta|link|base)\b[^>]*/?>#is', '', $html) ?? '';
        $html = preg_replace('#\son[a-z]+\s*=\s*("[^"]*"|\'[^\']*\'|[^\s>]+)#i', '', $html) ?? '';
        $html = preg_replace('#(href|src)\s*=\s*("|\')\s*(javascript|data|vbscript):[^"\']*\2#i', '$1="#"', $html) ?? '';

        return $html;
    }

    /** Yeni anahtarı kaydetmeden önce Google'a sorar; Google açıkça reddederse kaydedilmez. Bağlantı sorunu kaydı engellemez. */
    private function probe(string $key): void
    {
        try {
            $r = Http::withHeaders(['x-goog-api-key' => $key])->acceptJson()->timeout(15)->get(self::BASE.'/models', ['pageSize' => 1]);
        } catch (ConnectionException) {
            return;
        }
        if (\in_array($r->status(), [400, 401, 403], true)) {
            throw ApiException::make(422, 'Google bu anahtarı kabul etmedi: '.mb_substr((string) ($r->json('error.message') ?? $r->status()), 0, 200)
                .' Anahtarı Google AI Studio → API keys bölümünden yeniden kopyala.');
        }
    }

    private function key(): string
    {
        $v = ProjectSettings::read('ai_gemini_key');

        return $v ? $this->sealer->unseal($v) : '';
    }

    private function http(): PendingRequest
    {
        $key = $this->key();
        if ($key === '') {
            throw ApiException::make(412, 'Gemini API anahtarı girilmemiş. Sistem → Yapay zekâ bölümünden ekle.');
        }

        return Http::withHeaders(['x-goog-api-key' => $key])->acceptJson()->asJson()->timeout(30);
    }

    private function failOn(Response $r): void
    {
        if ($r->successful()) {
            return;
        }
        $msg = (string) ($r->json('error.message') ?? '');
        throw match (true) {
            $r->status() === 429 => ApiException::make(429, 'Gemini kotası doldu (ücretsiz katmanın dakikalık ya da günlük sınırı). Biraz bekleyip tekrar dene.'),
            $r->status() === 400 && str_contains(strtolower($msg), 'api key') => ApiException::make(422, 'Gemini API anahtarı geçersiz. Sistem → Yapay zekâ bölümünden kontrol et.'),
            $r->status() === 403 => ApiException::make(403, 'Gemini bu anahtarla isteği reddetti: '.mb_substr($msg, 0, 200)),
            $r->status() === 404 => ApiException::make(404, 'Seçilen Gemini modeli bulunamadı. Sistem → Yapay zekâ bölümünden başka bir model seç.'),
            self::busy($r) => ApiException::make(503, 'Gemini şu an çok yoğun (Google tarafında geçici bir durum). Birkaç kez denendi, olmadı. Birkaç dakika sonra "Kaldığı yerden devam et"e bas; biten adımlar ve bulunan web sonuçları saklandı, arama hakkın yeniden harcanmaz.'),
            default => ApiException::make(502, 'Gemini hata verdi ('.$r->status().'): '.mb_substr($msg, 0, 200)),
        };
    }

    /** @return array{month: string, steps: int, tokens: int, searches: int} */
    private function usage(): array
    {
        $u = json_decode((string) ProjectSettings::read('ai_usage'), true);
        $month = gmdate('Y-m');

        return \is_array($u) && ($u['month'] ?? '') === $month
            ? ['month' => $month, 'steps' => (int) ($u['steps'] ?? 0), 'tokens' => (int) ($u['tokens'] ?? 0), 'searches' => (int) ($u['searches'] ?? 0)]
            : ['month' => $month, 'steps' => 0, 'tokens' => 0, 'searches' => 0];
    }

    private function count(int $tokens): void
    {
        $u = $this->usage();
        $u['steps']++;
        $u['tokens'] += max(0, $tokens);
        ProjectSettings::write('ai_usage', (string) json_encode($u));
    }

    private function countSearch(): void
    {
        $u = $this->usage();
        $u['searches']++;
        ProjectSettings::write('ai_usage', (string) json_encode($u));
    }
}
