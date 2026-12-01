<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Reports\ReportFiles;
use Illuminate\Http\UploadedFile;
use Tests\Browser;
use Tests\TestCase;

final class ReportTest extends TestCase
{
    private const TOPICS = '[{"name":"Harita","items":["Kıyı yolu","Fener burnu"]},{"name":"Arayüz","items":["Envanter"]}]';

    /** Rapor aracı gibi davranan istemci: çerezi ve X-Pano başlığı yok, yalnızca rapor anahtarı. */
    private function program(?string $key): Browser
    {
        $b = $this->browser();
        $b->headers = $key !== null ? ['Authorization' => 'Bearer '.$key] : [];

        return $b;
    }

    private function pdf(string $body = 'gün raporu', string $name = 'rapor.pdf'): UploadedFile
    {
        $content = "%PDF-1.4\n%âãÏÓ\n1 0 obj << /Type /Catalog >> endobj\n% ".$body."\ntrailer << /Root 1 0 R >>\n%%EOF\n";

        return UploadedFile::fake()->createWithContent($name, $content);
    }

    private function newKey(?Browser $admin = null, string $name = 'Günlük rapor aracı'): string
    {
        return (string) ($admin ?? $this->signedIn())->post('report_key_create', ['name' => $name])->assertOk()->json('key');
    }

    private function send(string $key, array $fields = [], ?UploadedFile $file = null)
    {
        return $this->program($key)->upload('report_add', $fields + ['date' => '2026-11-25', 'title' => 'Günlük rapor', 'topics' => self::TOPICS], ['file' => $file ?? $this->pdf()]);
    }

    public function test_admin_creates_a_key_shown_once_and_stored_as_hash(): void
    {
        $admin = $this->signedIn();
        $key = $this->newKey($admin);
        $this->assertMatchesRegularExpression('/^mgr_[A-Za-z0-9_-]{40,}$/', $key);
        $this->assertDatabaseHas('pano_report_keys', ['key_hash' => hash('sha256', $key), 'hint' => substr($key, -4)]);
        $this->assertDatabaseMissing('pano_report_keys', ['key_hash' => $key]);

        $res = $admin->get('report_keys')->assertOk()->assertJsonPath('max', 100 * 1024 * 1024);
        $this->assertIsInt($res->json('server_limit'));
        $list = $res->json('keys');
        $this->assertCount(1, $list);
        $this->assertStringNotContainsString($key, (string) json_encode($list));
        $this->assertSame('report_key_create', $admin->get('project_logs')->json('logs.0.event'));

        $this->signedIn('ali', 'editor')->post('report_key_create', ['name' => 'x'])->assertStatus(403);
        $this->signedIn('ali', 'editor')->get('report_keys')->assertStatus(403);
    }

    public function test_program_uploads_a_report_without_session_or_origin_header(): void
    {
        $admin = $this->signedIn();
        $key = $this->newKey($admin);
        $r = $this->send($key)->assertOk()->assertJsonPath('ok', true)->assertJsonPath('version', 1)->assertJsonPath('replaced', false);
        $id = $r->json('id');
        $this->assertStringEndsWith('/api.php?action=report_file&id='.$id, $r->json('url'));
        // Anahtarlı istekte oturum açılmaz, çerez verilmez
        $this->assertSame([], $r->headers->getCookies());

        $viewer = $this->signedIn('ayse', 'viewer');
        $list = $viewer->get('reports')->assertOk()->json('reports');
        $this->assertSame('2026-11-25', $list[0]['date']);
        $this->assertSame('Harita', $list[0]['topics'][0]['name']);
        $this->assertSame(['Kıyı yolu', 'Fener burnu'], $list[0]['topics'][0]['items']);

        $file = $viewer->get('report_file', ['id' => $id])->assertOk();
        $this->assertSame('application/pdf', $file->headers->get('Content-Type'));
        $this->assertStringContainsString('inline', (string) $file->headers->get('Content-Disposition'));
        $this->assertStringContainsString('attachment', (string) $viewer->get('report_file', ['id' => $id, 'download' => 1])->headers->get('Content-Disposition'));

        // Giriş yapmamış biri PDF'i göremez; dosya web'den doğrudan açılamaz
        $this->browser()->get('report_file', ['id' => $id])->assertStatus(401);
        $this->browser()->get('reports')->assertStatus(401);
        $this->assertFileExists(app(ReportFiles::class)->directory().'/.htaccess');
        $this->assertStringContainsString('Require all denied', (string) file_get_contents(app(ReportFiles::class)->directory().'/.htaccess'));
        $this->assertDatabaseHas('pano_logs', ['event' => 'report_add', 'user_id' => null]);
    }

