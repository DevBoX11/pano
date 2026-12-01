<?php

declare(strict_types=1);

namespace App\Services\Finance;

use App\Exceptions\ApiException;
use App\Http\Input;
use App\Models\FinAccount;
use App\Models\FinEntry;
use App\Models\FinFile;
use App\Models\FinLine;
use App\Support\Dates;
use Illuminate\Support\Facades\DB;

/**
 * Finans kayıtları ve çift taraflı yevmiye.
 *
 * Kullanıcı basit bir kayıt girer ("Gider · 750.01 Yapay zekâ · 20 USD · 102.01 Banka"); yevmiye satırları buradan üretilir:
 *   Gider, ödendi:      750.01 borç (KDV hariç) + 191 borç (KDV)   /  102.01 alacak (toplam)
 *   Gider, bekliyor:    aynı borçlar                                /  320 Satıcılar alacak
 *   Gelir, tahsil edildi: 102.01 borç (toplam)  /  601.02 alacak (KDV hariç) + 391 alacak (KDV)
 *   Gelir, bekliyor:    120 Alıcılar borç                           /  aynı alacaklar
 *   Aktarım:            hedef hesap borç  /  kaynak hesap alacak (ör. 136.01 mağaza bakiyesi → 102.01 banka)
 *   İptal:              yevmiye satırı yok
 * Satırlar her zaman TL'dir; döviz kayıtları girilen kurla çevrilir. Borç ve alacak toplamı her kayıtta eşittir.
 * Onay damgası vurulmuş kayıt kilitlidir: yönetici damgayı kaldırmadan değiştirilemez, silinemez, belgesi değişmez.
 */
final class Ledger
{
    public const KINDS = ['expense', 'income', 'transfer'];

    public const STATUSES = ['pending', 'paid', 'cancelled'];

    public const CURRENCIES = ['TRY', 'USD', 'EUR'];

    public const VAT_RATES = [0, 1, 10, 20];

