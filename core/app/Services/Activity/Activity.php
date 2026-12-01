<?php

declare(strict_types=1);

namespace App\Services\Activity;

use App\Enums\Access;
use App\Enums\Module;
use App\Models\Activity as Event;
use App\Models\ProjectMember;
use App\Models\User;
use App\Services\AiAccess\AiCaller;
use App\Services\Projects\ProjectAccess;
use App\Services\Projects\ProjectContext;
use App\Support\Dates;
use App\Support\Text;

/**
 * Proje bildirimleri (spec 7.10): yalnızca paneldeki zil. Etkin projeye yazar ve oradan okur.
 * Görünürlük: sahip her şeyi; üye modülü en az "görür" olanları ve ekip olaylarını; kimse kendi olayını görmez.
 */
final class Activity
{
    public const MERGE_SECONDS = 600;

    public const KEEP_DAYS = 90;

    public const TEAM = 'team';

    public function __construct(private readonly ProjectContext $context) {}

    /** Olay yazar ya da 10 dakika içindeki aynı olayı birleştirir. Bildirim yazılamazsa asıl iş bozulmaz. */
    public function record(string $module, string $verb, string $targetType, string|int|null $targetId, string $targetName, ?User $actor = null, ?string $actorName = null): void
    {
        try {
            $name = Text::limit((string) ($actorName ?? app(AiCaller::class)->label($actor ? ($actor->full_name ?: $actor->username) : 'Bilinmeyen')), 80);
            $target = Text::limit($targetName !== '' ? $targetName : '—', 160);
            $same = Event::query()->where('module', $module)->where('verb', $verb)->where('target_type', $targetType)
                ->where('target_id', $targetId === null ? null : (string) $targetId)
                ->where('updated_at', '>', Dates::ago(self::MERGE_SECONDS))
                ->when($actor !== null, fn ($q) => $q->where('actor_id', $actor->id), fn ($q) => $q->whereNull('actor_id')->where('actor_name', $name))
                ->orderByDesc('id')->first();
            if ($same !== null) {
                $same->forceFill(['count' => $same->count + 1, 'updated_at' => Dates::now(), 'target_name' => $target])->save();
            } else {
                Event::query()->create([
                    'actor_id' => $actor?->id, 'actor_name' => $name, 'module' => $module, 'verb' => $verb,
                    'target_type' => $targetType, 'target_id' => $targetId === null ? null : (string) $targetId,
                    'target_name' => $target, 'count' => 1, 'created_at' => Dates::now(), 'updated_at' => Dates::now(),
                ]);
            }
            if (random_int(1, 50) === 1) {
                $this->prune();
            }
        } catch (\Throwable $e) {
            report($e);
        }
    }

    /** 90 günden eski olaylar silinir (etkin proje). */
    public function prune(): void
    {
        Event::query()->where('updated_at', '<', Dates::ago(self::KEEP_DAYS * 86400))->delete();
    }

    /** @return array{items: list<array<string, mixed>>, unread: int} */
    public function feed(User $user, int $limit = 50): array
    {
        $modules = $this->visibleModules($user);
        $base = Event::query()->whereIn('module', $modules)
            ->where(fn ($q) => $q->whereNull('actor_id')->orWhere('actor_id', '!=', $user->id));
        $seen = ProjectMember::query()->where('project_id', $this->context->id())->where('user_id', $user->id)->value('seen_at');
        $unread = (clone $base)->when($seen !== null, fn ($q) => $q->where('updated_at', '>', $seen))->count();
        $items = $base->orderByDesc('updated_at')->orderByDesc('id')->limit($limit)->get()->map(fn (Event $e) => [
            'id' => (int) $e->id, 'actor' => $e->actor_name, 'module' => $e->module, 'verb' => $e->verb,
            'target_type' => $e->target_type, 'target_id' => $e->target_id, 'target_name' => $e->target_name,
            'count' => (int) $e->count, 'at' => Dates::iso($e->updated_at),
            'unread' => $seen === null || $e->updated_at > $seen,
        ])->all();

        return ['items' => $items, 'unread' => $unread];
    }

    public function seen(User $user): void
    {
        ProjectMember::query()->where('project_id', $this->context->id())->where('user_id', $user->id)->update(['seen_at' => Dates::now()]);
    }

    /** @return list<string> */
    private function visibleModules(User $user): array
    {
        $out = [self::TEAM];
        foreach (Module::cases() as $m) {
            if (ProjectAccess::can($user, $m, Access::View)) {
                $out[] = $m->value;
            }
        }

        return $out;
    }
}
