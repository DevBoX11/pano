<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Enums\Access;
use App\Enums\Module;
use App\Enums\Role;
use App\Exceptions\ApiException;
use App\Http\Actions\Action;
use App\Http\Actions\ActionTable;
use App\Http\Input;
use App\Models\Project;
use App\Models\User;
use App\Services\Auth\PanoGuard;
use App\Services\Auth\Reauth;
use App\Services\Projects\ProjectAccess;
use App\Services\Projects\ProjectContext;
use App\Services\Reports\ReportKeys;
use Illuminate\Contracts\Container\Container;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/**
 * API'nin tek giriş noktası: api.php?action=…
 *
 * İşlem adı routes/actions.php tablosunda aranır; kimlik, rol ve istek yöntemi burada bir kez denetlenir,
 * sonra ilgili denetleyici çağrılır. Böylece her denetleyici yalnızca kendi işini yapar.
 */
final class ApiDispatcher extends Controller
{
    public function __construct(private readonly Container $container) {}

    public function __invoke(Request $request): Response
    {
        // Her istek temiz başlar: önceki isteğin projesi taşınmaz (testlerde ve uzun yaşayan süreçlerde)
        $this->container->make(ProjectContext::class)->clear();
        $action = ActionTable::find((string) $request->query('action', ''));
        if ($action === null) {
            $this->fail(404, 'Bilinmeyen işlem.');
        }
        $bearer = ReportKeys::bearer($request);
        if ($action->bearer) {
            if (! $request->isMethod('POST')) {
                throw new ApiException(405, ['ok' => false, 'error' => 'Bu uç yalnızca POST kabul eder.']);
            }
            // Oturum yok sayılır: yalnızca rapor anahtarı geçer
            $key = $this->container->make(ReportKeys::class)->authenticate($bearer);
            $this->container->make(ProjectContext::class)->set((int) $key->project_id);
            $this->refuseIfFrozen((int) $key->project_id);

            return $this->container->call([$this->container->make($action->controller), $action->method], ['reportKey' => $key]);
        }
        if ($bearer !== null) {
            // Rapor anahtarı yalnızca report_add ve approval_add içindir; başka işlemde oturum yerine geçmez
            $this->fail(403, 'Rapor anahtarı bu işlemde kullanılamaz.');
        }

        $parameters = [];
        if ($action->role !== null) {
            $parameters['user'] = $this->authorize($action->role);
        }
        if ($action->postOnly && ! $request->isMethod('POST')) {
            throw new ApiException(405, ['ok' => false]);
        }
        if (! $action->global && isset($parameters['user'])) {
            $project = $this->projectFor($parameters['user'], $request);
            $this->container->make(ProjectContext::class)->set($project);
            if ($action->level !== null) {
                if ($action->level->atLeast(Access::Edit)) {
                    $this->refuseIfFrozen($project);
                }
                ProjectAccess::require($parameters['user'], $this->moduleOf($action, $request), $action->level);
            }
        }
        if ($action->reauth) {
            Reauth::require();
        }

        return $this->container->call([$this->container->make($action->controller), $action->method], $parameters);
    }

    /** İşlemin modülü; belge uçlarında istekteki belge numarası: 2 görev tahtası, diğerleri tasarım belgesi. */
    private function moduleOf(Action $action, Request $request): ?Module
    {
        if ($action->module !== 'doc') {
            return $action->module instanceof Module ? $action->module : null;
        }
        // Denetleyiciyle aynı kaynak: POST'ta gövde, GET'te adres (bkz. DocController); farklı kaynak yetkiyi atlatırdı
        $doc = $request->isMethod('POST') ? Input::json($request)->doc() : Input::query($request)->doc();

        return $doc === 2 ? Module::Tasks : Module::Gdd;
    }

    /** Dondurulmuş proje yalnızca okunur: yazan oturum ve rapor anahtarı 423 alır. */
    private function refuseIfFrozen(int $projectId): void
    {
        if (Project::query()->whereKey($projectId)->whereNotNull('disabled_at')->exists()) {
            $this->fail(423, 'Bu proje donduruldu; yalnızca okunabilir.');
        }
    }

    /** Oturumdaki proje (üyeyse) ya da kullanıcının ilk projesi; seçim oturuma yazılır. */
    private function projectFor(User $user, Request $request): int
    {
        $session = $request->hasSession() ? $request->session() : null;
        $preferred = $session?->get('project_id');
        $id = ProjectContext::forUser($user, is_numeric($preferred) ? (int) $preferred : null);
        if ($id === null) {
            $this->fail(403, 'Bir projeye üye değilsin. Yöneticiye başvur.');
        }
        if ($session !== null && (int) $preferred !== $id) {
            $session->put('project_id', $id);
        }

        return $id;
    }

    private function authorize(Role $needed): User
    {
        /** @var PanoGuard $guard */
        $guard = Auth::guard();
        $user = $guard->user();
        if (! $user instanceof User) {
            $this->fail(401, $guard->accountMissing() ? 'Hesap bulunamadı. Tekrar giriş yap.' : 'Giriş gerekli.');
        }
        if (! $user->role()->atLeast($needed)) {
            $this->fail(403, 'Bu işlem için sistem yöneticisi olman gerekiyor.');
        }

        return $user;
    }
}