    public const FILE_TYPES = ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];

    /** Projede hiç hesap yoksa varsayılan hesap planını kurar (yeni proje). */
    public function ensureChart(): void
    {
        if (! FinAccount::query()->exists()) {
            FinAccount::query()->insertOrIgnore(array_map(fn (array $a) => [
                'code' => $a[0], 'name' => $a[1], 'type' => $a[2], 'icon' => $a[3], 'note' => $a[4] ?? null, 'active' => true, 'system' => true,
            ], ChartOfAccounts::DEFAULTS));
        }
    }

    /** @return array<string, FinAccount> Hesap planı; projede hiç hesap yoksa önce varsayılan plan kurulur. */
    public function accounts(): array
    {
        $this->ensureChart();

        return FinAccount::query()->orderBy('code')->get()->keyBy('code')->all();
    }

    /** Hesap bakiyeleri (TL): her hesap için borç ve alacak toplamı. Üst hesaplara toplama arayüzde yapılır. */
    public function balances(): array
    {
        return FinLine::query()->selectRaw('account_code, SUM(debit) AS debit, SUM(credit) AS credit')->groupBy('account_code')->get()
            ->mapWithKeys(fn ($r) => [(string) $r->account_code => ['debit' => round((float) $r->debit, 2), 'credit' => round((float) $r->credit, 2)]])->all();
    }

    /** Kaydı ekler ya da günceller ve yevmiye satırlarını yeniden üretir. */
    public function save(Input $in, int $userId): FinEntry
    {
        $this->ensureChart(); // yeni projede hesap planı henüz kurulmamış olabilir
        $entry = $in->int('id') > 0 ? $this->find($in->int('id')) : new FinEntry;
        $this->assertUnlocked($entry);
        $data = $this->validate($in);
        $now = Dates::now();
        $data += ['updated_by' => $userId, 'updated_at' => $now];
        if (! $entry->exists) {
            $data += ['created_by' => $userId, 'created_at' => $now];
        }

        return DB::transaction(function () use ($entry, $data) {
            $entry->forceFill($data)->save();
            $this->writeLines($entry);

            return $entry;
        });
    }

    /** Durum damgası: Bekliyor, Ödendi (tahsil edildi), İptal. */
    public function setStatus(FinEntry $entry, string $status, int $userId): void
    {
        $this->assertUnlocked($entry);
        if (! \in_array($status, self::STATUSES, true)) {
            throw ApiException::make(400, 'Geçersiz durum.');
        }
        DB::transaction(function () use ($entry, $status, $userId) {
            $entry->forceFill(['status' => $status, 'updated_by' => $userId, 'updated_at' => Dates::now()])->save();
            $this->writeLines($entry);
        });
    }

    /** Onay damgası: vurulunca kayıt kilitlenir. Kaldırmak (kilidi açmak) da yalnızca yöneticinin işidir. */
    public function stamp(FinEntry $entry, bool $on, int $userId): void
    {
        $entry->forceFill($on ? ['stamped_by' => $userId, 'stamped_at' => Dates::now()] : ['stamped_by' => null, 'stamped_at' => null])->save();
    }

    public function delete(FinEntry $entry, FileStore $files): void
    {
        $this->assertUnlocked($entry);
        DB::transaction(function () use ($entry) {
            FinLine::query()->where('entry_id', $entry->id)->delete();
            $entry->delete();
        });
        foreach (FinFile::query()->where('entry_id', $entry->id)->get() as $file) {
            $files->remove($file);
        }
    }

    public function find(int $id): FinEntry
    {
        return FinEntry::query()->find($id) ?? throw ApiException::make(404, 'Kayıt bulunamadı.');
    }

    public function assertUnlocked(FinEntry $entry): void
    {
        if ($entry->exists && $entry->stamped_at !== null) {
            throw ApiException::make(423, 'Bu kayıt onaylı ve kilitli. Değiştirmek için önce bir yönetici onay damgasını kaldırmalı.');
        }
    }

    /**
     * Yevmiye satırları (kuruş cinsinden).
     *
     * @return list<array{0: string, 1: int, 2: int}> [hesap kodu, borç, alacak]
     */
    public static function lines(string $kind, string $status, string $account, string $pay, int $grossTry, float $vatRate, string $vatMode = 'included', ?int $paidTry = null): array
    {
        if ($status === 'cancelled' || $grossTry <= 0) {
            return [];
        }
        if ($kind === 'transfer') {
            return [[$account, $grossTry, 0], [$pay, 0, $grossTry]];
        }
        // Kur farkı yalnızca ödeme/tahsilat gerçekleşince doğar: bankadan çıkan (giren) TL, kayıttaki TCMB karşılığından farklıysa
        $paid = $status === 'paid' && $paidTry !== null && $paidTry > 0 ? $paidTry : $grossTry;
        $fx = $paid - $grossTry;
        if ($kind === 'expense') {
            if ($vatMode === 'reverse') {
                // Sorumlu sıfatıyla KDV (yurt dışından hizmet): KDV fiyata dahil değildir, üstüne hesaplanır;
                // 191'e indirilecek, 360'a ödenecek olarak yazılır (2 No.lu KDV beyannamesi)
                $vat = $vatRate > 0 ? (int) round($grossTry * $vatRate / 100) : 0;
                $out = [[$account, $grossTry, 0]];
                if ($vat > 0) {
                    $out[] = [ChartOfAccounts::VAT_IN, $vat, 0];
                }
            } else {
                $net = $vatRate > 0 ? (int) round($grossTry / (1 + $vatRate / 100)) : $grossTry;
                $vat = $grossTry - $net;
                $out = [[$account, $net, 0]];
                if ($vat > 0) {
                    $out[] = [ChartOfAccounts::VAT_IN, $vat, 0];
                }
            }
            if ($fx > 0) {
                $out[] = [ChartOfAccounts::FX_LOSS, $fx, 0];
            }
            $out[] = [$status === 'pending' ? ChartOfAccounts::PAYABLE : $pay, 0, $paid];
            if ($fx < 0) {
                $out[] = [ChartOfAccounts::FX_GAIN, 0, -$fx];
            }
            if ($vatMode === 'reverse' && $vat > 0) {
                $out[] = [ChartOfAccounts::TAX_PAYABLE, 0, $vat];
            }

            return $out;
        }
        $net = $vatRate > 0 ? (int) round($grossTry / (1 + $vatRate / 100)) : $grossTry;
        $vat = $grossTry - $net;
        $out = [[$status === 'pending' ? ChartOfAccounts::RECEIVABLE : $pay, $paid, 0]];
        if ($fx < 0) {
            $out[] = [ChartOfAccounts::FX_LOSS, -$fx, 0];
        }
        $out[] = [$account, 0, $net];
        if ($vat > 0) {
            $out[] = [ChartOfAccounts::VAT_OUT, 0, $vat];
        }
        if ($fx > 0) {
            $out[] = [ChartOfAccounts::FX_GAIN, 0, $fx];
        }

        return $out;
    }

    private function writeLines(FinEntry $entry): void
    {
        FinLine::query()->where('entry_id', $entry->id)->delete();
        $lines = self::lines((string) $entry->kind, (string) $entry->status, (string) $entry->account_code, (string) $entry->pay_code,
            (int) round((float) $entry->amount_try * 100), (float) $entry->vat_rate, (string) ($entry->vat_mode ?: 'included'),
            $entry->paid_try !== null ? (int) round((float) $entry->paid_try * 100) : null);
        if ($lines !== []) {
            FinLine::query()->insert(array_map(fn (array $l) => [
                'entry_id' => $entry->id, 'account_code' => $l[0], 'debit' => $l[1] / 100, 'credit' => $l[2] / 100,
            ], $lines));
        }
    }

    /** @return array<string, mixed> */
    private function validate(Input $in): array
    {
        $kind = $in->str('kind');
        if (! \in_array($kind, self::KINDS, true)) {
            throw ApiException::make(400, 'Kayıt türü gider, gelir ya da aktarım olmalı.');
        }
        $date = $in->str('date');
        if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) || ! checkdate((int) substr($date, 5, 2), (int) substr($date, 8, 2), (int) substr($date, 0, 4))) {
            throw ApiException::make(400, 'Tarih geçersiz.');
        }
        $accounts = $this->accounts();
        $account = $accounts[$in->str('account_code')] ?? null;
        $pay = $accounts[$in->str('pay_code')] ?? null;
        $want = ['expense' => ['expense'], 'income' => ['income'], 'transfer' => ChartOfAccounts::MONEY_TYPES][$kind];
        // Gider kaydında demirbaş (255) ve hak (260) alımı da seçilebilir: tutar gidere değil varlığa yazılır
        $capex = $kind === 'expense' && $account !== null && ChartOfAccounts::isCapex((string) $account->code, (string) $account->type);
        if ($account === null || ! $account->active || (! \in_array($account->type, $want, true) && ! $capex)) {
            throw ApiException::make(400, ['expense' => 'Bir gider hesabı seç (ya da demirbaş, hak).', 'income' => 'Bir gelir hesabı seç.', 'transfer' => 'Paranın gideceği hesabı seç.'][$kind]);
        }
        // Aktarımda kaynak özkaynak da olabilir: 500 Sermaye → 102 Banka (açılış bakiyesi, sermaye koyma)
        $payTypes = $kind === 'transfer' ? [...ChartOfAccounts::MONEY_TYPES, 'equity'] : ChartOfAccounts::MONEY_TYPES;
        if ($pay === null || ! $pay->active || ! \in_array($pay->type, $payTypes, true)) {
            throw ApiException::make(400, $kind === 'transfer' ? 'Paranın çıkacağı hesabı seç.' : 'Ödemenin yapıldığı hesabı seç (kasa, banka, kredi kartı…).');
        }
        if ($kind === 'transfer' && $account->code === $pay->code) {
            throw ApiException::make(400, 'Aktarımda iki farklı hesap seç.');
        }
        $amount = (float) str_replace(',', '.', $in->str('amount'));
        if (! is_finite($amount) || $amount <= 0 || $amount > 1e12) {
            throw ApiException::make(400, 'Tutar sıfırdan büyük olmalı.');
        }
        $currency = strtoupper($in->str('currency', 'TRY'));
        if (! \in_array($currency, self::CURRENCIES, true)) {
            throw ApiException::make(400, 'Para birimi TL, USD ya da EUR olmalı.');
        }
        $rate = $currency === 'TRY' ? 1.0 : (float) str_replace(',', '.', $in->str('rate'));
        // Bankadan gerçekten çıkan (ya da giren) TL. Eski adı amount_try da kabul edilir.
        $paidRaw = $in->str('paid_try') !== '' ? $in->str('paid_try') : $in->str('amount_try');
        $paidTry = $currency !== 'TRY' ? (float) str_replace(',', '.', $paidRaw) : 0.0;
        if (! is_finite($paidTry) || $paidTry < 0 || $paidTry > 1e13) {
            throw ApiException::make(400, 'Bankadan çıkan TL tutarı geçersiz.');
        }
        $deriveRate = $currency !== 'TRY' && $paidTry > 0 && ! ($rate > 0);
        if ($deriveRate) {
            $rate = 1.0; // kur bilinmiyor: aşağıda TL tutarından hesaplanır, kur farkı yazılmaz
        }
        if (! is_finite($rate) || $rate <= 0 || $rate > 100000) {
            throw ApiException::make(400, 'Döviz kurunu yaz (1 '.$currency.' kaç TL?).');
        }
        $vat = (float) $in->str('vat_rate', '0');
        if ($kind === 'transfer') {
            $vat = 0;
        }
        if (! \in_array((int) $vat, self::VAT_RATES, true) || (int) $vat != $vat) {
            throw ApiException::make(400, 'KDV oranı %0, %1, %10 ya da %20 olmalı.');
        }
        $vatMode = $in->str('vat_mode', 'included');
        if (! \in_array($vatMode, ['included', 'reverse'], true) || ($vatMode === 'reverse' && $kind !== 'expense')) {
            throw ApiException::make(400, 'Sorumlu sıfatıyla KDV yalnızca gider kaydında seçilir.');
        }
        if ($vatMode === 'reverse' && $vat <= 0) {
            throw ApiException::make(400, 'Sorumlu sıfatıyla KDV için oranı seç (genellikle %20).');
        }
        $description = trim($in->str('description'));
        if ($description === '') {
            throw ApiException::make(400, 'Açıklama yaz (ör. "ChatGPT Plus aboneliği").');
        }
        $status = $in->str('status', 'paid');
        if (! \in_array($status, self::STATUSES, true)) {
            throw ApiException::make(400, 'Geçersiz durum.');
        }
        $tags = array_values(array_unique(array_filter(array_map(
            fn ($t) => mb_substr(trim((string) $t), 0, 32), array_filter($in->arr('tags') ?? [], 'is_scalar')
        ), fn (string $t) => $t !== '')));
        $cents = (int) round($amount * 100);
        // Kayıt TCMB kuruyla tutulur. Bankadan çıkan TL farklıysa fark, ödeme anında 656 Kambiyo Zararları / 646 Kambiyo Kârları'na yazılır.
        // Kur hiç bilinmiyorsa (yalnızca TL tutarı yazıldıysa) kur o tutardan hesaplanır ve kur farkı oluşmaz.
        $paidCents = null;
        if ($deriveRate) {
            $tryCents = (int) round($paidTry * 100);
            $rate = $tryCents / $cents;
        } else {
            $tryCents = (int) round($cents * $rate);
            if ($paidTry > 0 && (int) round($paidTry * 100) !== $tryCents) {
                $paidCents = (int) round($paidTry * 100);
            }
        }

        return [
            'date' => $date, 'kind' => $kind, 'account_code' => $account->code, 'pay_code' => $pay->code,
            'amount' => $cents / 100, 'currency' => $currency, 'rate' => round($rate, 6),
            'amount_try' => $tryCents / 100, 'vat_rate' => $vat, 'vat_mode' => $vatMode,
            'paid_try' => $paidCents !== null ? $paidCents / 100 : null,
            'description' => mb_substr($description, 0, 300),
            'party' => mb_substr(trim($in->str('party')), 0, 120) ?: null,
            'project' => mb_substr(trim($in->str('project')), 0, 80) ?: null,
            'tags' => $tags ? json_encode(\array_slice($tags, 0, 12), JSON_UNESCAPED_UNICODE) : null,
            'status' => $status,
        ];
    }
}
