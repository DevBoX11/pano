<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\FinEntry;
use App\Models\FinLine;
use App\Services\Finance\Ledger;
use App\Support\PanoConfig;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;
use ZipArchive;

final class FinanceTest extends TestCase
{
    private const PDF = "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n";

    /** @return array<string, mixed> */
    private function expense(array $extra = []): array
    {
        return $extra + [
            'kind' => 'expense', 'date' => '2026-11-10', 'account_code' => '750.01', 'pay_code' => '102.01',
            'amount' => '20', 'currency' => 'USD', 'rate' => '34.25', 'vat_rate' => 0,
            'description' => 'ChatGPT Plus', 'party' => 'OpenAI', 'project' => 'Örnek oyun', 'tags' => ['yapay zekâ', 'abonelik', 'abonelik'], 'status' => 'paid',
        ];
    }

    /** @return array<string, array{0: float, 1: float}> hesap → [borç, alacak] */
    private function lines(int $entryId): array
    {
        return FinLine::query()->where('entry_id', $entryId)->get()->mapWithKeys(fn ($l) => [$l->account_code => [(float) $l->debit, (float) $l->credit]])->all();
    }

    public function test_chart_of_accounts_is_seeded_and_viewers_cannot_see_finance(): void
    {
        $this->signedIn('izleyici', 'viewer')->get('fin_load')->assertStatus(403);
        $r = $this->signedIn('ali', 'editor')->get('fin_load')->assertOk()->assertJsonPath('can_stamp', false);
        $codes = array_column($r->json('accounts'), 'code');
        foreach (['100', '102', '102.01', '320', '600', '601.02', '750.01', '770'] as $code) {
            $this->assertContains($code, $codes);
        }
        $this->assertSame([], $r->json('entries'));
    }

    public function test_foreign_currency_expense_creates_balanced_journal_in_lira(): void
    {
        $b = $this->signedIn('ali', 'editor');
        $e = $b->post('fin_entry_save', $this->expense())->assertOk()->json('entry');
        $this->assertSame(685.0, (float) $e['amount_try']);   // 20 USD × 34,25
        $this->assertSame(['yapay zekâ', 'abonelik'], $e['tags']);
        $this->assertSame(['750.01' => [685.0, 0.0], '102.01' => [0.0, 685.0]], $this->lines($e['id']));

        // KDV'li yurt içi gider: KDV 191'e ayrılır, toplam bankadan çıkar
        $v = $b->post('fin_entry_save', $this->expense(['amount' => '1200', 'currency' => 'TRY', 'vat_rate' => 20, 'account_code' => '770.01', 'description' => 'Hostinger']))->json('entry');
        $this->assertSame(['770.01' => [1000.0, 0.0], '191' => [200.0, 0.0], '102.01' => [0.0, 1200.0]], $this->lines($v['id']));

        // Bakiye: banka hesabından 1885 TL çıktı
        $bank = collect($b->get('fin_load')->json('accounts'))->firstWhere('code', '102.01');
        $this->assertSame(1885.0, (float) $bank['credit']);
        $this->assertSame(0.0, round((float) FinLine::query()->sum('debit') - (float) FinLine::query()->sum('credit'), 2));
    }

    public function test_status_moves_lines_between_payables_and_bank_and_cancel_removes_them(): void
    {
        $b = $this->signedIn('ali', 'editor');
        $id = $b->post('fin_entry_save', $this->expense(['status' => 'pending']))->json('entry.id');
        $this->assertSame(['750.01' => [685.0, 0.0], '320' => [0.0, 685.0]], $this->lines($id));
        $b->post('fin_entry_status', ['id' => $id, 'status' => 'paid'])->assertOk();
        $this->assertArrayHasKey('102.01', $this->lines($id));
        $b->post('fin_entry_status', ['id' => $id, 'status' => 'cancelled'])->assertOk();
        $this->assertSame([], $this->lines($id));
        $b->post('fin_entry_status', ['id' => $id, 'status' => 'kayıp'])->assertStatus(400);
    }

