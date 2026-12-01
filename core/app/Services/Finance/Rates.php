<?php

declare(strict_types=1);

namespace App\Services\Finance;

use App\Exceptions\ApiException;
use App\Services\Projects\ProjectSettings;
use App\Support\Dates;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * Türkiye Cumhuriyet Merkez Bankası (TCMB) gösterge niteliğindeki döviz kurları.
 *
 * - Bültenler veritabanında saklanır: bir gün bir kez indirilir, sonra hep oradan okunur.
 * - TCMB hafta sonu bülten yayımlamaz; cumartesi ve pazar için hiç istek atılmaz, önceki cumaya bakılır.
 * - Resmî tatillerde dosya yoktur (404): bu "yok" bilgisi 30 gün hatırlanır, tekrar sorulmaz.
 * - Günün bülteni 15.30'da yayımlanır. Henüz yoksa önceki iş gününün kuru verilir ve bugün için "yok" hatırlanmaz.
 *
 * Varsayılan: işlem günündeki TCMB döviz alış kuru (gelir ve giderde aynı; yaygın uygulama).
 * Yönetici, muhasebecisinin tercihine göre döviz satış kuruna ve "bir önceki iş günü" bültenine geçebilir.
 * Kur her zaman öneridir; kayıtta elle değiştirilebilir ya da bankanın çektiği TL tutarı yazılabilir.
 */
final class Rates
{
    public const CURRENCIES = ['USD', 'EUR'];

    public const TYPES = ['buying' => 'döviz alış', 'selling' => 'döviz satış'];

    public const DAYS = ['same' => 'işlem günü', 'prev' => 'bir önceki iş günü'];

    private const BASE = 'https://www.tcmb.gov.tr/kurlar/';

    private const TZ = 'Europe/Istanbul';

    /** @return array{type: string, day: string} */
    public function settings(): array
    {
        $type = ProjectSettings::read('fin_rate_type');
        $day = ProjectSettings::read('fin_rate_day');

        return ['type' => isset(self::TYPES[$type]) ? $type : 'buying', 'day' => isset(self::DAYS[$day]) ? $day : 'same'];
    }

    public function saveSettings(string $type, string $day): void
    {
        if (! isset(self::TYPES[$type]) || ! isset(self::DAYS[$day])) {
            throw ApiException::make(400, 'Geçersiz kur ayarı.');
        }
        ProjectSettings::write('fin_rate_type', $type);
        ProjectSettings::write('fin_rate_day', $day);
    }

    /**
     * Bir işlem günü için önerilen kur.
     *
     * @return array{currency: string, date: string, bulletin: ?string, buying: float, selling: float, rate: float, type: string, day: string}
     */
    public function forDate(string $currency, string $date): array
    {
        if (! \in_array($currency, self::CURRENCIES, true)) {
            throw ApiException::make(400, 'Kur yalnızca USD ve EUR için getirilir.');
        }
        $tz = new \DateTimeZone(self::TZ);
        $day = \DateTimeImmutable::createFromFormat('!Y-m-d', $date, $tz) ?: throw ApiException::make(400, 'Tarih geçersiz.');
        $today = new \DateTimeImmutable('today', $tz);
        if ($day > $today) {
            $day = $today;
        }
        $settings = $this->settings();
        if ($settings['day'] === 'prev') {
            $day = $day->modify('-1 day');
        }
        $row = $this->bulletinOnOrBefore($day, $currency) ?? throw ApiException::make(502, 'Merkez Bankası kuruna ulaşılamadı. Kuru elle yazabilirsin.');

        return [
            'currency' => $currency, 'date' => $row['date'], 'bulletin' => $row['bulletin'],
            'buying' => $row['buying'], 'selling' => $row['selling'],
            'rate' => $settings['type'] === 'selling' ? $row['selling'] : $row['buying'],
        ] + $settings;
    }

    /**
     * Son yayımlanmış bülten (sayfanın üstündeki kur şeridi için). Ağa çıkamazsa veritabanındaki en yeni bülten döner.
     *
     * @return array<string, mixed>|null
     */
    public function latest(): ?array
    {
        $today = new \DateTimeImmutable('today', new \DateTimeZone(self::TZ));
        $out = [];
        foreach (self::CURRENCIES as $cur) {
            $row = $this->bulletinOnOrBefore($today, $cur) ?? $this->newestStored($cur);
            if ($row !== null) {
                $out[$cur] = $row;
            }
        }

        return $out ? ['rates' => $out, 'date' => max(array_column($out, 'date'))] + $this->settings() : null;
    }

