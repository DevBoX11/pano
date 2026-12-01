<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\User;
use App\Services\Audit\AuditLog;
use App\Services\Auth\Passwords;
use App\Services\Backup\DataBackup;
use App\Services\Backup\FullBackup;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Throwable;

/** Veri yedeği: bütün panoları, belgeleri ve görselleri indirme ve geri yükleme (yalnızca yönetici). */
final class BackupController extends Controller
{
    public function __construct(private readonly DataBackup $backup, private readonly AuditLog $audit) {}

    /** Tam yedek: bütün projeler, her biri ayrı zip (sistem yöneticisi). */
    public function full(User $user, FullBackup $full): BinaryFileResponse
    {
        @set_time_limit(600);
        try {
            $file = $full->build();
        } catch (Throwable $e) {
            $this->fail(500, $e->getMessage());
        }
        $this->audit->record('full_backup_download', (int) $user->id);

        return response()->download($file, 'panel-tam-yedek-'.gmdate('Ymd-His').'.zip', ['Content-Type' => 'application/zip'])->deleteFileAfterSend();
    }

    public function download(User $user): BinaryFileResponse
    {
        @set_time_limit(180);
        try {
            $file = $this->backup->build();
        } catch (Throwable $e) {
            $this->fail(500, $e->getMessage());
        }
        $this->audit->record('backup_download', (int) $user->id);

        return response()->download($file, 'panel-yedek-'.gmdate('Ymd-His').'.zip', ['Content-Type' => 'application/zip'])->deleteFileAfterSend();
    }

    public function restore(Request $request, User $user, Passwords $passwords): JsonResponse
    {
        $passwords->confirm($user, Input::form($request)->str('password'));
        $file = $request->file('file');
        if ($file === null || ! $file->isValid()) {
            $this->fail(400, 'Yedek dosyası yüklenemedi.');
        }
        @set_time_limit(180);
        try {
            $result = $this->backup->restore($file->getPathname(), (int) $user->id);
        } catch (Throwable $e) {
            $this->fail(400, $e->getMessage());
        }
        $this->audit->record('backup_restore', (int) $user->id, "{$result['boards']} pano, {$result['docs']} belge, {$result['images']} görsel, {$result['finance']} finans kaydı");

        return $this->ok($result);
    }
}