    public function test_income_with_vat_and_transfer(): void
    {
        $b = $this->signedIn('ali', 'editor');
        $inc = $b->post('fin_entry_save', ['kind' => 'income', 'date' => '2026-11-11', 'account_code' => '601.02', 'pay_code' => '127.01',
            'amount' => '118', 'currency' => 'TRY', 'vat_rate' => 20, 'description' => 'Oyun içi elmas paketi', 'status' => 'paid'])->assertOk()->json('entry.id');
        $this->assertSame(['127.01' => [118.0, 0.0], '601.02' => [0.0, 98.33], '391' => [0.0, 19.67]], $this->lines($inc));

        $pending = $b->post('fin_entry_save', ['kind' => 'income', 'date' => '2026-11-11', 'account_code' => '601.01', 'pay_code' => '102.01',
            'amount' => '50', 'currency' => 'EUR', 'rate' => '36.5', 'description' => 'Steam satışı', 'status' => 'pending'])->json('entry.id');
        $this->assertSame(['120' => [1825.0, 0.0], '601.01' => [0.0, 1825.0]], $this->lines($pending));

        $tr = $b->post('fin_entry_save', ['kind' => 'transfer', 'date' => '2026-11-12', 'account_code' => '102.01', 'pay_code' => '127.01',
            'amount' => '118', 'currency' => 'TRY', 'vat_rate' => 20, 'description' => 'Mağaza ödemesi bankaya geçti'])->json('entry.id');
        $this->assertSame(['102.01' => [118.0, 0.0], '127.01' => [0.0, 118.0]], $this->lines($tr)); // aktarımda KDV olmaz

        // Açılış bakiyesi: sermayeden bankaya; tersi (gider/gelir ödemesi sermayeden) olmaz
        $open = $b->post('fin_entry_save', ['kind' => 'transfer', 'date' => '2026-11-01', 'account_code' => '102.01', 'pay_code' => '500',
            'amount' => '50000', 'currency' => 'TRY', 'description' => 'Açılış bakiyesi'])->assertOk()->json('entry.id');
        $this->assertSame(['102.01' => [50000.0, 0.0], '500' => [0.0, 50000.0]], $this->lines($open));
        $b->post('fin_entry_save', $this->expense(['pay_code' => '500']))->assertStatus(400);
    }

    public function test_validation_messages(): void
    {
        $b = $this->signedIn('ali', 'editor');
        $b->post('fin_entry_save', $this->expense(['account_code' => '601.02']))->assertStatus(400)->assertJsonPath('error', 'Bir gider hesabı seç (ya da demirbaş, hak).');
        $b->post('fin_entry_save', $this->expense(['pay_code' => '750.02']))->assertStatus(400);
        $b->post('fin_entry_save', $this->expense(['rate' => '']))->assertStatus(400)->assertJsonPath('error', 'Döviz kurunu yaz (1 USD kaç TL?).');
        $b->post('fin_entry_save', $this->expense(['amount' => '-5']))->assertStatus(400);
        $b->post('fin_entry_save', $this->expense(['vat_rate' => 18]))->assertStatus(400);
        $b->post('fin_entry_save', $this->expense(['date' => '2026-02-30']))->assertStatus(400);
        $b->post('fin_entry_save', $this->expense(['description' => '  ']))->assertStatus(400);
        $b->post('fin_entry_save', ['kind' => 'transfer', 'date' => '2026-11-12', 'account_code' => '100', 'pay_code' => '100', 'amount' => 5, 'description' => 'x'])->assertStatus(400);
        $this->assertSame(0, FinEntry::query()->count());
    }

    public function test_approval_stamp_locks_entry_until_admin_removes_it(): void
    {
        $admin = $this->signedIn('yonetici', 'admin');
        $editor = $this->signedIn('ali', 'editor');
        $id = $editor->post('fin_entry_save', $this->expense())->json('entry.id');
        $editor->post('fin_stamp', ['id' => $id, 'on' => true])->assertStatus(403);
        $admin->post('fin_stamp', ['id' => $id, 'on' => true])->assertOk();
        $this->assertNotNull($admin->get('fin_load')->json('entries.0.stamped_at'));

        $editor->post('fin_entry_save', $this->expense(['id' => $id, 'amount' => '99']))->assertStatus(423);
        $editor->post('fin_entry_status', ['id' => $id, 'status' => 'cancelled'])->assertStatus(423);
        $editor->post('fin_entry_delete', ['id' => $id])->assertStatus(423);
        $editor->upload('fin_file_upload', ['entry' => $id], ['file' => UploadedFile::fake()->createWithContent('fatura.pdf', self::PDF)])->assertStatus(423);
        $admin->post('fin_entry_delete', ['id' => $id])->assertStatus(423); // yönetici de önce kilidi açmalı

        $admin->post('fin_stamp', ['id' => $id, 'on' => false])->assertOk();
        $editor->post('fin_entry_save', $this->expense(['id' => $id, 'amount' => '10']))->assertOk()->assertJsonPath('entry.amount_try', 342.5);
        $editor->post('fin_entry_delete', ['id' => $id])->assertOk();
        $this->assertSame(0, FinLine::query()->count());
    }