    /** @return array{date: string, bulletin: ?string, buying: float, selling: float}|null */
    private function bulletinOnOrBefore(\DateTimeImmutable $day, string $currency): ?array
    {
        $today = new \DateTimeImmutable('today', new \DateTimeZone(self::TZ));
        $requests = 0;
        for ($i = 0; $i < 12; $i++) {
            $d = $day->modify("-{$i} day");
            if ((int) $d->format('N') >= 6) {
                continue; // hafta sonu bülten yok
            }
            $key = $d->format('Y-m-d');
            if (($row = $this->stored($key, $currency)) !== null) {
                return $row;
            }
            if (Cache::has('tcmb:none:'.$key)) {
                continue;
            }
            if (++$requests > 4) {
                break; // TCMB'ye ulaşılamıyorsa sayfayı bekletme
            }
            $status = $this->download($d);
            if ($status === 'ok' && ($row = $this->stored($key, $currency)) !== null) {
                return $row;
            }
            if ($status === 'missing') {
                // Geçmiş gün: tatil, bir daha sorma. Bugün: bülten 15.30'da çıkar, 10 dakika sonra yeniden bak.
                Cache::put('tcmb:none:'.$key, true, $d < $today ? 86400 * 30 : 600);
            }
            if ($status === 'error') {
                break;
            }
        }

        return null;
    }

    /** @return array{date: string, bulletin: ?string, buying: float, selling: float}|null */
    private function stored(string $date, string $currency): ?array
    {
        $r = DB::table('pano_fin_rates')->where('date', $date)->where('currency', $currency)->first();

        return $r ? $this->row($r) : null;
    }

    /** @return array{date: string, bulletin: ?string, buying: float, selling: float}|null */
    private function newestStored(string $currency): ?array
    {
        $r = DB::table('pano_fin_rates')->where('currency', $currency)->orderByDesc('date')->first();

        return $r ? $this->row($r) : null;
    }

    private function row(object $r): array
    {
        return ['date' => substr((string) $r->date, 0, 10), 'bulletin' => $r->bulletin, 'buying' => (float) $r->forex_buying, 'selling' => (float) $r->forex_selling];
    }

    /** Günün bültenini indirir ve saklar. @return 'ok'|'missing'|'error' */
    private function download(\DateTimeImmutable $day): string
    {
        $url = self::BASE.$day->format('Ym').'/'.$day->format('dmY').'.xml';
        try {
            $res = Http::timeout(5)->connectTimeout(3)->get($url);
        } catch (\Throwable) {
            return 'error';
        }
        if ($res->status() === 404) {
            return 'missing';
        }
        if (! $res->successful()) {
            return 'error';
        }
        $xml = @simplexml_load_string($res->body(), \SimpleXMLElement::class, LIBXML_NONET | LIBXML_NOCDATA);
        if ($xml === false) {
            return 'error';
        }
        // Dosyadaki tarih istenen günle aynı olmalı (TCMB bazen hata sayfasını 200 ile döner)
        if ((string) $xml['Tarih'] !== '' && (string) $xml['Tarih'] !== $day->format('d.m.Y')) {
            return 'missing';
        }
        $num = fn ($v) => (float) str_replace(',', '.', trim((string) $v));
        $rows = [];
        foreach ($xml->Currency as $c) {
            $code = (string) $c['CurrencyCode'];
            $unit = max(1, (int) $c->Unit);
            $buy = $num($c->ForexBuying) / $unit;
            $sell = $num($c->ForexSelling) / $unit;
            if (\in_array($code, self::CURRENCIES, true) && $buy > 0 && $sell > 0) {
                $rows[] = [
                    'date' => $day->format('Y-m-d'), 'currency' => $code, 'forex_buying' => $buy, 'forex_selling' => $sell,
                    'banknote_buying' => $num($c->BanknoteBuying) / $unit ?: null, 'banknote_selling' => $num($c->BanknoteSelling) / $unit ?: null,
                    'bulletin' => substr((string) $xml['Bulten_No'], 0, 20) ?: null, 'fetched_at' => Dates::now(),
                ];
            }
        }
        if ($rows === []) {
            return 'missing';
        }
        DB::table('pano_fin_rates')->upsert($rows, ['date', 'currency'], ['forex_buying', 'forex_selling', 'banknote_buying', 'banknote_selling', 'bulletin', 'fetched_at']);

        return 'ok';
    }
}
