<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\FinAccount;
use App\Models\FinEntry;
use App\Models\FinFile;
use App\Models\FinLine;
use App\Models\User;
use App\Services\Activity\Activity;
use App\Services\Audit\AuditLog;
use App\Services\Finance\ChartOfAccounts;
use App\Services\Finance\FileStore;
use App\Services\Finance\Ledger;
use App\Services\Finance\Rates;
use App\Services\Projects\ProjectAccess;
use App\Support\Throttle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/**
 * Finans: gelir, gider ve aktarım kayıtları, hesap planı, onay damgası ve belgeler.
 * Düzenleyiciler kayıt girer ve düzenler; onay damgası (kilit) ve hesap planı yöneticinin işidir.
 */
final class FinanceController extends Controller
{
    public function __construct(private readonly Ledger $ledger, private readonly FileStore $files, private readonly AuditLog $audit) {}

    /** Sayfanın ihtiyacı olan her şey tek seferde: hesaplar ve bakiyeleri, kayıtlar, kullanıcı adları. */
    public function index(User $user, Rates $rates): JsonResponse
    {
        $balances = $this->ledger->balances();
        $accounts = array_values(array_map(fn (FinAccount $a) => [
            'code' => $a->code, 'name' => $a->name, 'type' => $a->type, 'icon' => $a->icon, 'note' => $a->note,
            'active' => (bool) $a->active, 'system' => (bool) $a->system,
            'debit' => $balances[$a->code]['debit'] ?? 0, 'credit' => $balances[$a->code]['credit'] ?? 0,
        ], $this->ledger->accounts()));
        $files = FinFile::query()->orderBy('id')->get()->groupBy('entry_id');
        $entries = FinEntry::query()->orderByDesc('date')->orderByDesc('id')->get()
            ->map(fn (FinEntry $e) => $this->entry($e, $files[$e->id] ?? collect()))->all();
        $names = User::query()->get(['id', 'username', 'full_name'])->mapWithKeys(fn (User $u) => [(string) $u->id => $u->full_name ?: $u->username])->all();

        return $this->ok([
            'accounts' => $accounts, 'entries' => $entries, 'users' => (object) $names,
            'can_stamp' => ProjectAccess::isOwner($user),
            'rate_settings' => $rates->settings(),
        ]);
    }

    public function save(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $new = $in->int('id') <= 0;
        $entry = $this->ledger->save($in, (int) $user->id);
        $this->audit->record($new ? 'fin_add' : 'fin_edit', (int) $user->id, $this->label($entry));
        app(Activity::class)->record('finance', $new ? 'created' : 'edited', 'entry', (int) $entry->id, (string) $entry->description, $user);

        return $this->ok(['entry' => $this->entry($entry->refresh(), FinFile::query()->where('entry_id', $entry->id)->get())]);
    }

    public function status(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $entry = $this->ledger->find($in->int('id'));
        $this->ledger->setStatus($entry, $in->str('status'), (int) $user->id);
        $this->audit->record('fin_status', (int) $user->id, $this->label($entry).' · '.$entry->status);

        return $this->ok();
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        $entry = $this->ledger->find(Input::json($request)->int('id'));
        $label = $this->label($entry);
        $this->ledger->delete($entry, $this->files);
        $this->audit->record('fin_delete', (int) $user->id, $label);
        app(Activity::class)->record('finance', 'deleted', 'entry', null, $label, $user);

        return $this->ok();
    }

    /** Onay damgası (yönetici). on=true kilitler, on=false kilidi açar. */
    public function stamp(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $entry = $this->ledger->find($in->int('id'));
        $this->ledger->stamp($entry, $in->flag('on'), (int) $user->id);
        $this->audit->record($in->flag('on') ? 'fin_stamp' : 'fin_unstamp', (int) $user->id, $this->label($entry));

        return $this->ok();
    }