    public function test_receipts_are_attached_downloaded_and_deleted(): void
    {
        $b = $this->signedIn('ali', 'editor');
        $id = $b->post('fin_entry_save', $this->expense())->json('entry.id');
        $file = $b->upload('fin_file_upload', ['entry' => $id], ['file' => UploadedFile::fake()->createWithContent('OpenAI fatura.pdf', self::PDF)])
            ->assertOk()->json('file');
        $this->assertSame('OpenAI fatura.pdf', $file['name']);
        $this->assertSame('application/pdf', $file['mime']);
        $b->get('fin_file', ['id' => $file['id']])->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->assertFileExists(PanoConfig::root().'/finance/.htaccess'); // klasör dışarıya kapalı
        $this->signedIn('izleyici', 'viewer')->get('fin_file', ['id' => $file['id']])->assertStatus(403);

        $b->upload('fin_file_upload', ['entry' => $id], ['file' => UploadedFile::fake()->createWithContent('virus.pdf', 'MZ çalıştırılabilir')])->assertStatus(415);
        $b->post('fin_file_delete', ['id' => $file['id']])->assertOk();
        $b->get('fin_file', ['id' => $file['id']])->assertStatus(404);
    }

    public function test_accounts_can_be_added_but_core_accounts_are_protected(): void
    {
        $admin = $this->signedIn('yonetici', 'admin');
        $this->signedIn('ali', 'editor')->post('fin_account_save', ['code' => '750.05', 'name' => 'Ses'])->assertStatus(403);
        $admin->post('fin_account_save', ['code' => '750.05', 'name' => 'Ses ve müzik', 'icon' => 'music', 'type' => 'income'])->assertOk();
        $acc = collect($admin->get('fin_load')->json('accounts'))->firstWhere('code', '750.05');
        $this->assertSame('expense', $acc['type']); // alt hesap üst hesabın türünü alır
        $admin->post('fin_account_save', ['code' => '999.01', 'name' => 'Yetim'])->assertStatus(400);
        $admin->post('fin_account_save', ['code' => '77', 'name' => 'Kısa'])->assertStatus(400);
        $admin->post('fin_account_save', ['code' => '320', 'name' => 'Satıcılar', 'active' => false])->assertStatus(400);
        $admin->post('fin_account_save', ['code' => '770', 'name' => 'Genel giderler', 'active' => false])->assertOk();
        $admin->post('fin_account_delete', ['code' => '770.01'])->assertStatus(400); // planın kendi hesabı
        $admin->post('fin_account_delete', ['code' => '750.05'])->assertOk();
    }

    private static function tcmb(string $tarih, float $usdBuy, float $usdSell, float $eurBuy = 36.9, float $eurSell = 37.05): string
    {
        return '<?xml version="1.0" encoding="UTF-8"?><Tarih_Date Tarih="'.$tarih.'" Date="x" Bulten_No="2026/200">'
            ."<Currency CurrencyCode=\"USD\"><Unit>1</Unit><ForexBuying>{$usdBuy}</ForexBuying><ForexSelling>{$usdSell}</ForexSelling><BanknoteBuying>34.0</BanknoteBuying><BanknoteSelling>34.4</BanknoteSelling></Currency>"
            ."<Currency CurrencyCode=\"EUR\"><Unit>1</Unit><ForexBuying>{$eurBuy}</ForexBuying><ForexSelling>{$eurSell}</ForexSelling></Currency></Tarih_Date>";
    }

