<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\ReportKey;
use App\Models\User;
use App\Services\Activity\Activity;
use App\Services\Audit\AuditLog;
use App\Services\Reports\Approvals;
use App\Services\Reports\ReportFiles;
use App\Services\Reports\ReportKeys;
use App\Services\Reports\Reports;
use App\Support\Throttle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/**
 * Raporlar: rapor aracının gönderdiği günlük PDF raporlar ve onaylı değişiklikler.
 * report_add ve approval_add rapor anahtarıyla, diğerleri oturumla çağrılır (bkz. routes/actions.php).
 */
final class ReportController extends Controller
{
    public function __construct(
        private readonly Reports $reports,
        private readonly Approvals $approvals,
        private readonly ReportKeys $keys,
        private readonly AuditLog $audit,
    ) {}

    /* ---------- Program (rapor anahtarıyla) ---------- */

    public function add(Request $request, ReportKey $reportKey): JsonResponse
    {
        Throttle::hit('report-add:'.$reportKey->id, 60, 3600, 'Bu anahtarla bir saatte çok fazla rapor yüklendi. Biraz sonra tekrar dene.');
        // Gövde sunucunun post_max_size sınırını aşarsa PHP form alanlarını ve dosyayı hiç vermez: açıkça söyle
        $length = (int) $request->server('CONTENT_LENGTH', 0);
        $postMax = ReportFiles::bytes((string) ini_get('post_max_size'));
        if ($postMax > 0 && $length > $postMax) {
            $this->fail(413, 'İstek sunucunun yükleme sınırını aştı. '.ReportFiles::serverLimitMessage());
        }
        $in = Input::form($request);
        $date = Reports::date($in->str('date'));
        $topics = Reports::topics($in->str('topics'));
        $file = $request->file('file');
        $result = $this->reports->add(\is_array($file) ? null : $file, $date, $in->str('title'), $topics, (int) $reportKey->id);
        $report = $result['report'];
        $this->audit->record('report_add', null, $reportKey->name.' · '.$date.' · s'.$report->version.($result['replaced'] ? ' (önceki sürüm saklandı)' : ''));
        app(Activity::class)->record('reports', $result['replaced'] ? 'report_version' : 'report_added', 'report', (int) $report->id, $date, null, (string) $reportKey->name);

        return $this->ok([
            'id' => (int) $report->id,
            'url' => $request->getSchemeAndHttpHost().$request->getBasePath().'/api.php?action=report_file&id='.$report->id,
            'version' => (int) $report->version,
            'replaced' => $result['replaced'],
        ]);
    }

    public function approvalAdd(Request $request, ReportKey $reportKey): JsonResponse
    {
        $in = Input::json($request);
        if ($in->all() === []) {
            $this->fail(400, 'Gövde JSON olmalı: {"date","topic","summary","commit","key"}.');
        }
        $result = $this->approvals->add($in->all(), (int) $reportKey->id);
        if (! $result['duplicate']) {
            $this->audit->record('approval_add', null, $reportKey->name.' · '.$result['date'].' · '.$result['topic']);
            app(Activity::class)->record('reports', 'approval_added', 'approval', (int) $result['id'], (string) $result['topic'], null, (string) $reportKey->name);
        }

        return $this->ok(['id' => $result['id']] + ($result['duplicate'] ? ['duplicate' => true] : []));
    }

    /* ---------- Panel (oturumla) ---------- */

    public function index(): JsonResponse
    {
        return $this->ok(['reports' => $this->reports->list()]);
    }

    public function approvals(Request $request): JsonResponse
    {
        $q = Input::query($request);

        return $this->ok($this->approvals->list($q->str('from'), $q->str('to'), mb_substr($q->str('topic'), 0, 60)));
    }

    public function file(Request $request): BinaryFileResponse
    {
        $q = Input::query($request);
        $file = $this->reports->file($q->int('id'), $q->int('v'));
        $response = response()->file($file['path'], [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => ($q->flag('download') ? 'attachment' : 'inline').'; filename="'.$file['name'].'"',
        ]);
        $response->setPrivate();

        return $response;
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        $day = $this->reports->delete(Input::json($request)->int('id'));
        $this->audit->record('report_delete', (int) $user->id, $day);
        app(Activity::class)->record('reports', 'deleted', 'report', null, $day, $user);

        return $this->ok(['reports' => $this->reports->list()]);
    }

    public function approvalDelete(Request $request, User $user): JsonResponse
    {
        $row = $this->approvals->delete(Input::json($request)->int('id'));
        $this->audit->record('approval_delete', (int) $user->id, substr((string) $row->approval_date, 0, 10).' · '.$row->topic);

        return $this->ok();
    }

    /* ---------- Rapor anahtarları (yönetici) ---------- */

    public function keys(): JsonResponse
    {
        return $this->ok(['keys' => $this->keys->list(), 'max' => ReportFiles::MAX, 'server_limit' => ReportFiles::serverLimit()]);
    }

    public function keyCreate(Request $request, User $user): JsonResponse
    {
        $created = $this->keys->create(Input::json($request)->str('name'), (int) $user->id);

        return $this->ok(['key' => $created['key'], 'keys' => $this->keys->list()]);
    }

    public function keyRevoke(Request $request, User $user): JsonResponse
    {
        $this->keys->revoke(Input::json($request)->int('id'), (int) $user->id);

        return $this->ok(['keys' => $this->keys->list()]);
    }
}
