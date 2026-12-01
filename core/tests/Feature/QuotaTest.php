<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Exceptions\ApiException;
use App\Models\Project;
use App\Services\Projects\ProjectContext;
use App\Services\Projects\Quota;
use App\Services\Reports\ReportKeys;
use App\Support\Dates;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Proje alanı: görseller, finans belgeleri ve rapor PDF'leri toplamı kotayı aşamaz. */
final class QuotaTest extends TestCase
{
    private const FULL = 'Projenin alanı doldu (0 GB). Eski raporları ya da belgeleri sil, ya da sistem yöneticisinden alan iste.';

    private function quota(int $bytes): void
    {
        Project::query()->whereKey(1)->update(['quota_bytes' => $bytes]);
    }

    public function test_boundary(): void
    {
        DB::table('pano_images')->insert(['project_id' => 1, 'file_name' => str_repeat('a', 24).'.png', 'mime' => 'image/png', 'size_bytes' => 600, 'created_at' => Dates::now()]);
        $this->quota(1000);
        app(ProjectContext::class)->run(1, fn () => app(Quota::class)->ensure(400)); // tam sınır: kabul
        try {
            app(ProjectContext::class)->run(1, fn () => app(Quota::class)->ensure(401));
            $this->fail('kota aşıldı ama kabul edildi');
        } catch (ApiException $e) {
            $this->assertSame(413, $e->status);
        }
        $this->assertSame(['quota_bytes' => 1000, 'used_bytes' => 600], app(ProjectContext::class)->run(1, fn () => app(Quota::class)->status()));
    }

    public function test_every_upload_path_checks(): void
    {
        $this->quota(1);
        $b = $this->signedIn('sahip', 'admin');
        $b->upload('upload', [], ['file' => UploadedFile::fake()->image('a.png', 20, 20)])->assertStatus(413)->assertJson(['error' => self::FULL]);

        $entry = $b->post('fin_entry_save', [
            'kind' => 'expense', 'date' => '2026-11-10', 'account_code' => '750.01', 'pay_code' => '102.01', 'amount' => '20', 'currency' => 'TRY',
            'vat_rate' => 0, 'description' => 'Sunucu', 'status' => 'paid',
        ])->assertOk()->json('entry.id');
        $b->upload('fin_file_upload', ['entry' => $entry], ['file' => UploadedFile::fake()->createWithContent('f.pdf', "%PDF-1.4\n".str_repeat('x', 200)."\n%%EOF\n")])->assertStatus(413);

        $key = app(ProjectContext::class)->run(1, fn () => app(ReportKeys::class)->create('arac', 1)['key']);
        $tool = $this->browser();
        $tool->headers = ['Authorization' => 'Bearer '.$key];
        $tool->upload('report_add', ['date' => '2026-11-25', 'title' => 'G', 'topics' => '[]'], ['file' => UploadedFile::fake()->createWithContent('r.pdf', "%PDF-1.4\n".str_repeat('x', 200)."\n%%EOF\n")])->assertStatus(413);
    }

    public function test_usage_endpoint_for_owner(): void
    {
        $this->quota(5000);
        $this->signedIn('sahip', 'admin')->get('project_usage')->assertOk()->assertJson(['quota_bytes' => 5000, 'used_bytes' => 0]);
        $this->signedIn('uye', 'editor')->get('project_usage')->assertStatus(403);
    }
}
