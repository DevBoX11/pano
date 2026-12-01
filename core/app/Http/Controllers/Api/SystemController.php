<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\User;
use App\Services\Audit\AuditLog;
use App\Services\Projects\ProjectContext;
use App\Services\System\SecurityAudit;
use App\Services\System\Upgrade;
use App\Services\Update\GitHubReleases;
use App\Services\Update\Updater;
use App\Support\AppName;
use Illuminate\Foundation\Application;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Sistem sayfası: sürüm bilgisi, güvenlik denetimi ve olay günlüğü (yalnızca yönetici). */
final class SystemController extends Controller
{
    public function __construct(private readonly AuditLog $audit, private readonly SecurityAudit $security) {}

    public function info(User $user, Updater $updater, GitHubReleases $github, Upgrade $upgrade): JsonResponse
    {
        $pending = session('upd');
        if ($pending !== null && ! is_file($updater->pendingFile())) {
            session()->forget('upd');
            $pending = null;
        }

        return $this->ok([
            'version' => config('pano.version'),
            'name' => AppName::get(),
            'schema' => $upgrade->schemaVersion(),
            'php' => PHP_VERSION,
            'framework' => 'Laravel '.Application::VERSION,
            'zip' => $updater->available(),
            'curl' => \function_exists('curl_init'),
            'backups' => $updater->backups(),
            'security' => $this->security->run($user),
            'pending' => $pending['summary'] ?? null,
            'github' => $github->status(),
        ]);
    }

    /** Panelin adı (giriş sayfası, menü, e-postalar, PDF'ler). */
    public function rename(Request $request, User $user): JsonResponse
    {
        $old = AppName::get();
        $name = AppName::set(Input::json($request)->str('name'));
        if ($name !== $old) {
            $this->audit->record('app_name_change', (int) $user->id, $old.' → '.$name);
        }

        return $this->ok(['name' => $name]);
    }

    public function fixSecurity(User $user): JsonResponse
    {
        $done = $this->security->fix();
        $this->audit->record('sec_fix', (int) $user->id, implode(', ', $done) ?: 'değişiklik yok');

        return $this->ok(['done' => $done, 'security' => $this->security->run($user)]);
    }

    /** Sistem olayları (projesiz): giriş, kullanıcılar, projeler, güncelleme. */
    public function logs(): JsonResponse
    {
        return $this->ok(['logs' => $this->audit->latest(100)]);
    }

    /** Etkin projenin olayları (proje sahibi). */
    public function projectLogs(ProjectContext $context): JsonResponse
    {
        return $this->ok(['logs' => $this->audit->latest(100, $context->id())]);
    }
}
