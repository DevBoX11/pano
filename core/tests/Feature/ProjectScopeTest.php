<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Board;
use App\Models\Concerns\BelongsToProject;
use App\Models\Project;
use App\Models\Report;
use App\Services\Projects\NoProjectContext;
use App\Services\Projects\ProjectContext;
use App\Support\Dates;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class ProjectScopeTest extends TestCase
{
    private function ctx(): ProjectContext
    {
        return $this->app->make(ProjectContext::class);
    }

    protected function setUp(): void
    {
        parent::setUp();
        Project::query()->create(['id' => 2, 'name' => 'B', 'created_at' => Dates::now()]);
    }

    public function test_queries_see_only_current_project(): void
    {
        $a = $this->ctx()->run(1, fn () => Board::query()->create(['name' => 'A panosu', 'rev' => 0]));
        $b = $this->ctx()->run(2, fn () => Board::query()->create(['name' => 'B panosu', 'rev' => 0]));
        $this->ctx()->set(1);
        $this->assertSame(['A panosu'], Board::query()->where('name', 'like', '% panosu')->pluck('name')->all());
        $this->assertNull(Board::query()->find($b->id));
        $this->assertNotNull(Board::query()->find($a->id));
        $this->assertSame(2, Board::query()->allProjects()->where('name', 'like', '% panosu')->count());
    }

    public function test_query_without_context_throws(): void
    {
        $this->ctx()->clear();
        $this->expectException(NoProjectContext::class);
        Board::query()->get();
    }

    public function test_create_fills_project_id(): void
    {
        $r = $this->ctx()->run(2, fn () => Report::query()->create([
            'report_date' => '2026-11-25', 'title' => 't', 'topics' => '[]', 'file' => 'a', 'size' => 1, 'sha256' => str_repeat('a', 64),
            'created_at' => Dates::now(), 'updated_at' => Dates::now(),
        ]));
        $this->assertSame(2, (int) $r->project_id);
        // Toplu insert de projeyi doldurur
        $this->ctx()->run(2, fn () => Board::query()->insert(['name' => 'toplu', 'rev' => 0]));
        $this->assertSame(2, (int) Board::query()->allProjects()->where('name', 'toplu')->value('project_id'));
    }

    public function test_every_project_table_model_uses_trait(): void
    {
        foreach (glob(app_path('Models/*.php')) ?: [] as $file) {
            $class = 'App\\Models\\'.basename($file, '.php');
            $model = new $class;
            if (in_array(basename($file, '.php'), ['AuditEntry', 'ProjectMember'], true) || ! Schema::hasColumn($model->getTable(), 'project_id')) {
                continue;
            }
            $this->assertContains(BelongsToProject::class, class_uses_recursive($class), $class.' projeye ait tabloyu kullanıyor ama BelongsToProject almamış.');
        }
    }
}