    public function upload(Request $request, User $user): JsonResponse
    {
        Throttle::hit('fin-upload:'.$user->id, 60, 600, 'Çok fazla belge yüklendi. Birkaç dakika sonra tekrar dene.');
        $entry = $this->ledger->find(Input::form($request)->int('entry'));
        $this->ledger->assertUnlocked($entry);
        $file = $this->files->store($request->file('file'), (int) $entry->id, (int) $user->id);
        $this->audit->record('fin_file', (int) $user->id, $this->label($entry).' · '.$file->original);
        app(Activity::class)->record('finance', 'file_added', 'entry', (int) $entry->id, (string) $entry->description, $user);

        return $this->ok(['file' => $this->fileJson($file)]);
    }

    public function download(Request $request): BinaryFileResponse
    {
        $file = FinFile::query()->find(Input::query($request)->int('id'));
        $path = $file ? $this->files->path($file) : null;
        if ($path === null) {
            $this->fail(404, 'Belge bulunamadı.');
        }
        $response = response()->file($path, [
            'Content-Type' => $file->mime,
            'Content-Disposition' => 'inline; filename*=UTF-8\'\''.rawurlencode((string) $file->original),
        ]);
        $response->setPrivate();

        return $response;
    }

    public function deleteFile(Request $request, User $user): JsonResponse
    {
        $file = FinFile::query()->find(Input::json($request)->int('id')) ?? $this->fail(404, 'Belge bulunamadı.');
        $entry = $this->ledger->find((int) $file->entry_id);
        $this->ledger->assertUnlocked($entry);
        $this->files->remove($file);
        $this->audit->record('fin_file_delete', (int) $user->id, $this->label($entry).' · '.$file->original);
        app(Activity::class)->record('finance', 'file_deleted', 'entry', (int) $entry->id, (string) $entry->description, $user);

        return $this->ok();
    }

    /** Hesap ekle ya da düzenle (yönetici). Var olan hesabın kodu ve türü değişmez. */
    public function saveAccount(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $code = trim($in->str('code'));
        $name = mb_substr(trim($in->str('name')), 0, 80);
        if ($name === '') {
            $this->fail(400, 'Hesap adı yaz.');
        }
        $fields = [
            'name' => $name,
            'icon' => preg_match('/^[a-z]{2,20}$/', $in->str('icon')) ? $in->str('icon') : null,
            'note' => mb_substr(trim($in->str('note')), 0, 200) ?: null,
        ];
        $this->ledger->ensureChart();
        $account = FinAccount::query()->where('code', $code)->first();
        if ($account !== null) {
            $active = ! $in->has('active') || $in->flag('active');
            if (! $active && \in_array($code, [ChartOfAccounts::PAYABLE, ChartOfAccounts::RECEIVABLE, ChartOfAccounts::VAT_IN, ChartOfAccounts::VAT_OUT], true)) {
                $this->fail(400, 'Bu hesap otomatik kayıtlarda kullanılıyor, kapatılamaz.');
            }
            $account->forceFill($fields + ['active' => $active])->save();
            $this->audit->record('fin_account', (int) $user->id, $code.' '.$name);

            return $this->ok();
        }
        if (! ChartOfAccounts::validCode($code)) {
            $this->fail(400, 'Hesap kodu 3 haneli olmalı; alt hesaplar noktayla ayrılır (ör. 770.05).');
        }
        $type = $in->str('type');
        $parent = ChartOfAccounts::parent($code);
        if ($parent !== null) {
            $up = FinAccount::query()->where('code', $parent)->first() ?? $this->fail(400, "Önce üst hesap ({$parent}) olmalı.");
            $type = (string) $up->type; // alt hesap üst hesabın türündedir
        }
        if (! \in_array($type, ChartOfAccounts::TYPES, true)) {
            $this->fail(400, 'Hesap türünü seç.');
        }
        FinAccount::query()->create($fields + ['code' => $code, 'type' => $type, 'active' => true, 'system' => false]);
        $this->audit->record('fin_account', (int) $user->id, $code.' '.$name.' · eklendi');

        return $this->ok();
    }