    public function test_rate_uses_buying_rate_skips_weekends_and_is_stored(): void
    {
        Http::fake([
            'www.tcmb.gov.tr/kurlar/202611/06112026.xml' => Http::response(self::tcmb('06.11.2026', 34.1, 34.25)),
            '*' => Http::response('', 404),
        ]);
        $b = $this->signedIn('ali', 'editor');
        // Pazar → cumartesi ve pazar için istek atılmaz, cumanın bülteni gelir; varsayılan döviz alış
        $b->get('fin_rate', ['cur' => 'USD', 'date' => '2026-11-08'])->assertOk()
            ->assertJsonPath('rate.rate', 34.1)->assertJsonPath('rate.buying', 34.1)->assertJsonPath('rate.selling', 34.25)
            ->assertJsonPath('rate.date', '2026-11-06')->assertJsonPath('rate.type', 'buying')->assertJsonPath('rate.bulletin', '2026/200');
        Http::assertSentCount(1);
        // İkinci soru ve aynı bültendeki EUR veritabanından gelir: TCMB'ye yeniden gidilmez
        $b->get('fin_rate', ['cur' => 'USD', 'date' => '2026-11-07'])->assertOk()->assertJsonPath('rate.rate', 34.1);
        $b->get('fin_rate', ['cur' => 'EUR', 'date' => '2026-11-06'])->assertOk()->assertJsonPath('rate.rate', 36.9);
        Http::assertSentCount(1);
        $b->get('fin_rate', ['cur' => 'GBP', 'date' => '2026-11-08'])->assertStatus(400);
    }

    public function test_holidays_are_remembered_and_settings_switch_to_selling_and_previous_day(): void
    {
        Http::fake([
            'www.tcmb.gov.tr/kurlar/202610/29102026.xml' => Http::response('', 404),   // 29 Ekim: tatil
            'www.tcmb.gov.tr/kurlar/202610/28102026.xml' => Http::response(self::tcmb('28.10.2026', 33.9, 34.0)),
            'www.tcmb.gov.tr/kurlar/202610/27102026.xml' => Http::response(self::tcmb('27.10.2026', 33.8, 33.95)),
            '*' => Http::response('', 404),
        ]);
        $admin = $this->signedIn('yonetici', 'admin');
        $admin->get('fin_rate', ['cur' => 'USD', 'date' => '2026-10-29'])->assertOk()->assertJsonPath('rate.date', '2026-10-28');
        Http::assertSentCount(2);
        $admin->get('fin_rate', ['cur' => 'USD', 'date' => '2026-10-29'])->assertOk();
        Http::assertSentCount(2); // tatil hatırlandı

        $this->signedIn('ali', 'editor')->post('fin_rate_settings', ['type' => 'selling', 'day' => 'prev'])->assertStatus(403);
        $admin->post('fin_rate_settings', ['type' => 'yanlış', 'day' => 'prev'])->assertStatus(400);
        $admin->post('fin_rate_settings', ['type' => 'selling', 'day' => 'prev'])->assertOk()->assertJsonPath('settings.type', 'selling');
        $this->assertSame(['type' => 'selling', 'day' => 'prev'], $admin->get('fin_load')->json('rate_settings'));
        // Önceki iş günü: 28 Ekim işlemine 27 Ekim bülteni, satış kuru
        $admin->get('fin_rate', ['cur' => 'USD', 'date' => '2026-10-28'])->assertOk()
            ->assertJsonPath('rate.date', '2026-10-27')->assertJsonPath('rate.rate', 33.95)->assertJsonPath('rate.day', 'prev');
    }

    public function test_rate_errors_and_mismatched_bulletin_dates(): void
    {
        Http::fake([
            // TCMB yanlış günün dosyasını dönerse kullanılmaz
            'www.tcmb.gov.tr/kurlar/202611/06112026.xml' => Http::response(self::tcmb('05.11.2026', 1, 1)),
            'www.tcmb.gov.tr/kurlar/202611/05112026.xml' => Http::response(self::tcmb('05.11.2026', 34.0, 34.2)),
            'www.tcmb.gov.tr/kurlar/202001/*' => Http::response('', 500),
            '*' => Http::response('', 404),
        ]);
        $b = $this->signedIn('ali', 'editor');
        $b->get('fin_rate', ['cur' => 'USD', 'date' => '2026-11-06'])->assertOk()->assertJsonPath('rate.date', '2026-11-05')->assertJsonPath('rate.rate', 34);
        $b->get('fin_rate', ['cur' => 'EUR', 'date' => '2020-01-07'])->assertStatus(502);
        $b->get('fin_rate', ['cur' => 'EUR', 'date' => 'dün'])->assertStatus(400);
        $latest = $b->get('fin_rates')->assertOk()->json('latest');
        $this->assertSame(34.0, (float) $latest['rates']['USD']['buying']); // ağ yoksa saklanan en yeni bülten
    }