    public function test_same_day_upload_keeps_the_old_pdf_as_a_version(): void
    {
        $key = $this->newKey();
        $id = $this->send($key, [], $this->pdf('ilk'))->json('id');
        $this->send($key, ['title' => 'Düzeltilmiş rapor'], $this->pdf('ikinci'))->assertOk()->assertJsonPath('id', $id)->assertJsonPath('version', 2)->assertJsonPath('replaced', true);
        // Aynı PDF tekrar gelirse yeni sürüm açılmaz
        $this->send($key, ['title' => 'Düzeltilmiş rapor'], $this->pdf('ikinci'))->assertOk()->assertJsonPath('version', 2)->assertJsonPath('replaced', false);

        $viewer = $this->signedIn('ayse', 'viewer');
        $report = $viewer->get('reports')->json('reports.0');
        $this->assertSame('Düzeltilmiş rapor', $report['title']);
        $this->assertCount(1, $report['versions']);
        $this->assertSame(1, $report['versions'][0]['version']);
        $this->assertSame('Günlük rapor', $report['versions'][0]['title']);

        $old = $viewer->get('report_file', ['id' => $id, 'v' => $report['versions'][0]['id']])->assertOk();
        $this->assertStringContainsString('ilk', (string) file_get_contents($old->baseResponse->getFile()->getPathname()));
        $this->assertStringContainsString('rapor-2026-11-25-s1.pdf', (string) $old->headers->get('Content-Disposition'));
        $current = $viewer->get('report_file', ['id' => $id])->assertOk();
        $this->assertStringContainsString('ikinci', (string) file_get_contents($current->baseResponse->getFile()->getPathname()));
        $this->assertCount(2, app(ReportFiles::class)->files());
    }

    public function test_upload_is_validated(): void
    {
        $key = $this->newKey();
        // Adı .pdf ama içeriği PNG
        $this->send($key, [], UploadedFile::fake()->image('sahte.pdf', 20, 20))->assertStatus(415)->assertJsonPath('ok', false);
        $this->send($key, [], UploadedFile::fake()->createWithContent('yarim.pdf', "%PDF-1.4\n".str_repeat('x', 200)))->assertStatus(415);
        $this->send($key, [], UploadedFile::fake()->create('buyuk.pdf', 100 * 1024 + 1, 'application/pdf'))->assertStatus(413);
        $this->send($key, ['date' => '2026-02-30'])->assertStatus(400)->assertJsonPath('error', '"date" YYYY-MM-DD biçiminde geçerli bir tarih olmalı.');
        $this->send($key, ['date' => '25.11.2026'])->assertStatus(400);
        $this->send($key, ['title' => '  '])->assertStatus(400);
        $this->send($key, ['topics' => '{"name":"Harita"}'])->assertStatus(400);
        $this->send($key, ['topics' => '[{"name":"Harita","items":"tek"}]'])->assertStatus(400);
        $this->program($key)->upload('report_add', ['date' => '2026-11-25', 'title' => 'x'])->assertStatus(400);
        $this->program($key)->get('report_add')->assertStatus(405);
        $this->assertSame([], app(ReportFiles::class)->files());
    }

