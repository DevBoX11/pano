<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Actions\ActionTable;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Services\Projects\ProjectContext;
use App\Services\Reports\ReportKeys;
use App\Support\Dates;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Tests\Browser;
use Tests\TestCase;

/**
 * Proje ayrımının kanıtı: 2. projenin sahibi, 1. projenin kimlik numaralarıyla her proje ucunu çağırır.
 * Hiçbir yanıtta 1. projenin verisi görünmez, 1. projenin verisi değişmez.
 * Yeni bir proje ucu eklenip aşağıdaki tabloya yazılmazsa test başarısız olur.
 */
final class ProjectIsolationTest extends TestCase
{
    private const SECRET = 'GIZLI-A';

    private const PDF = "%PDF-1.4\n% gizli dosya, en az 64 bayt olsun diye uzatıldı\n1 0 obj << /Type /Catalog >> endobj\ntrailer << >>\n%%EOF\n";

    /** Paylaşım bağlantısı herkese açıktır: bağlantıyı bilen her ziyaretçi görür. Bu iki uç tasarım gereği tabloda yok. */
    private const PUBLIC_BY_DESIGN = ['share_load', 'share_rev'];

    /** @var array<string, int|string> 1. projenin kimlik numaraları */
    private array $a = [];

    private Browser $b;

    private string $keyA = '';

    private string $keyB = '';