    public function test_actual_lira_charged_by_bank_sets_the_rate(): void
    {
        $b = $this->signedIn('ali', 'editor');
        $e = $b->post('fin_entry_save', $this->expense(['rate' => '', 'amount_try' => '692,40']))->assertOk()->json('entry');
        $this->assertSame(692.4, (float) $e['amount_try']);
        $this->assertSame(34.62, (float) $e['rate']);
        $this->assertSame(['750.01' => [692.4, 0.0], '102.01' => [0.0, 692.4]], $this->lines($e['id']));
        // TL kaydında TL tutarı alanı yok sayılır
        $t = $b->post('fin_entry_save', $this->expense(['currency' => 'TRY', 'amount' => '100', 'amount_try' => '999']))->json('entry');
        $this->assertSame(100.0, (float) $t['amount_try']);
    }

    public function test_backup_carries_finance_and_restores_into_an_empty_ledger(): void
    {
        $b = $this->signedIn('yonetici', 'admin');
        $id = $b->post('fin_entry_save', $this->expense())->json('entry.id');
        $b->upload('fin_file_upload', ['entry' => $id], ['file' => UploadedFile::fake()->createWithContent('fatura.pdf', self::PDF)])->assertOk();
        $zipPath = $b->get('backup_download')->assertOk()->baseResponse->getFile()->getPathname();
        $copy = tempnam(sys_get_temp_dir(), 'fin');
        copy($zipPath, $copy);
        $zip = new ZipArchive;
        $zip->open($copy);
        $meta = json_decode($zip->getFromName('moganbox-yedek.json'), true);
        $this->assertCount(1, $meta['finance']['entries']);
        $this->assertCount(2, $meta['finance']['lines']);
        $this->assertSame(1, \count(array_filter(range(0, $zip->numFiles - 1), fn ($i) => str_starts_with((string) $zip->getNameIndex($i), 'finance/'))));
        $zip->close();

        // Kayıtlar doluyken finans yedeği yazılmaz (muhasebe kayıtları karışmasın)
        $restore = fn () => $b->upload('backup_restore', ['password' => self::PASSWORD], ['file' => new UploadedFile($copy, 'yedek.zip', 'application/zip', null, true)]);
        $restore()->assertOk()->assertJsonPath('finance', 0);

        // Finans boşken yedekteki kayıt, satırları ve belgesiyle geri gelir
        $b->post('fin_entry_delete', ['id' => $id])->assertOk();
        $this->assertSame(0, FinEntry::query()->count());
        $restore()->assertOk()->assertJsonPath('finance', 1);
        $e = $b->get('fin_load')->json('entries.0');
        $this->assertSame('ChatGPT Plus', $e['description']);
        $this->assertCount(1, $e['files']);
        $b->get('fin_file', ['id' => $e['files'][0]['id']])->assertOk();
        // Geri yüklenen kayıt yeni kimlik alır (başka projeye yüklense de çakışmasın)
        $this->assertSame(['750.01' => [685.0, 0.0], '102.01' => [0.0, 685.0]], $this->lines((int) $e['id']));
    }

    public function test_bank_difference_goes_to_exchange_gain_or_loss(): void
    {
        $b = $this->signedIn('ali', 'editor');
        // Gider: TCMB ile 685 TL, kart 692,40 TL çekti → 7,40 TL kambiyo zararı
        $e = $b->post('fin_entry_save', $this->expense(['paid_try' => '692,40']))->assertOk()->json('entry');
        $this->assertSame(685.0, (float) $e['amount_try']);
        $this->assertSame(692.4, (float) $e['paid_try']);
        $this->assertSame(['750.01' => [685.0, 0.0], '656' => [7.4, 0.0], '102.01' => [0.0, 692.4]], $this->lines($e['id']));
        // Gider: banka daha az çekti → kambiyo kârı
        $g = $b->post('fin_entry_save', $this->expense(['paid_try' => '680']))->json('entry.id');
        $this->assertSame(['750.01' => [685.0, 0.0], '102.01' => [0.0, 680.0], '646' => [0.0, 5.0]], $this->lines($g));
        // Bekleyen kayıtta kur farkı henüz doğmaz
        $p = $b->post('fin_entry_save', $this->expense(['paid_try' => '692,40', 'status' => 'pending']))->json('entry.id');
        $this->assertSame(['750.01' => [685.0, 0.0], '320' => [0.0, 685.0]], $this->lines($p));
        // Gelir: 50 EUR × 36,5 = 1825; bankaya 1810 girdi → 15 TL kambiyo zararı
        $i = $b->post('fin_entry_save', ['kind' => 'income', 'date' => '2026-11-11', 'account_code' => '601.01', 'pay_code' => '102.01',
            'amount' => '50', 'currency' => 'EUR', 'rate' => '36.5', 'paid_try' => '1810', 'description' => 'Steam ödemesi'])->assertOk()->json('entry.id');
        $this->assertSame(['102.01' => [1810.0, 0.0], '656' => [15.0, 0.0], '601.01' => [0.0, 1825.0]], $this->lines($i));
        // TL ile kur aynıysa fark yazılmaz
        $same = $b->post('fin_entry_save', $this->expense(['paid_try' => '685']))->json('entry');
        $this->assertNull($same['paid_try']);
    }

