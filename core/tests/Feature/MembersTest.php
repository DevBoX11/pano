<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\ProjectMember;
use App\Models\User;
use App\Services\Projects\Perms;
use Illuminate\Support\Facades\DB;
use Tests\Browser;
use Tests\Concerns\CapturesMail;
use Tests\TestCase;

/** Proje sahibi ekibini kurar: üye ekler, modül yetkisi verir, çıkarır. */
final class MembersTest extends TestCase
{
    use CapturesMail;

    protected function setUp(): void
    {
        parent::setUp();
        $this->captureMail();
    }

    private function owner(): Browser
    {
        $b = $this->signedIn('sahip', 'admin');
        $b->post('reauth', ['password' => self::PASSWORD])->assertOk();

        return $b;
    }

    private function newcomer(string $name = 'ayse'): User
    {
        $u = $this->makeUser($name, 'viewer');
        ProjectMember::query()->where('user_id', $u->id)->delete();

        return $u;
    }

    public function test_add_existing_user_with_default_perms(): void
    {
        $o = $this->owner();
        $u = $this->newcomer();
        $o->post('member_add', ['who' => 'ayse'])->assertOk();
        $row = collect($o->get('members')->assertOk()->json('members'))->firstWhere('user_id', $u->id);
        $this->assertFalse($row['owner']);
        $this->assertSame(Perms::NEW_MEMBER, $row['perms']);
        $o->post('member_add', ['who' => 'ayse'])->assertStatus(409)->assertJson(['error' => 'Bu kişi zaten projede.']);
        $this->assertCount(7, $o->get('members')->json('modules'));
    }

    public function test_add_by_email_needs_mail_and_sends_invite(): void
    {
        $o = $this->owner();
        $o->post('member_add', ['who' => 'yeni@example.com'])->assertStatus(400)
            ->assertJson(['error' => 'Yeni hesaba davet göndermek için sistem yöneticisi e-posta gönderimini ayarlamalı.']);
        $o->post('mail_save', ['host' => 'smtp.hostinger.com', 'port' => 465, 'user' => 'b@alanadi.com', 'pass' => 'x', 'from_name' => 'Moganbox', 'url' => 'https://panel.alanadi.com'])->assertOk();
        $o->post('member_add', ['who' => 'yeni@example.com'])->assertOk();
        $u = User::query()->where('email', 'yeni@example.com')->firstOrFail();
        $this->assertTrue(ProjectMember::query()->where(['project_id' => 1, 'user_id' => $u->id, 'role' => 'member'])->exists());
        $this->assertCount(1, $this->sent);
        $o->post('member_add', ['who' => 'olmayan'])->assertStatus(404);
    }

    public function test_perm_change_takes_effect_on_next_request(): void
    {
        $o = $this->owner();
        $u = $this->newcomer();
        $o->post('member_add', ['who' => 'ayse'])->assertOk();
        $a = $this->signedIn('ayse');
        $a->get('fin_load')->assertOk();
        $o->post('member_update', ['user_id' => $u->id, 'perms' => ['finance' => 'none', 'board' => 'edit']])->assertOk();
        $a->get('fin_load')->assertStatus(403);
        $this->assertSame('edit', $a->get('me')->json('project.perms.board'));
    }

    public function test_last_owner_is_protected(): void
    {
        $o = $this->owner();
        $me = User::query()->where('username', 'sahip')->value('id');
        $o->post('member_update', ['user_id' => $me, 'owner' => false])->assertStatus(409)->assertJson(['error' => 'Projede en az bir sahip kalmalı.']);
        $o->post('member_remove', ['user_id' => $me])->assertStatus(409);
        $u = $this->newcomer();
        $o->post('member_add', ['who' => 'ayse'])->assertOk();
        $o->post('member_update', ['user_id' => $u->id, 'owner' => true])->assertOk();
        $o->post('member_update', ['user_id' => $me, 'owner' => false])->assertOk();
        $this->assertSame('member', ProjectMember::query()->where(['project_id' => 1, 'user_id' => $me])->value('role'));
    }

    public function test_removed_member_loses_access(): void
    {
        $o = $this->owner();
        $u = $this->newcomer();
        $o->post('member_add', ['who' => 'ayse'])->assertOk();
        $a = $this->signedIn('ayse');
        $a->get('load')->assertOk();
        $o->post('member_remove', ['user_id' => $u->id])->assertOk();
        $a->get('load')->assertStatus(403);
        $o->post('member_remove', ['user_id' => 999])->assertStatus(404);
    }

    public function test_only_owner_manages_members(): void
    {
        $m = $this->signedIn('uye', 'editor');
        foreach (['members' => 'get', 'member_add' => 'post', 'member_update' => 'post', 'member_remove' => 'post'] as $action => $how) {
            $m->{$how}($action, ['who' => 'x', 'user_id' => 1])->assertStatus(403);
        }
    }

    public function test_changes_are_audited(): void
    {
        $o = $this->owner();
        $this->newcomer();
        $o->post('member_add', ['who' => 'ayse'])->assertOk();
        $this->assertTrue(DB::table('pano_logs')->where('event', 'member_add')->where('project_id', 1)->exists());
    }
}
