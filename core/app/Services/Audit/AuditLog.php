<?php

declare(strict_types=1);

namespace App\Services\Audit;

use App\Models\AuditEntry;
use App\Services\AiAccess\AiCaller;
use App\Services\Projects\ProjectContext;
use App\Support\Dates;
use App\Support\Text;

/** Olay günlüğü: girişler, hatalı denemeler, ayar değişiklikleri, güncellemeler. */
final class AuditLog
{
    public function record(string $event, ?int $userId = null, string $detail = ''): void
    {
        $request = request();
        $context = app(ProjectContext::class);
        AuditEntry::query()->insert([
            'project_id' => $context->has() ? $context->id() : null, // boş: sistem olayı (giriş, kullanıcılar, güncelleme)
            'created_at' => Dates::now(),
            'user_id' => $userId,
            'event' => $event,
            'ip' => substr((string) $request->ip(), 0, 45),
            'user_agent' => Text::limit((string) $request->userAgent(), 255),
            'detail' => Text::limit(($client = app(AiCaller::class)->client()) !== null ? trim($detail.' · '.$client.' ile', ' ·') : $detail, 255),
        ]);
    }

    /** Bu olay, bu kullanıcı için son $seconds saniyede yazıldı mı? (Sık tekrarlanan olayları özetlemek için.) */
    public function recently(string $event, int $userId, int $seconds): bool
    {
        return AuditEntry::query()->where('event', $event)->where('user_id', $userId)
            ->where('created_at', '>', Dates::ago($seconds))->exists();
    }

    /** @return list<array<string, mixed>> Son olaylar, en yenisi başta */
    /** Son olaylar: $project null ise yalnızca sistem olayları (projesiz), değilse o projenin olayları. */
    public function latest(int $limit = 100, ?int $project = null): array
    {
        return AuditEntry::query()
            ->leftJoin('pano_users as u', 'u.id', '=', 'pano_logs.user_id')
            ->when($project === null, fn ($q) => $q->whereNull('pano_logs.project_id'), fn ($q) => $q->where('pano_logs.project_id', $project))
            ->orderByDesc('pano_logs.id')->limit($limit)
            ->get(['pano_logs.created_at', 'pano_logs.event', 'pano_logs.ip', 'pano_logs.user_agent', 'pano_logs.detail', 'u.username'])
            ->map(fn (AuditEntry $row) => [
                'created_at' => Dates::iso($row->created_at),
                'event' => $row->event,
                'ip' => $row->ip,
                'user_agent' => $row->user_agent,
                'detail' => $row->detail,
                'username' => $row->username,
            ])->all();
    }
}