    public function test_reverse_charge_vat_for_foreign_services(): void
    {
        $b = $this->signedIn('ali', 'editor');
        // Yurt dışından hizmet: KDV fiyatın üstüne hesaplanır; 191 borç, 360 alacak (2 No.lu KDV)
        $e = $b->post('fin_entry_save', $this->expense(['vat_rate' => 20, 'vat_mode' => 'reverse']))->assertOk()->json('entry');
        $this->assertSame('reverse', $e['vat_mode']);
        $this->assertSame(['750.01' => [685.0, 0.0], '191' => [137.0, 0.0], '102.01' => [0.0, 685.0], '360' => [0.0, 137.0]], $this->lines($e['id']));
        // kur farkıyla birlikte
        $f = $b->post('fin_entry_save', $this->expense(['vat_rate' => 20, 'vat_mode' => 'reverse', 'paid_try' => '690']))->json('entry.id');
        $this->assertSame(['750.01' => [685.0, 0.0], '191' => [137.0, 0.0], '656' => [5.0, 0.0], '102.01' => [0.0, 690.0], '360' => [0.0, 137.0]], $this->lines($f));
        $b->post('fin_entry_save', $this->expense(['vat_rate' => 0, 'vat_mode' => 'reverse']))->assertStatus(400);
        $b->post('fin_entry_save', ['kind' => 'income', 'date' => '2026-11-11', 'account_code' => '601.02', 'pay_code' => '102.01',
            'amount' => '10', 'currency' => 'TRY', 'vat_rate' => 20, 'vat_mode' => 'reverse', 'description' => 'x'])->assertStatus(400);
    }

    public function test_fixed_assets_can_be_bought_with_vat(): void
    {
        $b = $this->signedIn('ali', 'editor');
        $id = $b->post('fin_entry_save', $this->expense(['account_code' => '255', 'amount' => '36000', 'currency' => 'TRY', 'vat_rate' => 20, 'description' => 'MacBook']))
            ->assertOk()->json('entry.id');
        $this->assertSame(['255' => [30000.0, 0.0], '191' => [6000.0, 0.0], '102.01' => [0.0, 36000.0]], $this->lines($id));
        $b->post('fin_entry_save', $this->expense(['account_code' => '260', 'amount' => '100', 'currency' => 'TRY']))->assertOk();
        $b->post('fin_entry_save', $this->expense(['account_code' => '100']))->assertStatus(400); // kasa gider hesabı değil
    }

    public function test_chart_follows_uniform_chart_of_accounts(): void
    {
        $acc = collect($this->signedIn('ali', 'editor')->get('fin_load')->json('accounts'))->keyBy('code');
        $this->assertSame('Mağaza alacakları', $acc['127.01']['name']);
        $this->assertSame('asset', $acc['127.01']['type']);
        $this->assertArrayNotHasKey('136.01', $acc->all());
        $this->assertSame('Hibe ve teşvikler', $acc['602.01']['name']);
        $this->assertSame('Haklar', $acc['260']['name']);
        $this->assertSame('income', $acc['649']['type']);
    }

    public function test_journal_lines_always_balance(): void
    {
        foreach (['expense', 'income', 'transfer'] as $kind) {
            foreach (['pending', 'paid'] as $status) {
                foreach ([0, 1, 10, 20] as $vat) {
                    foreach ([1, 99, 12345, 100001] as $cents) {
                        foreach ([['included', null], ['reverse', null], ['included', $cents + 37], ['reverse', max(1, $cents - 9)]] as [$mode, $paid]) {
                            if ($mode === 'reverse' && ($kind !== 'expense' || ! $vat)) {
                                continue;
                            }
                            $lines = Ledger::lines($kind, $status, '770.01', '102.01', $cents, $vat, $mode, $paid);
                            $this->assertSame(array_sum(array_column($lines, 1)), array_sum(array_column($lines, 2)), "$kind $status %$vat $cents $mode $paid");
                        }
                    }
                }
            }
        }
    }
}
