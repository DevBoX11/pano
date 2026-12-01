<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Access;
use App\Enums\Module;
use App\Http\Actions\Action;
use App\Http\Actions\ActionTable;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Services\Projects\Perms;
use App\Services\Projects\ProjectContext;
use App\Services\Reports\ReportKeys;
use App\Support\Dates;
use Illuminate\Http\UploadedFile;
use Illuminate\Testing\TestResponse;
use Tests\Browser;
use Tests\TestCase;

/** Her proje ucu modül yetkisiyle denetlenir; sistem rolü yalnız sistem uçlarını açar. */
final class ModuleAccessTest extends TestCase
{
    private const DENIED = ['Bu işlem için yetkin yok.', 'Bu modülde silme yetkin yok.', 'Bu işlemi yalnızca proje sahibi yapabilir.'];

    /** @return array<string, Action> */
    private function projectActions(): array
    {
        return array_filter(ActionTable::all(), fn (Action $a) => ! $a->global && ! $a->bearer && $a->role !== null);
    }

    /** 1. projede yalnızca verilen yetkilere sahip, giriş yapmış üye. */
    private function member(array $perms, string $name = 'uye'): Browser
    {
        $user = $this->makeUser($name, 'viewer');
        ProjectMember::query()->where('user_id', $user->id)->update(['perms' => json_encode(Perms::normalize($perms))]);

        return $this->signedIn($name);
    }

    private function hit(Browser $b, string $name, Action $a): TestResponse
    {
        $q = ['doc' => 1];

        return $a->postOnly ? $b->post($name, ['doc' => 1], $q) : $b->get($name, $q);
    }

    private static function below(Access $a): Access
    {
        return match ($a) {
            Access::View => Access::None,
            Access::Edit => Access::View,
            Access::Delete => Access::Edit,
            Access::Owner => Access::Delete,
            Access::None => Access::None,
        };
    }

    public function test_every_session_project_action_declares_access(): void
    {
        foreach ($this->projectActions() as $name => $a) {
            $this->assertNotNull($a->level, "$name uç yetkisi tanımsız");
        }
    }

    public function test_level_below_required_is_403_and_required_level_passes(): void
    {
        $i = 0;
        foreach ($this->projectActions() as $name => $a) {
            $module = $a->module === 'doc' ? Module::Gdd : $a->module;
            if ($module === null && $a->level === Access::View) {
                continue; // her üyeye açık uç (bildirimler): üye olmayanı ayrı test denetler
            }
            $low = self::below($a->level);
            $lowPerms = $a->level === Access::Owner ? Perms::LEGACY_EDITOR + array_fill_keys(array_column(Module::cases(), 'value'), 'delete')
                : ($module ? [$module->value => $low->value] : []);
            $denied = $this->hit($this->member($lowPerms, 'az'.$i), $name, $a);
            $this->assertSame(403, $denied->getStatusCode(), "$name: yetersiz seviyede 403 beklenir");
            $this->assertContains($denied->json('error'), self::DENIED, $name);

            if ($a->level !== Access::Owner && $module !== null) {
                $ok = $this->hit($this->member([$module->value => $a->level->value], 'tam'.$i), $name, $a);
                $this->assertNotContains($ok->json('error'), self::DENIED, "$name: yeterli seviyede geçmeli");
            }
            $i++;
        }
        $this->assertGreaterThan(50, $i);
    }

    public function test_member_only_actions_refuse_non_members(): void
    {
        $u = $this->makeUser('disari', 'viewer');
        ProjectMember::query()->where('user_id', $u->id)->delete();
        $this->signedIn('disari')->get('notifications')->assertStatus(403);
    }

    public function test_doc_module_follows_doc_number(): void
    {
        $b = $this->member(['tasks' => 'view']);
        $b->get('doc_load', ['doc' => 2])->assertOk();
        $b->get('doc_load', ['doc' => 1])->assertStatus(403);
    }

    public function test_doc_module_cannot_be_spoofed_through_query(): void
    {
        $b = $this->member(['gdd' => 'edit', 'tasks' => 'view']);
        // Denetleyici POST'ta gövdedeki belgeye yazar; yetki de gövdeye bakmalı
        $b->post('doc_save', ['doc' => 2, 'rev' => 0, 'data' => ['tasks' => []]], ['doc' => 1])->assertStatus(403);
    }

    public function test_owner_passes_owner_actions(): void
    {
        $this->signedIn('sahip', 'admin')->get('report_keys')->assertOk();
    }

    public function test_system_user_cannot_call_admin_actions(): void
    {
        $b = $this->member(Perms::LEGACY_EDITOR);
        $b->get('users')->assertStatus(403);
        $b->get('me')->assertOk();
        $this->assertSame('user', $b->get('me')->json('role'));
    }

    public function test_frozen_project_blocks_writes(): void
    {
        $owner = $this->signedIn('sahip', 'admin');
        $key = app(ProjectContext::class)->run(1, fn () => app(ReportKeys::class)->create('arac', 1)['key']);
        Project::query()->whereKey(1)->update(['disabled_at' => Dates::now()]);

        $owner->get('load')->assertOk();
        $owner->post('save', ['rev' => 0, 'data' => ['v' => 2, 'cards' => [], 'links' => [], 'view' => ['x' => 0, 'y' => 0, 'z' => 1]]])
            ->assertStatus(423)->assertJson(['error' => 'Bu proje donduruldu; yalnızca okunabilir.']);
        $program = $this->browser();
        $program->headers = ['Authorization' => 'Bearer '.$key];
        $program->upload('report_add', ['date' => '2026-11-25', 'title' => 't', 'topics' => '[]'], ['file' => UploadedFile::fake()->createWithContent('r.pdf', "%PDF-1.4\n".str_repeat('x', 200)."\n%%EOF\n")])
            ->assertStatus(423);
    }
}