    public function test_key_is_required_and_only_works_on_the_two_endpoints(): void
    {
        $admin = $this->signedIn();
        $key = $this->newKey($admin);

        $this->send('')->assertStatus(401);
        $this->program(null)->upload('report_add', ['date' => '2026-11-25', 'title' => 'x'], ['file' => $this->pdf()])->assertStatus(401);
        $this->send('mgr_yanlis')->assertStatus(401);
        // Oturum çerezi anahtarın yerine geçmez
        $admin->upload('report_add', ['date' => '2026-11-25', 'title' => 'x', 'topics' => '[]'], ['file' => $this->pdf()])->assertStatus(401);

        // Anahtar başka hiçbir işlemde geçmez; oturumla birlikte gelse bile
        foreach (['reports', 'me', 'users', 'report_keys', 'load'] as $action) {
            $this->program($key)->get($action)->assertStatus(403);
        }
        $this->program($key)->post('report_key_create', ['name' => 'x'])->assertStatus(403);
        $admin->headers['Authorization'] = 'Bearer '.$key;
        $admin->get('reports')->assertStatus(403);
        unset($admin->headers['Authorization']);

        $id = $admin->get('report_keys')->json('keys.0.id');
        $admin->post('report_key_revoke', ['id' => $id])->assertOk()->assertJsonCount(0, 'keys');
        $this->send($key)->assertStatus(401);
        $this->assertSame('report_key_fail', $admin->get('logs')->json('logs.0.event'));
    }

    public function test_wrong_keys_and_busy_keys_are_rate_limited(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->program('mgr_yanlis'.$i)->post('approval_add', ['date' => '2026-11-25'])->assertStatus(401);
        }
        $this->program('mgr_yanlis')->post('approval_add', ['date' => '2026-11-25'])->assertStatus(429);