    /** Yalnızca sonradan eklenmiş, hiç kullanılmamış ve alt hesabı olmayan hesap silinir. */
    public function deleteAccount(Request $request, User $user): JsonResponse
    {
        $code = Input::json($request)->str('code');
        $account = FinAccount::query()->where('code', $code)->first() ?? $this->fail(404, 'Hesap bulunamadı.');
        if ($account->system) {
            $this->fail(400, 'Hesap planının kendi hesapları silinmez; istersen kapatabilirsin.');
        }
        $used = FinEntry::query()->where('account_code', $code)->orWhere('pay_code', $code)->exists() || FinLine::query()->where('account_code', $code)->exists();
        if ($used) {
            $this->fail(400, 'Bu hesapta kayıt var, silinemez. Kapatabilirsin.');
        }
        if (FinAccount::query()->where('code', 'like', $code.'.%')->exists()) {
            $this->fail(400, 'Önce alt hesapları sil.');
        }
        $account->delete();
        $this->audit->record('fin_account', (int) $user->id, $code.' · silindi');

        return $this->ok();
    }

    /** İşlem günü için önerilen TCMB kuru (ayara göre alış/satış, aynı gün/önceki iş günü). */
    public function rate(Request $request, Rates $rates): JsonResponse
    {
        $in = Input::query($request);

        return $this->ok(['rate' => $rates->forDate(strtoupper($in->str('cur')), $in->str('date'))]);
    }

    /** Son TCMB bülteni (sayfanın üstündeki kur şeridi). */
    public function latestRates(Rates $rates): JsonResponse
    {
        return $this->ok(['latest' => $rates->latest()]);
    }

    /** Kur ayarı (yönetici): hangi kur türü ve hangi günün bülteni. */
    public function rateSettings(Request $request, User $user, Rates $rates): JsonResponse
    {
        $in = Input::json($request);
        $rates->saveSettings($in->str('type'), $in->str('day'));
        $this->audit->record('fin_rate_settings', (int) $user->id, Rates::TYPES[$in->str('type')].', '.Rates::DAYS[$in->str('day')]);

        return $this->ok(['settings' => $rates->settings()]);
    }

    /** @return array<string, mixed> */
    private function entry(FinEntry $e, iterable $files): array
    {
        $list = [];
        foreach ($files as $f) {
            $list[] = $this->fileJson($f);
        }

        return [
            'id' => (int) $e->id, 'date' => substr((string) $e->date, 0, 10), 'kind' => $e->kind,
            'account_code' => $e->account_code, 'pay_code' => $e->pay_code,
            'amount' => round((float) $e->amount, 2), 'currency' => $e->currency, 'rate' => (float) $e->rate,
            'amount_try' => round((float) $e->amount_try, 2), 'vat_rate' => (float) $e->vat_rate,
            'vat_mode' => $e->vat_mode ?: 'included', 'paid_try' => $e->paid_try !== null ? round((float) $e->paid_try, 2) : null,
            'description' => $e->description, 'party' => $e->party, 'project' => $e->project,
            'tags' => json_decode((string) $e->tags, true) ?: [], 'status' => $e->status,
            'stamped_by' => $e->stamped_by ? (int) $e->stamped_by : null, 'stamped_at' => $e->stamped_at ? (string) $e->stamped_at : null,
            'created_by' => $e->created_by ? (int) $e->created_by : null, 'created_at' => (string) $e->created_at,
            'updated_by' => $e->updated_by ? (int) $e->updated_by : null, 'updated_at' => (string) $e->updated_at,
            'files' => $list,
        ];
    }

    /** @return array<string, mixed> */
    private function fileJson(FinFile $f): array
    {
        return ['id' => (int) $f->id, 'name' => $f->original, 'mime' => $f->mime, 'size' => (int) $f->size];
    }

    private function label(FinEntry $e): string
    {
        return '#'.$e->id.' '.$e->date.' '.$e->amount.' '.$e->currency.' · '.mb_substr((string) $e->description, 0, 60);
    }
}
