<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Projects\ProjectContext;
use App\Services\Reports\ReportKeys;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Paneldeki işler bildirim olarak yazılır. */
final class ActivityHooksTest extends TestCase
{
    private function last(): object
    {
        return DB::table('pano_activity')->orderByDesc('id')->first();
    }

    public function test_board_doc_finance_share_events(): void
    {
        $b = $this->signedIn('sahip', 'admin');
        $b->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]]])->assertOk();
        $this->assertSame(['board', 'edited'], [$this->last()->module, $this->last()->verb]);

        $rev = (int) $b->get('doc_load', ['doc' => 2])->json('rev');
        $b->post('doc_save', ['doc' => 2, 'rev' => $rev, 'data' => ['tasks' => []]])->assertOk();
        $this->assertSame(['tasks', 'edited', 'Görev tahtası'], [$this->last()->module, $this->last()->verb, $this->last()->target_name]);

        $b->post('fin_entry_save', [
            'kind' => 'expense', 'date' => '2026-11-10', 'account_code' => '750.01', 'pay_code' => '102.01', 'amount' => '20', 'currency' => 'TRY',
            'vat_rate' => 0, 'description' => 'Sunucu', 'status' => 'paid',
        ])->assertOk();
        $this->assertSame(['finance', 'created', 'Sunucu'], [$this->last()->module, $this->last()->verb, $this->last()->target_name]);

        $b->post('share_create', ['days' => 7])->assertOk();
        $this->assertSame(['shares', 'share_created'], [$this->last()->module, $this->last()->verb]);
        $this->assertSame('sahip', $this->last()->actor_name);
    }

    public function test_report_key_event_names_the_key(): void
    {
        $key = app(ProjectContext::class)->run(1, fn () => app(ReportKeys::class)->create('Gece raporcusu', 1)['key']);
        $tool = $this->browser();
        $tool->headers = ['Authorization' => 'Bearer '.$key];
        $tool->upload('report_add', ['date' => '2026-11-25', 'title' => 'Gün', 'topics' => '[]'], ['file' => UploadedFile::fake()->createWithContent('r.pdf', "%PDF-1.4\n".str_repeat('x', 200)."\n%%EOF\n")])->assertOk();
        $this->assertSame(['reports', 'report_added', 'Gece raporcusu', null], [$this->last()->module, $this->last()->verb, $this->last()->actor_name, $this->last()->actor_id]);
    }

    public function test_team_events(): void
    {
        $o = $this->signedIn('sahip', 'admin');
        $o->post('reauth', ['password' => self::PASSWORD])->assertOk();
        $u = $this->makeUser('ayse', 'viewer');
        DB::table('pano_project_members')->where('user_id', $u->id)->delete();
        $o->post('member_add', ['who' => 'ayse'])->assertOk();
        $this->assertSame(['team', 'joined', 'ayse'], [$this->last()->module, $this->last()->verb, $this->last()->target_name]);
    }
}
