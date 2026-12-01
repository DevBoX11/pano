<?php

declare(strict_types=1);

namespace App\Models\Concerns;

use App\Services\Projects\ProjectContext;
use Illuminate\Database\Eloquent\Builder;

/**
 * Projeye ait modellerin sorgu kurucusu. Toplu insert() olay tetiklemediği için project_id burada eklenir.
 *
 * @template TModel of \Illuminate\Database\Eloquent\Model
 *
 * @extends Builder<TModel>
 */
final class ProjectBuilder extends Builder
{
    /** @param  array<array-key, mixed>  $values */
    public function insert(array $values): bool
    {
        return $values === [] ? true : $this->getQuery()->insert($this->withProject($values)); // insert kapsam gerektirmez
    }

    /** @param  array<array-key, mixed>  $values */
    public function insertGetId(array $values, $sequence = null): int
    {
        return (int) $this->getQuery()->insertGetId($this->withProject($values)[0], $sequence);
    }

    /** @param  array<array-key, mixed>  $values */
    public function insertOrIgnore(array $values): int
    {
        return $values === [] ? 0 : $this->getQuery()->insertOrIgnore($this->withProject($values));
    }

    /**
     * @param  array<array-key, mixed>  $values
     * @return list<array<string, mixed>>
     */
    private function withProject(array $values): array
    {
        $rows = array_is_list($values) && \is_array($values[0] ?? null) ? $values : [$values];
        $id = null;
        foreach ($rows as &$row) {
            if (! isset($row['project_id'])) {
                $row['project_id'] = $id ??= app(ProjectContext::class)->id();
            }
        }
        unset($row);

        return $rows;
    }

    /** Proje sınırını kaldırır: yalnızca sistem kodunda (yedek, anahtar araması, geçiş) kullanılır. */
    public function allProjects(): static
    {
        return $this->withoutGlobalScope('project');
    }
}
