<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Project;
use App\Models\ProjectMember;
use App\Support\Dates;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;
use ZipArchive;

/** Tam yedek (bütün projeler) ve kayıtların ayrılması. */
final class FullBackupAndLogsTest extends TestCase
{
    public function test_full_backup_has_one_zip_per_project(): void
    {
        $a = $this->signedIn('sahip', 'admin');
        $a->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [['id' => 'c', 'type' => 'note', 'x' => 0, 'y' => 0, 'text' => 'A-KARTI']], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]]])->assertOk();
        Project::query()->create(['id' => 2, 'name' => 'B oyunu', 'created_at' => Dates::now()]);
        DB::table('pano_boards')->insert(['project_id' => 2, 'name' => 'B', 'rev' => 0, 'data' => '{"cards":[{"id":"x","text":"B-KARTI"}],"links":[]}']);

        $path = $a->get('full_backup')->assertOk()->baseResponse->getFile()->getPathname();
        $zip = new ZipArchive;
        $this->assertTrue($zip->open($path) === true);
        $index = json_decode((string) $zip->getFromName('index.json'), true);
        $this->assertSame([1, 2], array_column($index['projects'], 'id'));
        $inner = [];
        foreach ($index['projects'] as $p) {
            $inner[$p['id']] = (string) $zip->getFromName($p['file']);
        }
        $zip->close();
        foreach ([1 => ['A-KARTI', 'B-KARTI'], 2 => ['B-KARTI', 'A-KARTI']] as $id => [$has, $not]) {
            $tmp = tempnam(sys_get_temp_dir(), 'ic');
            file_put_contents($tmp, $inner[$id]);
            $z = new ZipArchive;
            $z->open($tmp);
            $json = (string) $z->getFromName('moganbox-yedek.json');
            $z->close();
            $this->assertStringContainsString($has, $json);
            $this->assertStringNotContainsString($not, $json);
        }
        $this->signedIn('uye', 'editor')->get('full_backup')->assertStatus(403);
    }

    public function test_logs_are_split(): void
    {
        $a = $this->signedIn('sahip', 'admin');
        $a->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]]])->assertOk();
        $system = array_column($a->get('logs')->assertOk()->json('logs'), 'event');
        $project = array_column($a->get('project_logs')->assertOk()->json('logs'), 'event');
        $this->assertContains('login_ok', $system);
        $this->assertNotContains('save', $system);
        $this->assertContains('save', $project);
        $this->assertNotContains('login_ok', $project);

        // Başka projenin sahibi bu projenin kayıtlarını görmez
        Project::query()->create(['id' => 2, 'name' => 'B', 'created_at' => Dates::now()]);
        $b = $this->makeUser('bsahip', 'viewer');
        ProjectMember::query()->where('user_id', $b->id)->update(['project_id' => 2, 'role' => 'owner']);
        $this->assertNotContains('save', array_column($this->signedIn('bsahip')->get('project_logs')->assertOk()->json('logs'), 'event'));
        $this->signedIn('uye', 'editor')->get('project_logs')->assertStatus(403);
    }
}
