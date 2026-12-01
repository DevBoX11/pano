<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\ShellController;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use App\Services\Finance\ChartOfAccounts;
use App\Services\Projects\ProjectContext;
use App\Services\Reports\ReportKeys;
use App\Support\Dates;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\Browser;
use Tests\TestCase;

/** Etkin projenin istekte kurulması: oturum ve rapor anahtarı. */
final class ProjectContextTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Project::query()->create(['id' => 2, 'name' => 'B oyunu', 'created_at' => Dates::now()]);
    }

    /** Yalnızca 2. projenin üyesi olan, giriş yapmış kullanıcı. */
    private function memberOfB(string $name = 'bsahip', string $role = 'admin'): Browser
    {
        $user = $this->makeUser($name, $role);
        ProjectMember::query()->where('user_id', $user->id)->update(['project_id' => 2]);

        return $this->signedIn($name);
    }

    private function pdf(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('r.pdf', "%PDF-1.4\n".str_repeat('x', 200)."\n%%EOF\n");
    }

    public function test_member_loads_board_of_own_project(): void
    {
        $a = $this->signedIn();
        $a->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [['id' => 'c1', 'type' => 'note', 'x' => 0, 'text' => 'GIZLI-A']], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]]])->assertOk();
        $this->assertStringContainsString('GIZLI-A', $a->get('load', ['board' => 1])->getContent());
    }

    public function test_user_without_membership_gets_403(): void
    {
        $user = $this->makeUser('yalniz', 'editor');
        ProjectMember::query()->where('user_id', $user->id)->delete();
        $this->signedIn('yalniz')->get('load')->assertStatus(403)->assertJsonPath('error', 'Bir projeye üye değilsin. Yöneticiye başvur.');
    }

    public function test_global_actions_work_without_membership(): void
    {
        $user = $this->makeUser('yalniz', 'editor');
        ProjectMember::query()->where('user_id', $user->id)->delete();
        $this->signedIn('yalniz')->get('me')->assertOk();
    }

    public function test_report_key_writes_into_its_project(): void
    {
        $key = $this->app->make(ProjectContext::class)->run(2, fn () => $this->app->make(ReportKeys::class)->create('B aracı', 1)['key']);
        $tool = $this->browser();
        $tool->headers = ['Authorization' => 'Bearer '.$key];
        $tool->upload('report_add', ['date' => '2026-11-25', 'title' => 'B raporu', 'topics' => '[]'], ['file' => $this->pdf()])->assertOk();

        $this->assertSame([], $this->signedIn()->get('reports')->json('reports'));
        $this->assertSame('B raporu', $this->memberOfB()->get('reports')->json('reports.0.title'));
    }

    public function test_new_project_gets_its_own_default_board_and_doc(): void
    {
        $a = $this->signedIn();
        $a->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [['id' => 'c1', 'type' => 'note', 'x' => 0, 'text' => 'GIZLI-A']], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]]])->assertOk();
        $b = $this->memberOfB();

        $board = $b->get('load')->assertOk();
        $this->assertSame('Ana pano', $board->json('name'));
        $this->assertStringNotContainsString('GIZLI-A', $board->getContent());
        $this->assertSame('Oyun tasarım belgesi', $b->get('doc_load', ['doc' => 1])->assertOk()->json('title'));
        $this->assertSame('Görev tahtası', $b->get('doc_load', ['doc' => 2])->assertOk()->json('title'));
        $this->assertSame(1, $b->get('doc_load', ['doc' => 1])->json('doc'));
        // 1. projenin belgesi değişmedi
        $this->assertSame(0, (int) $a->get('doc_load', ['doc' => 1])->json('rev'));
        $b->post('doc_save', ['doc' => 2, 'rev' => 0, 'data' => ['title' => 'Görev tahtası', 'tasks' => []]])->assertOk();
        $this->assertSame(0, (int) $a->get('doc_rev', ['doc' => 2])->json('rev'));
    }

    public function test_board_id_of_other_project_is_404(): void
    {
        $this->signedIn();
        $this->memberOfB()->get('load', ['board' => 1])->assertStatus(404);
    }

    public function test_new_project_gets_default_chart_of_accounts(): void
    {
        $accounts = $this->memberOfB()->get('fin_load')->assertOk()->json('accounts');
        $codes = array_column(array_values((array) $accounts), 'code');
        $this->assertContains('100', $codes);
        $this->assertCount(\count(ChartOfAccounts::DEFAULTS), $codes);
    }

    public function test_ai_key_and_rate_settings_are_per_project(): void
    {
        Http::fake(['generativelanguage.googleapis.com/*' => Http::response(['models' => [
            ['name' => 'models/gemini-3.8-flash', 'supportedGenerationMethods' => ['generateContent']],
        ]])]);
        $a = $this->signedIn();
        $a->post('ai_settings_save', ['key' => 'AIzaSyTEST_test_test_test_1234', 'model' => 'gemini-3.8-flash', 'limit' => 50])->assertOk()->assertJsonPath('has_key', true);
        $this->assertSame('1', (string) DB::table('pano_project_settings')->where(['project_id' => 1, 'k' => 'ai_limit'])->count());

        $b = $this->memberOfB();
        $this->assertFalse($b->get('ai_settings')->json('has_key'));
        $this->assertTrue($a->get('ai_settings')->json('has_key'));
    }

    private function png(): UploadedFile
    {
        return UploadedFile::fake()->image('a.png', 20, 20);
    }

    public function test_image_of_other_project_is_404(): void
    {
        $a = $this->signedIn();
        $url = (string) $a->upload('upload', [], ['file' => $this->png()])->assertOk()->json('url');
        parse_str((string) parse_url($url, PHP_URL_QUERY), $q);
        $a->get('image', ['f' => $q['f']])->assertOk();
        $this->memberOfB()->get('image', ['f' => $q['f']])->assertStatus(404);
    }

    public function test_image_needs_a_visual_module(): void
    {
        $a = $this->signedIn();
        $url = (string) $a->upload('upload', [], ['file' => $this->png()])->assertOk()->json('url');
        parse_str((string) parse_url($url, PHP_URL_QUERY), $q);
        $u = $this->makeUser('finansci', 'viewer');
        ProjectMember::query()->where('user_id', $u->id)->update(['perms' => json_encode(['finance' => 'view'])]);
        $this->signedIn('finansci')->get('image', ['f' => $q['f']])->assertStatus(404);
        ProjectMember::query()->where('user_id', $u->id)->update(['perms' => json_encode(['gdd' => 'view'])]);
        $this->signedIn('finansci')->get('image', ['f' => $q['f']])->assertOk();
    }

    public function test_share_of_other_project_cannot_show_image(): void
    {
        $url = (string) $this->signedIn()->upload('upload', [], ['file' => $this->png()])->assertOk()->json('url');
        parse_str((string) parse_url($url, PHP_URL_QUERY), $q);
        $b = $this->memberOfB();
        $b->get('load')->assertOk();
        $token = (string) $b->post('share_create', ['days' => 1])->assertOk()->json('token');
        $this->browser()->get('image', ['f' => $q['f'], 's' => $token])->assertStatus(404);
    }

    public function test_old_backup_restores_into_project_one(): void
    {
        $a = $this->signedIn();
        $a->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [['id' => 'c1', 'type' => 'note', 'x' => 0, 'text' => 'ESKI-YEDEK']], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]]])->assertOk();
        $zipPath = $a->get('backup_download')->assertOk()->baseResponse->getFile()->getPathname();
        $copy = (string) tempnam(sys_get_temp_dir(), 'yed');
        copy($zipPath, $copy);
        // v4.26 yedeğine benzet: hiçbir satırda project_id yok
        $zip = new \ZipArchive;
        $zip->open($copy);
        $json = (string) $zip->getFromName('moganbox-yedek.json');
        $zip->addFromString('moganbox-yedek.json', (string) preg_replace('/,?"project_id":\d+/', '', $json));
        $zip->close();
        $this->assertStringNotContainsString('project_id', (string) preg_replace('/,?"project_id":\d+/', '', $json));

        $a->upload('backup_restore', ['password' => self::PASSWORD], ['file' => new UploadedFile($copy, 'yedek.zip', 'application/zip', null, true)])->assertOk();
        $this->assertStringContainsString('ESKI-YEDEK', $a->get('load')->getContent());
        $this->assertSame(0, DB::table('pano_boards')->where('project_id', '!=', 1)->count());
    }

    public function test_panel_boot_embeds_the_users_own_first_board(): void
    {
        $this->signedIn()->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [['id' => 'c1', 'type' => 'note', 'x' => 0, 'text' => 'GIZLI-A']], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]]])->assertOk();
        $this->memberOfB();
        $shell = $this->app->make(ShellController::class);
        app(ProjectContext::class)->clear();

        $mine = json_encode($shell->boot(User::query()->where('username', 'yonetici')->firstOrFail()));
        $this->assertStringContainsString('GIZLI-A', $mine);

        app(ProjectContext::class)->clear();
        $other = $shell->boot(User::query()->where('username', 'bsahip')->firstOrFail());
        $this->assertArrayHasKey('board', $other);
        $this->assertStringNotContainsString('GIZLI-A', json_encode($other));
    }
}
