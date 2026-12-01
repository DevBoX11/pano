<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Board;
use App\Models\Image;
use App\Models\Meta;
use App\Services\Crypto\Sealer;
use App\Support\PanoConfig;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;
use ZipArchive;

final class SystemTest extends TestCase
{
    private function png(): UploadedFile
    {
        $img = imagecreatetruecolor(4, 3);
        ob_start();
        imagepng($img);
        $path = tempnam(sys_get_temp_dir(), 'img');
        file_put_contents($path, ob_get_clean());

        return new UploadedFile($path, 'kurbağa.png', 'image/png', null, true);
    }

    public function test_image_upload_and_serving(): void
    {
        $b = $this->signedIn();
        $url = $b->upload('upload', [], ['file' => $this->png()])->assertOk()->json('url');
        $this->assertMatchesRegularExpression('/^api\.php\?action=image&f=[a-f0-9]{24}\.png$/', $url);
        $name = substr($url, strpos($url, 'f=') + 2);
        $this->assertSame(1, Image::query()->where('file_name', $name)->count());
        $b->get('image', ['f' => $name])->assertOk()->assertHeader('Content-Type', 'image/png')->assertHeader('Cache-Control', 'immutable, max-age=31536000, private');
        $this->browser()->get('image', ['f' => $name])->assertStatus(401);
        $b->get('image', ['f' => '../config.php'])->assertStatus(404);

        $fake = UploadedFile::fake()->createWithContent('x.png', '<?php echo 1;');
        $b->upload('upload', [], ['file' => $fake])->assertStatus(415);
        $token = $b->post('share_create', ['days' => 0])->json('token');
        // Paylaşımla yalnızca paylaşılan panodaki görseller açılır
        $this->browser()->get('image', ['f' => $name, 's' => $token])->assertStatus(404);
        $b->post('save', ['rev' => (int) $b->get('load')->json('rev'), 'data' => ['v' => 2, 'cards' => [['id' => 'g', 'type' => 'image', 'src' => $url, 'url' => 'javascript:alert(1)']], 'links' => []]])->assertOk();
        $this->browser()->get('image', ['f' => $name, 's' => $token])->assertOk();
        $this->assertSame('', $b->get('load')->json('data.cards.0.url'));
    }

