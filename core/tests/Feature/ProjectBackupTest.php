<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Projects\ProjectContext;
use App\Services\Reports\ReportKeys;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Tests\Browser;
use Tests\TestCase;

/** Proje yedeği başka projeye (ya da kendine) yüklenince kimlikler yeniden verilir; hiçbir proje ezilmez. */
final class ProjectBackupTest extends TestCase
{
    private const PDF = "%PDF-1.4\n%âãÏÓ\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n";

    private function zipOf(Browser $b): string
    {
        $path = $b->get('backup_download')->assertOk()->baseResponse->getFile()->getPathname();
        $copy = tempnam(sys_get_temp_dir(), 'yedek');
        copy($path, $copy);

        return $copy;
    }

    private function restore(Browser $b, string $zip)
    {
        return $b->upload('backup_restore', ['password' => self::PASSWORD], ['file' => new UploadedFile($zip, 'yedek.zip', 'application/zip', null, true)]);
    }

    /** A (1. proje) dolu: alt panolu pano, finans kaydı, rapor ve onaylı değişiklik. B (yeni proje) boş, aynı sahip. */
    private function seedProjects(): array
    {
        $b = $this->signedIn('sahip', 'admin');
        $b->post('reauth', ['password' => self::PASSWORD])->assertOk();
        $sub = (int) $b->post('board_create', ['name' => 'Alt pano'])->assertOk()->json('board');
        $root = (int) $b->get('load')->json('board');
        $b->post('save', ['board' => $root, 'rev' => (int) $b->get('load')->json('rev'), 'data' => ['v' => 2, 'cards' => [
            ['id' => 'k1', 'type' => 'board', 'x' => 0, 'y' => 0, 'boardId' => $sub, 'text' => 'Alt'],
        ], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]]])->assertOk();
        $b->post('fin_entry_save', [
            'kind' => 'expense', 'date' => '2026-11-10', 'account_code' => '750.01', 'pay_code' => '102.01', 'amount' => '20', 'currency' => 'TRY',
            'vat_rate' => 0, 'description' => 'Sunucu', 'status' => 'paid',
        ])->assertOk();
        $key = app(ProjectContext::class)->run(1, fn () => app(ReportKeys::class)->create('arac', 1)['key']);
        $tool = $this->browser();
        $tool->headers = ['Authorization' => 'Bearer '.$key];
        foreach (['ilk', 'ikinci'] as $t) {
            $tool->upload('report_add', ['date' => '2026-11-25', 'title' => $t, 'topics' => '[]'], ['file' => UploadedFile::fake()->createWithContent('r.pdf', self::PDF.$t)])->assertOk();
        }
        $tool->post('approval_add', ['date' => '2026-11-25', 'topic' => 'T', 'summary' => 'S', 'commit' => 'abc1234', 'key' => 'k-1'])->assertOk();
        $projectB = (int) $b->post('project_create', ['name' => 'B', 'owner' => 'sahip'])->assertOk()->json('id');

        return [$b, $sub, $root, $projectB];
    }

    private function state(int $project): string
    {
        return json_encode([
            DB::table('pano_boards')->where('project_id', $project)->orderBy('id')->get(['id', 'name', 'data']),
            DB::table('pano_fin_entries')->where('project_id', $project)->orderBy('id')->get(['id', 'description']),
            DB::table('pano_reports')->where('project_id', $project)->orderBy('id')->get(['id', 'title', 'version']),
        ]);
    }

    public function test_backup_of_a_restores_into_b_with_new_ids(): void
    {
        [$b, $sub, , $projectB] = $this->seedProjects();
        $zip = $this->zipOf($b);
        $before = $this->state(1);

        $b->post('project_switch', ['id' => $projectB])->assertOk();
        $this->restore($b, $zip)->assertOk();

        $this->assertSame($before, $this->state(1), 'A değişmemeli');
        $boards = DB::table('pano_boards')->where('project_id', $projectB)->pluck('id', 'name');
        $this->assertArrayHasKey('Alt pano', $boards->all());
        $newSub = (int) $boards['Alt pano'];
        $this->assertNotSame($sub, $newSub);
        $root = DB::table('pano_boards')->where('project_id', $projectB)->get()->first(fn ($r) => str_contains((string) $r->data, '"k1"'));
        $this->assertSame($newSub, json_decode($root->data, true)['cards'][0]['boardId'], 'alt pano kartı yeni kimliği göstermeli');

        $entry = DB::table('pano_fin_entries')->where('project_id', $projectB)->first();
        $this->assertNotNull($entry);
        $this->assertSame(2, DB::table('pano_fin_lines')->where('entry_id', $entry->id)->where('project_id', $projectB)->count());

        $report = DB::table('pano_reports')->where('project_id', $projectB)->first();
        $this->assertNotNull($report);
        $this->assertSame(1, DB::table('pano_report_versions')->where('report_id', $report->id)->where('project_id', $projectB)->count());
        $this->assertSame(1, DB::table('pano_approvals')->where('project_id', $projectB)->count());
    }

    public function test_restoring_into_itself_keeps_data_intact(): void
    {
        [$b] = $this->seedProjects();
        $zip = $this->zipOf($b);
        $boards = DB::table('pano_boards')->where('project_id', 1)->count();
        $this->restore($b, $zip)->assertOk();
        $this->assertSame($boards, DB::table('pano_boards')->where('project_id', 1)->count());
        $this->assertSame(1, DB::table('pano_fin_entries')->where('project_id', 1)->count());
    }
}