        $this->app['cache']->flush();
        $key = $this->newKey();
        for ($i = 0; $i < 30; $i++) {
            $this->program($key)->post('approval_add', ['date' => '2026-11-25', 'topic' => 'Test', 'summary' => 'Deneme', 'key' => 'k'.$i])->assertOk();
        }
        $this->program($key)->post('approval_add', ['date' => '2026-11-25', 'topic' => 'Test', 'summary' => 'Deneme', 'key' => 'k31'])->assertStatus(429);
    }

    public function test_approvals_are_idempotent_and_filterable(): void
    {
        $key = $this->newKey();
        $body = ['date' => '2026-11-24', 'topic' => 'Harita', 'summary' => 'Kıyı yolu genişletildi', 'commit' => 'A1B2C3D', 'key' => 'rapor-2026-11-24:1'];
        $id = $this->program($key)->post('approval_add', $body)->assertOk()->assertJsonPath('ok', true)->json('id');
        $this->program($key)->post('approval_add', ['summary' => 'farklı metin'] + $body)->assertOk()->assertJsonPath('id', $id)->assertJsonPath('duplicate', true);
        $this->assertDatabaseCount('pano_approvals', 1);
        $this->assertDatabaseHas('pano_approvals', ['id' => $id, 'commit' => 'a1b2c3d', 'summary' => 'Kıyı yolu genişletildi']);

        $this->program($key)->post('approval_add', ['date' => '2026-11-25', 'topic' => 'Arayüz', 'summary' => 'Envanter', 'key' => 'k2'])->assertOk();
        $this->program($key)->post('approval_add', ['date' => '2026-11-20', 'topic' => 'Harita', 'summary' => 'Fener', 'commit' => '0123456789abcdef0123456789abcdef01234567', 'key' => 'k3'])->assertOk();

        foreach ([
            ['topic' => '', 'error' => '"topic" boş olamaz.'],
            ['summary' => ''],
            ['commit' => 'main'],
            ['key' => ''],
            ['key' => 'boşluk var'],
            ['date' => '2026-13-01'],
        ] as $bad) {
            $this->program($key)->post('approval_add', array_diff_key($bad, ['error' => 1]) + ['key' => 'yeni'] + $body)->assertStatus(400)->assertJsonPath('ok', false);
        }

        $viewer = $this->signedIn('ayse', 'viewer');
        $all = $viewer->get('approvals')->assertOk();
        $this->assertSame(3, $all->json('total'));
        $this->assertSame(['2026-11-25', '2026-11-24', '2026-11-20'], array_column($all->json('items'), 'date'));
        $this->assertSame(['Arayüz', 'Harita'], $all->json('topics'));
        $this->assertSame(2, $viewer->get('approvals', ['topic' => 'Harita'])->json('total'));
        $this->assertSame(['2026-11-24'], array_column($viewer->get('approvals', ['from' => '2026-11-21', 'to' => '2026-11-24'])->json('items'), 'date'));
        $viewer->get('approvals', ['from' => 'dün'])->assertStatus(400);

        $viewer->post('approval_delete', ['id' => $id])->assertStatus(403);
        $this->signedIn('ali', 'editor')->post('approval_delete', ['id' => $id])->assertStatus(403);
        $admin = $this->signedIn();
        $admin->post('approval_delete', ['id' => $id])->assertOk();
        $this->assertDatabaseCount('pano_approvals', 2);
        $this->assertSame('approval_delete', $admin->get('project_logs')->json('logs.0.event'));
    }

    public function test_only_admin_deletes_reports_with_their_files(): void
    {
        $key = $this->newKey();
        $id = $this->send($key, [], $this->pdf('a'))->json('id');
        $this->send($key, [], $this->pdf('b'));
        $this->assertCount(2, app(ReportFiles::class)->files());

        $this->signedIn('ali', 'editor')->post('report_delete', ['id' => $id])->assertStatus(403);
        $this->signedIn('ayse', 'viewer')->post('report_delete', ['id' => $id])->assertStatus(403);
        $this->signedIn()->post('report_delete', ['id' => $id])->assertOk()->assertJsonCount(0, 'reports');
        $this->assertSame([], app(ReportFiles::class)->files());
        $this->assertDatabaseCount('pano_report_versions', 0);
    }

    public function test_backup_carries_reports_and_approvals_but_not_keys(): void
    {
        $admin = $this->signedIn();
        $key = $this->newKey($admin);
        $id = $this->send($key, [], $this->pdf('ilk'))->json('id');
        $this->send($key, [], $this->pdf('ikinci'));
        $this->program($key)->post('approval_add', ['date' => '2026-11-25', 'topic' => 'Test', 'summary' => 'Yedek', 'key' => 'y1'])->assertOk();

        $zipPath = $admin->get('backup_download')->assertOk()->baseResponse->getFile()->getPathname();
        $copy = (string) tempnam(sys_get_temp_dir(), 'rap');
        copy($zipPath, $copy);
        $zip = new \ZipArchive;
        $zip->open($copy);
        $json = (string) $zip->getFromName('moganbox-yedek.json');
        $pdfs = array_filter(array_map(fn ($i) => (string) $zip->getNameIndex($i), range(0, $zip->numFiles - 1)), fn ($n) => str_starts_with($n, 'reports/'));
        $zip->close();
        $meta = json_decode($json, true);
        $this->assertCount(1, $meta['reports']['pano_reports']);
        $this->assertCount(1, $meta['reports']['pano_report_versions']);
        $this->assertCount(1, $meta['reports']['pano_approvals']);
        $this->assertCount(2, $pdfs);
        $this->assertStringNotContainsString(hash('sha256', $key), $json);

        $admin->post('report_delete', ['id' => $id])->assertOk();
        $this->assertSame([], app(ReportFiles::class)->files());
        $admin->upload('backup_restore', ['password' => self::PASSWORD], ['file' => new UploadedFile($copy, 'yedek.zip', 'application/zip', null, true)])->assertOk();
        $report = $admin->get('reports')->json('reports.0');
        $this->assertSame(2, $report['version']);
        $this->assertCount(1, $report['versions']);
        $admin->get('report_file', ['id' => $report['id'], 'v' => $report['versions'][0]['id']])->assertOk();
        $this->assertCount(2, app(ReportFiles::class)->files());
    }

    public function test_limits_read_php_size_notation(): void
    {
        $this->assertSame(128 * 1024 * 1024, ReportFiles::bytes('128M'));
        $this->assertSame(2 * 1024 ** 3, ReportFiles::bytes('2G'));
        $this->assertSame(512 * 1024, ReportFiles::bytes('512k'));
        $this->assertSame(0, ReportFiles::bytes(''));
        // 100 MB'a kadar PDF kabul edilir (sunucu sınırı ayrı)
        $this->send($this->newKey(), [], UploadedFile::fake()->createWithContent('rapor.pdf', "%PDF-1.4\n".str_repeat('x', 200)."\n%%EOF\n"))->assertOk();
    }
}
