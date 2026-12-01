<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use App\Services\Activity\Activity;
use App\Services\Projects\ProjectContext;
use App\Support\Dates;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Proje bildirimleri: kim neyi değiştirdi. */
final class ActivityTest extends TestCase
{
    private function record(User $by, string $module = 'board', string $verb = 'edited', string $target = 'Ana pano', int $project = 1): void
    {
        app(ProjectContext::class)->run($project, fn () => app(Activity::class)->record($module, $verb, 'board', 1, $target, $by));
    }

    public function test_same_change_within_ten_minutes_is_merged(): void
    {
        $ali = $this->makeUser('ali', 'editor');
        $this->record($ali);
        $this->record($ali);
        $this->assertSame(1, DB::table('pano_activity')->count());
        $this->assertSame(2, (int) DB::table('pano_activity')->value('count'));
        $this->travel(11)->minutes();
        $this->record($ali);
        $this->assertSame(2, DB::table('pano_activity')->count());
    }

    public function test_feed_hides_own_events_and_hidden_modules(): void
    {
        $ali = $this->makeUser('ali', 'editor');
        $veli = $this->makeUser('veli', 'viewer'); // eski görüntüleyici: finans yok
        $this->record($ali, 'board', 'edited', 'Ana pano');
        $this->record($ali, 'finance', 'created', 'Kira');
        $this->record($ali, 'team', 'joined', 'veli');

        $feed = $this->signedIn('veli')->get('notifications')->assertOk()->json();
        $this->assertSame(['team', 'board'], array_column($feed['items'], 'module'));
        $this->assertSame(2, $feed['unread']);
        $this->assertSame('ali', $feed['items'][1]['actor']);
        $this->assertSame([], $this->signedIn('ali')->get('notifications')->json('items'));
        $this->assertCount(3, $this->signedIn('sahip', 'admin')->get('notifications')->json('items'));
    }

    public function test_other_projects_never_show(): void
    {
        Project::query()->create(['id' => 2, 'name' => 'B', 'created_at' => Dates::now()]);
        $b = $this->makeUser('bsahip', 'admin');
        ProjectMember::query()->where('user_id', $b->id)->update(['project_id' => 2]);
        $ali = $this->makeUser('ali', 'editor');
        $this->record($ali, 'board', 'edited', 'GIZLI-A');
        $this->assertSame([], $this->signedIn('bsahip')->get('notifications')->json('items'));
    }

    public function test_seen_resets_unread_and_new_event_counts_again(): void
    {
        $ali = $this->makeUser('ali', 'editor');
        $s = $this->signedIn('sahip', 'admin');
        $this->record($ali);
        $this->assertSame(1, $s->get('notifications')->json('unread'));
        $s->post('notifications_seen')->assertOk();
        $this->assertSame(0, $s->get('notifications')->json('unread'));
        $this->travel(1)->minutes();
        $this->record($ali); // birleşir ama güncellenir: yeniden okunmamış
        $this->assertSame(1, $s->get('notifications')->json('unread'));
    }

    public function test_old_rows_are_pruned(): void
    {
        $ali = $this->makeUser('ali', 'editor');
        $this->record($ali);
        $this->travel(91)->days();
        app(ProjectContext::class)->run(1, fn () => app(Activity::class)->prune());
        $this->assertSame(0, DB::table('pano_activity')->count());
    }

    public function test_actor_name_for_keys_and_devices(): void
    {
        app(ProjectContext::class)->run(1, fn () => app(Activity::class)->record('reports', 'report_added', 'report', 5, '25.11.2026', null, 'Günlük rapor aracı'));
        $item = $this->signedIn('sahip', 'admin')->get('notifications')->json('items.0');
        $this->assertSame('Günlük rapor aracı', $item['actor']);
    }
}
