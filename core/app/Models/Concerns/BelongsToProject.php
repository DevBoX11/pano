<?php

declare(strict_types=1);

namespace App\Models\Concerns;

use App\Services\Projects\ProjectContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * Projeye ait model: her sorgu etkin projeyle sınırlanır, yeni satır etkin projeye yazılır.
 * Etkin proje yoksa sorgu NoProjectContext atar. Sınırı kaldırmak için ->allProjects() (yalnızca sistem kodu).
 *
 * @property int $project_id
 */
trait BelongsToProject
{
    public static function bootBelongsToProject(): void
    {
        static::addGlobalScope('project', function (Builder $query) {
            // "tablo as v" biçiminde takma adla sorgulanan tablolarda takma ad kullanılır
            $from = (string) $query->getQuery()->from;
            $table = preg_match('/\s+as\s+(\w+)$/i', $from, $m) === 1 ? $m[1] : $query->getModel()->getTable();
            $query->where($table.'.project_id', app(ProjectContext::class)->id());
        });
        static::creating(function (Model $model) {
            if (empty($model->getAttribute('project_id'))) {
                $model->setAttribute('project_id', app(ProjectContext::class)->id());
            }
        });
    }

    /**
     * @param  \Illuminate\Database\Query\Builder  $query
     * @return ProjectBuilder<static>
     */
    public function newEloquentBuilder($query): ProjectBuilder
    {
        /** @var ProjectBuilder<static> $builder */
        $builder = new ProjectBuilder($query);

        return $builder;
    }
}
