<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Exceptions\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\User;
use App\Services\Audit\AuditLog;
use App\Services\Auth\Passwords;
use App\Services\Images\ImageStore;
use App\Services\System\Upgrade;
use App\Services\Update\GitHubReleases;
use App\Services\Update\Updater;
use App\Support\Text;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Throwable;

/**
 * Panel güncellemesi (yalnızca yönetici): GitHub bağlantısı, paketin indirilmesi ya da yüklenmesi,
 * uygulanması ve önceki sürüme dönüş. Paket önce "bekleyen güncelleme" olur; özeti gösterilir,
 * kullanıcı şifresiyle onaylayınca uygulanır.
 */
final class UpdateController extends Controller
{
    private const NO_ZIP = 'Sunucuda zip eklentisi kapalı.';

    public function __construct(
        private readonly Updater $updater,
        private readonly GitHubReleases $github,
        private readonly AuditLog $audit,
        private readonly Passwords $passwords,
    ) {}

    /* ---------- GitHub bağlantısı ---------- */

    public function connect(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $this->passwords->confirm($user, $in->str('password'));
        $repo = GitHubReleases::normalizeRepo($in->str('repo'));
        $token = trim($in->str('token'));
        if (! GitHubReleases::validRepo($repo)) {
            $this->fail(400, 'Depo adı "kullanıcı/depo" biçiminde olmalı, örneğin kullanici/panel.');
        }
        if (! GitHubReleases::validToken($token)) {
            $this->fail(400, 'Bu bir GitHub tokenına benzemiyor. github_pat_ ile başlayan tokenı eksiksiz yapıştır.');
        }
        try {
            $code = $this->github->connect($repo, $token);
        } catch (Throwable $e) {
            $this->fail(502, $e->getMessage());
        }
        if ($code !== 200) {
            $this->fail(400, GitHubReleases::explain($code));
        }
        $this->audit->record('gh_connect', (int) $user->id, $repo);
        try {
            $check = $this->github->check(useCache: false);
        } catch (Throwable) {
            $check = null;
        }

        return $this->ok(['check' => $check]);
    }

    public function disconnect(Request $request, User $user): JsonResponse
    {
        $this->passwords->confirm($user, Input::json($request)->str('password'));
        $this->github->disconnect();
        $this->audit->record('gh_disconnect', (int) $user->id);

        return $this->ok();
    }

    /** Yeni sürüm var mı? "auto" ile gelen (sayfa açılışındaki) denetim sessizdir: hata olursa da 200 döner. */
    public function check(Request $request): JsonResponse
    {
        $auto = Input::json($request)->flag('auto');
        if ($this->github->settings() === null) {
            return $this->ok(['check' => null]);
        }
        try {
            return $this->ok(['check' => $this->github->check(useCache: $auto)]);
        } catch (Throwable $e) {
            if ($auto) {
                return $this->ok(['check' => null, 'error' => $e->getMessage()]);
            }
            $this->fail(502, $e->getMessage(), ['check' => null]);
        }
    }

    /* ---------- bekleyen güncelleme ---------- */

    public function download(ImageStore $uploads): JsonResponse
    {
        $this->requireZip();
        @set_time_limit(180);
        try {
            $latest = $this->github->check(useCache: true);
            if (empty($latest['asset_id'])) {
                $this->fail(404, 'Son yayında panel zip dosyası yok.');
            }
            if (! $uploads->ensureDirectory()) {
                $this->fail(500, 'uploads klasörüne yazılamıyor.');
            }
            $this->github->download((int) $latest['asset_id'], $this->updater->pendingFile());

            return $this->stage();
        } catch (ApiException $e) {
            throw $e;
        } catch (Throwable $e) {
            $this->fail(502, $e->getMessage());
        }
    }

    public function upload(Request $request, ImageStore $uploads): JsonResponse
    {
        if (! $this->updater->available()) {
            $this->fail(500, self::NO_ZIP.' hPanel > PHP Yapılandırması > PHP Eklentileri bölümünden "zip" eklentisini aç.');
        }
        @set_time_limit(180);
        $file = $request->file('file');
        if ($file === null || ! $file->isValid()) {
            $this->fail(400, 'Dosya yüklenemedi. Dosya çok büyükse sunucunun yükleme sınırını aşmış olabilir.');
        }
        if (! $uploads->ensureDirectory()) {
            $this->fail(500, 'uploads klasörüne yazılamıyor.');
        }
        try {
            $file->move(\dirname($this->updater->pendingFile()), basename($this->updater->pendingFile()));
        } catch (Throwable) {
            $this->fail(500, 'Dosya kaydedilemedi.');
        }
        try {
            return $this->stage();
        } catch (Throwable $e) {
            $this->fail(400, $e->getMessage());
        }
    }

    public function cancel(): JsonResponse
    {
        $this->updater->discardPending();
        session()->forget('upd');

        return $this->ok();
    }

    /* ---------- uygulama ve geri dönüş ---------- */

    public function apply(Request $request, User $user): JsonResponse
    {
        $this->requireZip();
        $this->passwords->confirm($user, Input::json($request)->str('password'));
        $pending = session('upd');
        $file = $this->updater->pendingFile();
        if (! \is_array($pending) || ! is_file($file) || ! hash_equals((string) ($pending['sha'] ?? ''), (string) hash_file('sha256', $file))) {
            session()->forget('upd');
            $this->fail(409, 'Bekleyen güncelleme bulunamadı. Zip dosyasını tekrar yükle.');
        }
        try {
            $result = $this->updater->apply($file);
        } catch (Throwable $e) {
            $this->fail(500, 'Güncelleme yapılamadı: '.Text::limit($e->getMessage(), 200));
        }
        $this->updater->discardPending();
        session()->forget('upd');

        return $this->finished('update', $user, $result);
    }

    public function rollback(Request $request, User $user): JsonResponse
    {
        $this->requireZip();
        $in = Input::json($request);
        $this->passwords->confirm($user, $in->str('password'));
        try {
            $result = $this->updater->rollback($in->str('name'));
        } catch (Throwable $e) {
            $this->fail(500, 'Geri dönülemedi: '.Text::limit($e->getMessage(), 200));
        }
        if ($result === null) {
            $this->fail(404, 'Yedek bulunamadı.');
        }

        return $this->finished('rollback', $user, $result);
    }

    /** Bekleyen paketi doğrular; özetini ve özet değerini (uygularken aynı dosya olduğunu görmek için) oturuma yazar. */
    private function stage(): JsonResponse
    {
        $pending = $this->updater->inspectPending();
        session(['upd' => $pending]);

        return $this->ok(['pending' => $pending['summary']]);
    }

    /** @param array{version: string, files: int, backup: string} $result */
    private function finished(string $event, User $user, array $result): JsonResponse
    {
        app(Upgrade::class)->forget(); // yeni sürümün ilk açılış işleri (göçler, temizlik) bir sonraki istekte çalışsın
        $this->audit->record($event, (int) $user->id, 'v'.config('pano.version').' → v'.$result['version']);

        return $this->ok($result);
    }

    private function requireZip(): void
    {
        if (! $this->updater->available()) {
            $this->fail(500, self::NO_ZIP);
        }
    }
}
