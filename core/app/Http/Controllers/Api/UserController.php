<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\User;
use App\Services\Audit\AuditLog;
use App\Services\Auth\InviteLinks;
use App\Services\Auth\PasswordPolicy;
use App\Services\Auth\Passwords;
use App\Services\Auth\SessionRegistry;
use App\Services\Mail\Mailer;
use App\Services\Mail\Notices;
use App\Support\Dates;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Kullanıcı yönetimi (yalnızca yönetici). */
final class UserController extends Controller
{
    public function __construct(
        private readonly AuditLog $audit,
        private readonly Passwords $passwords,
        private readonly PasswordPolicy $policy,
        private readonly SessionRegistry $sessions,
        private readonly Mailer $mailer,
        private readonly Notices $notices,
    ) {}

    public function index(User $user): JsonResponse
    {
        $memberships = DB::table('pano_project_members as m')->join('pano_projects as p', 'p.id', '=', 'm.project_id')
            ->orderBy('p.id')->get(['m.user_id', 'p.id', 'p.name', 'm.role'])->groupBy('user_id');
        $users = User::query()->orderBy('id')->get()->map(fn (User $u) => [
            'projects' => ($memberships[$u->id] ?? collect())->map(fn ($m) => ['id' => (int) $m->id, 'name' => (string) $m->name, 'owner' => $m->role === 'owner'])->values()->all(),
            'id' => (int) $u->id, 'username' => $u->username, 'role' => $u->role, 'totp' => $u->totp_secret !== null,
            'created_at' => Dates::iso($u->created_at), 'last_login_at' => Dates::iso($u->last_login_at),
            'full_name' => $u->full_name, 'title' => $u->title, 'phone' => $u->phone, 'email' => $u->email,
            'invited' => $u->last_login_at === null && $u->reset_hash !== null && $u->reset_expires > Dates::now(),
        ]);

        return $this->ok(['users' => $users->all(), 'me' => (int) $user->id, 'mail_ready' => $this->mailer->ready()]);
    }

    /**
     * Yeni kullanıcı. İki yol var:
     *  - davet: yönetici şifre yazmaz, kullanıcıya şifresini kendisinin belirleyeceği bir bağlantı e-postayla gider (önerilen);
     *  - şifre: yönetici şifreyi kendisi yazar ve kişiye kendi yoluyla iletir.
     * Şifre hiçbir zaman e-postayla düz metin olarak gönderilmez.
     */
    public function store(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $name = trim($in->str('username'));
        $role = Role::tryFrom($in->str('role', 'user'));
        $invite = $in->flag('invite');
        if (! $this->policy->validUsername($name)) {
            $this->fail(400, PasswordPolicy::USERNAME_HINT);
        }
        if ($role === null) {
            $this->fail(400, 'Geçersiz rol.');
        }
        $info = $this->profile($in, null);
        if ($invite) {
            if (! $this->mailer->ready()) {
                $this->fail(400, 'Davet göndermek için önce Sistem sayfasından e-posta gönderimini ayarla. Ya da şifreyi kendin belirle.');
            }
            if (($info['email'] ?? null) === null) {
                $this->fail(400, 'Davet bağlantısı için kullanıcının e-posta adresini yaz.');
            }
            $password = bin2hex(random_bytes(32)); // kimsenin bilmediği geçici şifre; kişi bağlantıyla kendi şifresini belirler
        } else {
            $password = $in->str('password');
            if (($problem = $this->policy->problem($password, $name)) !== null) {
                $this->fail(400, $problem);
            }
        }
        try {
            $id = User::query()->insertGetId(['username' => $name, 'password_hash' => $this->passwords->hash($password), 'role' => $role->value, 'created_at' => Dates::now()] + $info);
        } catch (UniqueConstraintViolationException) {
            $this->fail(409, 'Bu kullanıcı adı zaten var.');
        }
        $this->audit->record('user_add', (int) $user->id, $name.' · '.$role->label().($invite ? ' · davet gönderildi' : ''));
        $target = User::query()->findOrFail($id);
        if ($invite) {
            $this->sendLink($target, $user, true);
        }

        return $this->ok(['id' => (int) $id]);
    }

    /** Şifre belirleme bağlantısını (yeniden) gönderir. */
    public function sendPasswordLink(Request $request, User $user): JsonResponse
    {
        $target = $this->target(Input::json($request));
        if (! $this->mailer->ready()) {
            $this->fail(400, 'Önce Sistem sayfasından e-posta gönderimini ayarla.');
        }
        if ((string) $target->email === '') {
            $this->fail(400, 'Bu kullanıcının e-posta adresi yok. Önce bilgilerini düzenleyip adresini ekle.');
        }
        if ($this->audit->recently('user_link', (int) $target->id, 60)) {
            $this->fail(429, 'Bağlantı az önce gönderildi. Bir dakika sonra tekrar dene.');
        }
        $this->sendLink($target, $user, $target->last_login_at === null);

        return $this->ok(['email' => $target->email]);
    }

    private function sendLink(User $target, User $by, bool $isNew): void
    {
        app(InviteLinks::class)->send($target, $by, $isNew);
    }