    public function test_data_backup_round_trip(): void
    {
        $b = $this->signedIn();
        $b->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [['id' => 'a', 'text' => 'yedekte']], 'links' => []]]);
        $b->post('doc_save', ['rev' => 0, 'data' => ['sections' => [['id' => 's']]]]);
        $b->upload('upload', [], ['file' => $this->png()]);

        $response = $b->get('backup_download')->assertOk()->assertHeader('Content-Type', 'application/zip');
        $zipPath = $response->baseResponse->getFile()->getPathname();
        $copy = tempnam(sys_get_temp_dir(), 'bk');
        copy($zipPath, $copy);
        $zip = new ZipArchive;
        $zip->open($copy);
        $meta = json_decode($zip->getFromName('moganbox-yedek.json'), true);
        $this->assertSame(['app' => 'moganbox-pano', 'kind' => 'data-backup'], array_intersect_key($meta, ['app' => 1, 'kind' => 1]));
        $this->assertSame(1, $meta['boards'][0]['id']);
        $this->assertSame(1, $zip->count() - 1, 'bir görsel');
        $zip->close();

        // Yedekten sonra pano değişir, yedek geri yüklenir
        $b->post('save', ['rev' => 1, 'data' => ['v' => 2, 'cards' => [], 'links' => []]]);
        $file = new UploadedFile($copy, 'yedek.zip', 'application/zip', null, true);
        $b->upload('backup_restore', ['password' => 'yanlış'], ['file' => $file])->assertStatus(403);
        $b->upload('backup_restore', ['password' => self::PASSWORD], ['file' => new UploadedFile($copy, 'yedek.zip', 'application/zip', null, true)])
            ->assertOk()->assertJson(['boards' => 1, 'docs' => 1, 'images' => 0]); // boş belge (görev tahtası) yedekte atlanır
        $this->assertSame('yedekte', $b->get('load')->json('data.cards.0.text'));
        $this->assertSame(3, (int) Board::query()->value('rev'));

        $bad = UploadedFile::fake()->createWithContent('baska.zip', 'zip değil');
        $b->upload('backup_restore', ['password' => self::PASSWORD], ['file' => $bad])->assertStatus(400);
    }

    public function test_system_info_and_security_fix(): void
    {
        $b = $this->signedIn();
        file_put_contents(PanoConfig::root().'/install.php', '<?php');
        chmod(PanoConfig::file(), 0644);
        $info = $b->get('sys_info')->assertOk()->json();
        $this->assertSame(config('pano.version'), $info['version']);
        $this->assertSame(config('pano.schema'), $info['schema']);
        $this->assertStringStartsWith('Laravel 13.', $info['framework']);
        $checks = array_column($info['security'], 'ok', 'id');
        $this->assertFalse($checks['install']);
        $this->assertFalse($checks['config']);
        $this->assertTrue($checks['crypto']);
        $this->assertNull($info['github']);

        $fixed = $b->post('sec_fix')->assertOk()->json();
        $this->assertSame(['install.php silindi', 'config.php izinleri 600 yapıldı'], $fixed['done']);
        $this->assertFileDoesNotExist(PanoConfig::root().'/install.php');
        $this->assertTrue(array_column($fixed['security'], 'ok', 'id')['config']);
    }

    public function test_github_connection_stores_sealed_token(): void
    {
        Http::fake([
            'api.pwnedpasswords.com/*' => Http::response(''),
            'api.github.com/repos/ornek/panel/releases/latest' => Http::response(['tag_name' => 'v9.1.0', 'body' => 'Yeni', 'published_at' => '2026-12-01T00:00:00Z', 'assets' => [['id' => 7, 'name' => 'moganbox-panel-v9.1.0.zip', 'size' => 100]]]),
            'api.github.com/repos/ornek/panel' => Http::response(['id' => 1]),
        ]);
        $b = $this->signedIn();
        $token = 'github_pat_'.str_repeat('A', 40);
        $b->post('gh_connect', ['password' => self::PASSWORD, 'repo' => 'https://github.com/ornek/panel.git', 'token' => 'abc'])->assertStatus(400);
        $check = $b->post('gh_connect', ['password' => self::PASSWORD, 'repo' => 'https://github.com/ornek/panel.git', 'token' => $token])->assertOk()->json('check');
        $this->assertSame(['latest' => '9.1.0', 'newer' => true, 'asset_id' => 7], array_intersect_key($check, ['latest' => 1, 'newer' => 1, 'asset_id' => 1]));
        $this->assertNotSame($token, Meta::read('gh_token'));
        $this->assertSame($token, app(Sealer::class)->unseal(Meta::read('gh_token')));
        Http::assertSent(fn ($r) => $r->hasHeader('Authorization', 'Bearer '.$token) && str_starts_with($r->url(), 'https://api.github.com/'));
        $this->assertSame('…AAAA', $b->get('sys_info')->json('github.token_hint'));
        $b->post('gh_check', ['auto' => true])->assertOk()->assertJson(['check' => ['latest' => '9.1.0']]);
        $b->post('gh_disconnect', ['password' => self::PASSWORD])->assertOk();
        $this->assertNull(Meta::read('gh_token'));
        $b->post('gh_check', [])->assertExactJson(['ok' => true, 'check' => null]);
    }

    public function test_unfurl_refuses_private_addresses(): void
    {
        $b = $this->signedIn();
        foreach (['http://127.0.0.1/', 'http://10.0.0.5/admin', 'http://169.254.169.254/latest/meta-data/', 'file:///etc/passwd', 'gopher://x', 'http://[::1]/'] as $url) {
            $b->post('unfurl', ['url' => $url])->assertStatus(400)->assertJson(['error' => 'Bu adrese ulaşılamıyor.']);
        }
        Http::assertNothingSent();
    }
}
