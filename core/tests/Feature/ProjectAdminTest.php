<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Image;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use App\Services\Mail\Mailer;
use App\Services\Projects\ProjectContext;
use App\Support\Dates;
use App\Support\PanoConfig;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\SentMessage;
use Symfony\Component\Mailer\Transport\TransportInterface;
use Symfony\Component\Mime\RawMessage;
use Tests\Browser;
use Tests\TestCase;

/** Sistem → Projeler: yalnızca sistem yöneticisi; içerik değil sayılar görür. */
final class ProjectAdminTest extends TestCase
{
    private array $sent = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutDefer();
        $box = &$this->sent;
        Mailer::$transportOverride = new class($box) implements TransportInterface
        {
            public function __construct(private array &$box) {}

            public function send(RawMessage $message, ?Envelope $envelope = null): ?SentMessage
            {
                $this->box[] = $message;

                return new SentMessage($message, $envelope ?? Envelope::create($message));
            }

            public function __toString(): string
            {
                return 'test://';
            }
        };
    }

    protected function tearDown(): void
    {
        Mailer::$transportOverride = null;
        parent::tearDown();
    }

    private function admin(): Browser
    {
        $b = $this->signedIn('sahip', 'admin');
        $b->post('reauth', ['password' => self::PASSWORD])->assertOk();

        return $b;
    }

    public function test_create_with_existing_user_and_list_shows_numbers_only(): void
    {
        $a = $this->admin();
        $a->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [['id' => 'c', 'type' => 'note', 'x' => 0, 'y' => 0, 'text' => 'GIZLI-KART']], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]]])->assertOk();
        $dev = $this->makeUser('gelistirici', 'viewer');
        $id = (int) $a->post('project_create', ['name' => 'Kuzey Oyunu', 'owner' => 'gelistirici'])->assertOk()->json('id');

        $this->assertSame('owner', ProjectMember::query()->where(['project_id' => $id, 'user_id' => $dev->id])->value('role'));
        $list = $a->get('projects')->assertOk();
        $this->assertStringNotContainsString('GIZLI-KART', $list->getContent());
        $row = collect($list->json('projects'))->firstWhere('id', $id);
        $this->assertSame('Kuzey Oyunu', $row['name']);
        $this->assertSame(['gelistirici'], $row['owners']);
        $this->assertSame(1, $row['members']);
        $this->assertSame(2147483648, $row['quota_bytes']);
        $this->assertFalse($row['frozen']);
    }

    public function test_create_with_new_email_invites_owner(): void
    {
        $a = $this->admin();
        $a->post('mail_save', ['host' => 'smtp.hostinger.com', 'port' => 465, 'user' => 'b@alanadi.com', 'pass' => 'x', 'from_name' => 'Moganbox', 'url' => 'https://panel.alanadi.com'])->assertOk();
        $id = (int) $a->post('project_create', ['name' => 'Güney', 'owner' => 'Zeynep.Kaya@Example.com'])->assertOk()->json('id');
        $u = User::query()->where('email', 'zeynep.kaya@example.com')->firstOrFail();
        $this->assertSame('user', $u->role);
        $this->assertTrue(ProjectMember::query()->where(['project_id' => $id, 'user_id' => $u->id, 'role' => 'owner'])->exists());
        $this->assertCount(1, $this->sent);
    }

    public function test_create_validation(): void
    {
        $a = $this->admin();
        $a->post('project_create', ['name' => '', 'owner' => 'sahip'])->assertStatus(400);
        $a->post('project_create', ['name' => str_repeat('a', 81), 'owner' => 'sahip'])->assertStatus(400);
        $a->post('project_create', ['name' => 'X', 'owner' => 'olmayan'])->assertStatus(404);
        $a->post('project_create', ['name' => 'X', 'owner' => 'yeni@example.com'])->assertStatus(400); // e-posta ayarlı değil
    }

    public function test_quota_and_freeze(): void
    {
        $a = $this->admin();
        $id = (int) $a->post('project_create', ['name' => 'Q', 'owner' => 'sahip'])->json('id');
        $a->post('project_update', ['id' => $id, 'quota_gb' => 5, 'name' => 'Q2'])->assertOk();
        $this->assertSame(5 * 1073741824, (int) Project::query()->find($id)->quota_bytes);
        $this->assertSame('Q2', Project::query()->find($id)->name);
        $a->post('project_update', ['id' => $id, 'quota_gb' => 0])->assertStatus(400);
        $a->post('project_update', ['id' => $id, 'quota_gb' => 101])->assertStatus(400);
        $a->post('project_freeze', ['id' => $id, 'frozen' => true])->assertOk();
        $this->assertNotNull(Project::query()->find($id)->disabled_at);
        $a->post('project_freeze', ['id' => $id, 'frozen' => false])->assertOk();
        $this->assertNull(Project::query()->find($id)->disabled_at);
    }

    public function test_delete_removes_only_that_projects_rows_and_files(): void
    {
        $a = $this->admin();
        $id = (int) $a->post('project_create', ['name' => 'Silinecek', 'owner' => 'sahip'])->json('id');
        $dir = PanoConfig::root().'/uploads';
        foreach ([1 => 'a', $id => 'b'] as $p => $ch) {
            file_put_contents($dir.'/'.str_repeat($ch, 24).'.png', 'x');
            app(ProjectContext::class)->run($p, fn () => Image::query()->insert(['file_name' => str_repeat($ch, 24).'.png', 'mime' => 'image/png', 'size_bytes' => 1, 'created_at' => Dates::now()]));
            DB::table('pano_boards')->insert(['project_id' => $p, 'name' => 'P'.$p, 'rev' => 0]);
        }
        $a->post('project_delete', ['id' => 1])->assertStatus(409);
        $a->post('project_delete', ['id' => $id])->assertOk();

        $this->assertNull(Project::query()->find($id));
        $this->assertSame(0, DB::table('pano_boards')->where('project_id', $id)->count());
        $this->assertSame(0, DB::table('pano_project_members')->where('project_id', $id)->count());
        $this->assertFileDoesNotExist($dir.'/'.str_repeat('b', 24).'.png');
        $this->assertFileExists($dir.'/'.str_repeat('a', 24).'.png');
        $this->assertGreaterThan(0, DB::table('pano_boards')->where('project_id', 1)->count());
    }

    public function test_only_system_admin(): void
    {
        $owner = $this->signedIn('uye', 'editor');
        $owner->get('projects')->assertStatus(403);
        $owner->post('project_create', ['name' => 'X', 'owner' => 'uye'])->assertStatus(403);
    }

    public function test_actions_are_audited(): void
    {
        $a = $this->admin();
        $a->post('project_create', ['name' => 'Kayıtlı', 'owner' => 'sahip'])->assertOk();
        $this->assertTrue(DB::table('pano_logs')->where('event', 'project_create')->exists());
    }

    public function test_deleting_a_user_cleans_memberships_and_protects_sole_owner(): void
    {
        $a = $this->admin();
        $dev = $this->makeUser('tekSahip', 'viewer');
        $id = (int) $a->post('project_create', ['name' => 'Tek', 'owner' => 'tekSahip'])->assertOk()->json('id');
        $a->post('user_delete', ['id' => $dev->id])->assertStatus(409)->assertJson(['error' => 'Bu kişi şu projelerin tek sahibi: Tek. Önce projeye başka bir sahip ekle ya da projeyi sil.']);
        $this->assertNotNull(User::query()->find($dev->id));

        $m = $this->makeUser('sadeceUye', 'editor');
        $a->post('user_delete', ['id' => $m->id])->assertOk();
        $this->assertSame(0, ProjectMember::query()->where('user_id', $m->id)->count());
        $this->assertSame(1, ProjectMember::query()->where('project_id', $id)->count());
    }

    public function test_owner_add_rescues_project(): void
    {
        $a = $this->admin();
        $id = (int) $a->post('project_create', ['name' => 'Kurtar', 'owner' => 'sahip'])->assertOk()->json('id');
        $yeni = $this->makeUser('yeniSahip', 'viewer');
        $a->post('project_owner_add', ['id' => $id, 'owner' => 'yeniSahip'])->assertOk();
        $this->assertSame('owner', ProjectMember::query()->where(['project_id' => $id, 'user_id' => $yeni->id])->value('role'));
        $a->post('project_owner_add', ['id' => 999, 'owner' => 'yeniSahip'])->assertStatus(404);
        $this->signedIn('uye', 'editor')->post('project_owner_add', ['id' => $id, 'owner' => 'uye'])->assertStatus(403);
    }
}