    protected function setUp(): void
    {
        parent::setUp();
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response(['models' => []]),
            'www.tcmb.gov.tr/*' => Http::response('', 404),
            '*' => Http::response('', 404),
        ]);
        Project::query()->create(['id' => 2, 'name' => 'B oyunu', 'created_at' => Dates::now()]);
        $this->seedProjectA();

        $owner = $this->makeUser('bsahip', 'admin');
        ProjectMember::query()->where('user_id', $owner->id)->update(['project_id' => 2]);
        $this->b = $this->signedIn('bsahip');
        $this->keyB = $this->app->make(ProjectContext::class)->run(2, fn () => $this->app->make(ReportKeys::class)->create('B aracı', (int) $owner->id)['key']);
    }

    private function seedProjectA(): void
    {
        $a = $this->signedIn();
        $card = ['id' => 'c1', 'type' => 'note', 'x' => 0, 'text' => self::SECRET];
        $a->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [$card], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]]])->assertOk();
        $this->a['board'] = 1;
        $this->a['board2'] = (int) $a->post('board_create', ['name' => self::SECRET.' pano'])->assertOk()->json('board');
        $a->post('version_save', ['board' => 1, 'note' => self::SECRET])->assertOk();
        $this->a['version'] = (int) $a->get('versions', ['board' => 1])->json('versions.0.id');
        $a->post('doc_save', ['doc' => 1, 'rev' => 0, 'data' => ['title' => self::SECRET, 'sections' => [['title' => self::SECRET]]]])->assertOk();
        $a->post('doc_save', ['doc' => 2, 'rev' => 0, 'data' => ['title' => 'Görev tahtası', 'tasks' => [['title' => self::SECRET]]]])->assertOk();
        $a->post('doc_version_save', ['doc' => 1])->assertOk();
        $this->a['doc_version'] = (int) $a->get('doc_versions', ['doc' => 1])->json('versions.0.id');
        $url = (string) $a->upload('upload', [], ['file' => UploadedFile::fake()->image('a.png', 10, 10)])->assertOk()->json('url');
        parse_str((string) parse_url($url, PHP_URL_QUERY), $q);
        $this->a['image'] = (string) $q['f'];
        $this->a['share_token'] = (string) $a->post('share_create', ['board' => 1, 'days' => 7])->assertOk()->json('token');
        $this->a['share'] = (int) $a->get('shares', ['board' => 1])->json('shares.0.id');
        $this->a['entry'] = (int) $a->post('fin_entry_save', [
            'kind' => 'expense', 'date' => '2026-11-10', 'account_code' => '750.01', 'pay_code' => '102.01', 'amount' => '20', 'currency' => 'TRY',
            'vat_rate' => 0, 'description' => self::SECRET, 'party' => self::SECRET, 'status' => 'paid',
        ])->assertOk()->json('entry.id');
        $this->a['fin_file'] = (int) $a->upload('fin_file_upload', ['entry' => $this->a['entry']], ['file' => UploadedFile::fake()->createWithContent('f.pdf', self::PDF)])->assertOk()->json('file.id');

        $this->keyA = $this->app->make(ProjectContext::class)->run(1, fn () => $this->app->make(ReportKeys::class)->create(self::SECRET, 1)['key']);
        $this->a['report_key'] = (int) DB::table('pano_report_keys')->where('project_id', 1)->value('id');
        $tool = $this->browser();
        $tool->headers = ['Authorization' => 'Bearer '.$this->keyA];
        $this->a['report'] = (int) $tool->upload('report_add', ['date' => '2026-11-25', 'title' => self::SECRET, 'topics' => '[]'], ['file' => UploadedFile::fake()->createWithContent('r.pdf', self::PDF)])->assertOk()->json('id');
        $this->a['approval'] = (int) $tool->post('approval_add', ['date' => '2026-11-25', 'topic' => self::SECRET, 'summary' => self::SECRET, 'key' => 'ortak-anahtar'])->assertOk()->json('id');
    }

    /**
     * Her proje ucu için 2. projenin sahibinin yapacağı istek: [yöntem, parametreler]. Parametreler 1. projenin numaralarını kullanır.
     *
     * @return array<string, array{0: string, 1: array<string, mixed>}>
     */
    private function requests(): array
    {
        $a = $this->a;

        return [
            'load' => ['get', ['board' => $a['board']]],
            'boards' => ['get', []],
            'project_rename' => ['post', ['name' => 'B yeni adı']],
            'project_ai_grants' => ['get', []],
            'project_ai_grant_revoke' => ['post', ['id' => 1]],
            'board_add_cards' => ['post', ['board' => $a['board'], 'cards' => [['text' => 'B']]]],
            'board_update_card' => ['post', ['board' => $a['board'], 'id' => 'c1', 'fields' => ['text' => 'B']]],
            'board_delete_cards' => ['post', ['board' => $a['board'], 'ids' => ['c1']]],
            'task_add' => ['post', ['title' => 'B görevi']],
            'task_update' => ['post', ['id' => 't1', 'fields' => ['title' => 'B']]],
            'task_delete' => ['post', ['id' => 't1']],
            'gdd_section_update' => ['post', ['id' => 's1', 'body' => 'B']],
            'members' => ['get', []],
            'notifications' => ['get', []],
            'project_usage' => ['get', []],
            'project_logs' => ['get', []],
            'notifications_seen' => ['post', []],
            'member_add' => ['post', ['who' => 'olmayan-kisi']],
            'member_update' => ['post', ['user_id' => 1, 'perms' => ['board' => 'none']]],
            'member_remove' => ['post', ['user_id' => 1]],
            'rev' => ['get', ['board' => $a['board']]],
            'search' => ['post', ['q' => self::SECRET]],
            'cards_by_type' => ['get', ['type' => 'note']],
            'versions' => ['get', ['board' => $a['board']]],
            'save' => ['post', ['board' => $a['board'], 'rev' => 1, 'data' => ['v' => 2, 'cards' => [], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]]]],
            'board_create' => ['post', ['name' => 'B panosu']],
            'board_rename' => ['post', ['board' => $a['board2'], 'name' => 'Ele geçirildi']],
            'version_save' => ['post', ['board' => $a['board'], 'note' => 'x']],
            'version_restore' => ['post', ['board' => $a['board'], 'id' => $a['version']]],
            'upload' => ['upload', []],
            'unfurl' => ['post', ['url' => 'nota-url']],
            'image' => ['get', ['f' => $a['image']]],
            'doc_load' => ['get', ['doc' => 1]],
            'doc_rev' => ['get', ['doc' => 1]],
            'doc_versions' => ['get', ['doc' => 1]],
            'doc_save' => ['post', ['doc' => 1, 'rev' => 1, 'data' => ['title' => 'B', 'sections' => []]]],
            'doc_version_save' => ['post', ['doc' => 1]],
            'doc_restore' => ['post', ['doc' => 1, 'id' => $a['doc_version']]],
            'shares' => ['get', ['board' => $a['board']]],
            'share_create' => ['post', ['board' => $a['board'], 'days' => 1]],
            'share_revoke' => ['post', ['id' => $a['share']]],
            'fin_load' => ['get', []],
            'fin_entry_save' => ['post', ['id' => $a['entry'], 'kind' => 'expense', 'date' => '2026-11-10', 'account_code' => '750.01', 'pay_code' => '102.01', 'amount' => '1', 'currency' => 'TRY', 'vat_rate' => 0, 'description' => 'B', 'status' => 'paid']],
            'fin_entry_status' => ['post', ['id' => $a['entry'], 'status' => 'cancelled']],
            'fin_entry_delete' => ['post', ['id' => $a['entry']]],
            'fin_file_upload' => ['upload-fin', ['entry' => $a['entry']]],
            'fin_file' => ['get', ['id' => $a['fin_file']]],
            'fin_file_delete' => ['post', ['id' => $a['fin_file']]],
            'fin_rate' => ['get', ['date' => '2026-11-10', 'currency' => 'USD']],
            'fin_rates' => ['get', []],
            'fin_rate_settings' => ['post', ['type' => 'forex_selling', 'day' => 'same']],
            'fin_stamp' => ['post', ['id' => $a['entry'], 'on' => true]],
            'fin_account_save' => ['post', ['code' => '750.01', 'name' => 'Ele geçirildi']],
            'fin_account_delete' => ['post', ['code' => '750.01']],
            'reports' => ['get', []],
            'approvals' => ['get', []],
            'report_file' => ['get', ['id' => $a['report']]],
            'report_delete' => ['post', ['id' => $a['report']]],
            'approval_delete' => ['post', ['id' => $a['approval']]],
            'report_keys' => ['get', []],
            'report_key_create' => ['post', ['name' => 'B']],
            'report_key_revoke' => ['post', ['id' => $a['report_key']]],
            'ai_settings' => ['get', []],
            'ai_settings_save' => ['post', ['limit' => 10]],
            'ai_models' => ['get', []],
            'ai_research_step' => ['post', ['step' => 'card', 'game' => 'x']],
            'backup_download' => ['get', []],
            'backup_restore' => ['post', []],
        ];
    }

    /** 1. projenin değişmemesi gereken durumu */
    private function stateOfA(): string
    {
        $rows = [];
        foreach (['pano_boards' => ['id', 'name', 'rev', 'data'], 'pano_docs' => ['id', 'title', 'rev', 'data'], 'pano_board_versions' => ['id'], 'pano_doc_versions' => ['id'],
            'pano_images' => ['id'], 'pano_shares' => ['id', 'revoked'], 'pano_fin_entries' => ['id', 'status', 'amount', 'stamped_at'], 'pano_fin_files' => ['id'],
            'pano_fin_accounts' => ['code', 'name', 'active'],
            'pano_reports' => ['id', 'version'], 'pano_approvals' => ['id'], 'pano_report_keys' => ['id', 'revoked_at']] as $table => $cols) {
            $rows[$table] = DB::table($table)->where('project_id', 1)->orderBy($cols[0])->get($cols)->map(fn ($r) => (array) $r)->all();
        }
        $rows['settings'] = DB::table('pano_project_settings')->where('project_id', 1)->get()->map(fn ($r) => (array) $r)->all();

        return (string) json_encode($rows);
    }

    private function body(mixed $response): string
    {
        $base = $response->baseResponse;
        if ($base instanceof BinaryFileResponse) {
            $content = (string) file_get_contents($base->getFile()->getPathname());
            if (str_starts_with($content, 'PK')) {
                $zip = new \ZipArchive;
                $zip->open($base->getFile()->getPathname());
                $json = (string) $zip->getFromName('moganbox-yedek.json');
                $names = implode(' ', array_map(fn ($i) => (string) $zip->getNameIndex($i), range(0, max(0, $zip->numFiles - 1))));
                $zip->close();

                return $json.' '.$names;
            }

            return $content;
        }

        return (string) $response->getContent();
    }

    public function test_other_project_never_sees_project_a(): void
    {
        $before = $this->stateOfA();
        $secrets = [self::SECRET, (string) $this->a['image']];
        foreach ($this->requests() as $action => [$method, $params]) {
            $response = match ($method) {
                'get' => $this->b->get($action, $params),
                'post' => $this->b->post($action, $params),
                'upload' => $this->b->upload($action, $params, ['file' => UploadedFile::fake()->image('b.png', 10, 10)]),
                'upload-fin' => $this->b->upload($action, $params, ['file' => UploadedFile::fake()->createWithContent('b.pdf', self::PDF)]),
            };
            $status = $response->getStatusCode();
            $this->assertContains($status, [200, 400, 403, 404, 409, 412, 413, 415, 422, 423, 429, 502, 503, 504], "\"{$action}\" beklenmeyen durum: {$status} ".mb_substr($this->body($response), 0, 300));
            $body = $this->body($response);
            foreach ($secrets as $secret) {
                $this->assertStringNotContainsString($secret, $body, "\"{$action}\" 1. projenin verisini gösterdi.");
            }
            $this->assertSame($before, $this->stateOfA(), "\"{$action}\" 1. projenin verisini değiştirdi.");
        }
    }

    public function test_isolation_table_covers_every_project_action(): void
    {
        $listed = array_keys($this->requests());
        foreach (ActionTable::all() as $name => $action) {
            if ($action->global || $action->bearer || \in_array($name, self::PUBLIC_BY_DESIGN, true)) {
                continue;
            }
            $this->assertContains($name, $listed, "\"{$name}\" ProjectIsolationTest tablosunda yok");
        }
    }

    public function test_same_keys_allowed_in_two_projects(): void
    {
        $tool = $this->browser();
        $tool->headers = ['Authorization' => 'Bearer '.$this->keyB];
        $tool->upload('report_add', ['date' => '2026-11-25', 'title' => 'B raporu', 'topics' => '[]'], ['file' => UploadedFile::fake()->createWithContent('r.pdf', self::PDF)])
            ->assertOk()->assertJsonPath('version', 1)->assertJsonPath('replaced', false);
        $tool->post('approval_add', ['date' => '2026-11-25', 'topic' => 'B', 'summary' => 'B', 'key' => 'ortak-anahtar'])->assertOk()->assertJsonMissingPath('duplicate');
        $this->b->post('fin_account_save', ['code' => '770.77', 'name' => 'B hesabı'])->assertOk();
        $this->signedIn()->post('fin_account_save', ['code' => '770.77', 'name' => 'A hesabı'])->assertOk();
        $this->assertSame(2, DB::table('pano_fin_accounts')->where('code', '770.77')->count());
    }
}