    /** Ad soyad, görev, telefon, e-posta: gönderilmeyen alan değişmez, boş gönderilen silinir. */
    private function profile(Input $in, ?User $target): array
    {
        $out = [];
        foreach (['full_name' => [80, 'Ad soyad'], 'title' => [80, 'Görev'], 'phone' => [32, 'Telefon']] as $key => [$max, $label]) {
            if (! $in->has($key)) {
                continue;
            }
            $v = trim(preg_replace('/\s+/u', ' ', $in->str($key)) ?? '');
            if (mb_strlen($v) > $max || preg_match('/[<>\x00-\x1F]/u', $v)) {
                $this->fail(400, "{$label} en fazla {$max} karakter olabilir ve özel işaret içeremez.");
            }
            if ($key === 'phone' && $v !== '' && ! preg_match('/^\+?[0-9 ()-]{7,20}$/', $v)) {
                $this->fail(400, 'Telefon numarası yalnızca rakam, boşluk, +, ( ) ve - içerebilir.');
            }
            $out[$key] = $v === '' ? null : $v;
        }
        if ($in->has('email')) {
            $email = mb_strtolower(trim($in->str('email')));
            if ($email !== '' && (mb_strlen($email) > 254 || filter_var($email, FILTER_VALIDATE_EMAIL) === false)) {
                $this->fail(400, 'Geçerli bir e-posta adresi yaz (ornek@alanadi.com gibi).');
            }
            $q = User::query()->whereRaw('LOWER(email) = ?', [$email]);
            if ($target) {
                $q->whereKeyNot($target->id);
            }
            if ($email !== '' && $q->exists()) {
                $this->fail(409, 'Bu e-posta adresi başka bir hesapta kayıtlı.');
            }
            $out['email'] = $email === '' ? null : $email;
        }

        return $out;
    }

    /** Rol değiştirir ve/veya şifreyi sıfırlar. */
    public function update(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $target = $this->target($in);
        $self = (int) $target->id === (int) $user->id;

        $info = $this->profile($in, $target);
        if ($info !== []) {
            $oldEmail = (string) $target->email;
            if (\array_key_exists('email', $info) && $info['email'] !== ($target->email ?: null)) {
                $info += ['reset_hash' => null, 'reset_expires' => null]; // eski adrese giden bağlantı geçersiz olsun
            }
            $target->forceFill($info)->save();
            $this->audit->record('user_update', (int) $user->id, $target->username.' · bilgiler güncellendi');
            if ($oldEmail !== '' && $oldEmail !== (string) $target->email) {
                $this->notices->emailChanged($target, $oldEmail);
            }
        }

        if ($in->has('role')) {
            $role = Role::tryFrom($in->str('role'));
            if ($role === null) {
                $this->fail(400, 'Geçersiz rol.');
            }
            if ($self && $role !== Role::Admin) {
                $this->fail(400, 'Kendi yönetici yetkini kaldıramazsın.');
            }
            if ($target->role === Role::Admin->value && $role !== Role::Admin && $this->adminCount() <= 1) {
                $this->fail(400, 'En az bir yönetici kalmalı.');
            }
            $changed = $role->value !== $target->role;
            $target->forceFill(['role' => $role->value])->save();
            if (! $self && $changed) {
                $this->sessions->revokeUser((int) $target->id); // yeni yetkiyle tekrar girsin
            }
            $this->audit->record('user_update', (int) $user->id, $target->username.' · '.$role->label());
        }

        if ($in->has('password')) {
            if (($problem = $this->policy->problem($in->str('password'), $target->username)) !== null) {
                $this->fail(400, $problem);
            }
            // Şifresi sıfırlanan hesabın diğer giriş yolları da kapanır
            $target->forceFill(['password_hash' => $this->passwords->hash($in->str('password')), 'totp_secret' => null, 'totp_recovery' => null, 'totp_last' => null])->save();
            $target->passkeys()->delete();
            if (! $self) {
                $this->sessions->revokeUser((int) $target->id);
            }
            $this->audit->record('user_update', (int) $user->id, $target->username.' · şifre sıfırlandı');
            app(Notices::class)->passwordChanged($target, 'yönetici tarafından sıfırlandı');
        }

        return $this->ok();
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        $target = $this->target(Input::json($request));
        if ((int) $target->id === (int) $user->id) {
            $this->fail(400, 'Kendi hesabını silemezsin.');
        }
        if ($target->role === Role::Admin->value && $this->adminCount() <= 1) {
            $this->fail(400, 'Son yöneticiyi silemezsin.');
        }
        // Tek sahibi olduğu proje sahipsiz kalmasın
        $sole = DB::table('pano_project_members as m')->join('pano_projects as p', 'p.id', '=', 'm.project_id')
            ->where('m.user_id', $target->id)->where('m.role', 'owner')
            ->whereNotExists(fn ($q) => $q->from('pano_project_members as o')->whereColumn('o.project_id', 'm.project_id')->where('o.role', 'owner')->where('o.user_id', '!=', $target->id))
            ->orderBy('p.name')->pluck('p.name')->all();
        if ($sole !== []) {
            $this->fail(409, 'Bu kişi şu projelerin tek sahibi: '.implode(', ', $sole).'. Önce projeye başka bir sahip ekle ya da projeyi sil.');
        }
        $target->passkeys()->delete();
        $this->sessions->revokeUser((int) $target->id);
        DB::table('pano_project_members')->where('user_id', $target->id)->delete();
        $target->delete();
        $this->audit->record('user_delete', (int) $user->id, $target->username);

        return $this->ok();
    }

    private function target(Input $in): User
    {
        return User::query()->find($in->int('id')) ?? $this->fail(404, 'Kullanıcı bulunamadı.');
    }

    private function adminCount(): int
    {
        return User::query()->where('role', Role::Admin->value)->count();
    }
}
