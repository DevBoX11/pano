<?php

declare(strict_types=1);

namespace App\Services\Projects;

use App\Models\ProjectMember;
use App\Models\User;

/**
 * İstek başına etkin proje. Projeye ait her sorgu bu projeyle sınırlanır (bkz. BelongsToProject).
 * Bağlam yoksa id() istisna atar: hiçbir sorgu sessizce bütün projelere ya da 1. projeye düşmez.
 */
final class ProjectContext
{
    private ?int $id = null;

    public function set(int $projectId): void
    {
        $this->id = $projectId > 0 ? $projectId : throw new NoProjectContext;
    }

    public function id(): int
    {
        return $this->id ?? throw new NoProjectContext;
    }

    /**
     * Kullanıcının çalışacağı proje: tercih edilen (oturumdaki) proje üyesi olduğu bir projeyse o,
     * değilse en eski üyeliği. Hiç üyeliği yoksa null.
     */
    public static function forUser(User $user, ?int $preferred): ?int
    {
        $ids = ProjectMember::query()->where('user_id', $user->id)->orderBy('project_id')->pluck('project_id')->map(fn ($v) => (int) $v)->all();
        if ($preferred !== null && \in_array($preferred, $ids, true)) {
            return $preferred;
        }

        return $ids[0] ?? null;
    }

    public function has(): bool
    {
        return $this->id !== null;
    }

    public function clear(): void
    {
        $this->id = null;
    }

    /**
     * Geçici bağlamla çalıştırır, bitince önceki bağlamı geri koyar.
     *
     * @template T
     *
     * @param  callable(): T  $fn
     * @return T
     */
    public function run(int $projectId, callable $fn): mixed
    {
        $previous = $this->id;
        $this->set($projectId);
        try {
            return $fn();
        } finally {
            $this->id = $previous;
        }
    }
}
