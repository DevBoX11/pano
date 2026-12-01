<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Http\Resources\Profile;
use App\Models\Passkey;
use App\Models\User;
use App\Services\Audit\AuditLog;
use App\Services\Auth\PasswordPolicy;
use App\Services\Auth\Passwords;
use App\Services\Auth\RecoveryCodes;
use App\Services\Auth\SessionRegistry;
use App\Services\Auth\Totp;
use App\Services\Auth\WebAuthn;
use App\Services\Crypto\Sealer;
use App\Services\Mail\Notices;
use App\Services\Projects\ProjectAccess;
use App\Support\Text;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Kullanıcının kendi hesabı: şifre, açık oturumlar, geçiş anahtarları, iki adımlı doğrulama. */
final class AccountController extends Controller
{
    public function __construct(private readonly AuditLog $audit, private readonly Passwords $passwords, private readonly Notices $notices) {}

    public function show(User $user): JsonResponse
    {
        return $this->ok(Profile::of($user));
    }

    /** Etkin projeyi değiştirir: yalnızca üyesi olduğu proje. */
    public function switchProject(Request $request, User $user): JsonResponse
    {
        $id = Input::json($request)->int('id');
        if (ProjectAccess::member($user, $id) === null) {
            $this->fail(404, 'Bu projeye üye değilsin.');
        }
        $request->session()->put('project_id', $id);

        return $this->ok(['me' => Profile::of($user)]);
    }

    public function changePassword(Request $request, User $user, PasswordPolicy $policy, SessionRegistry $sessions): JsonResponse
    {
        $in = Input::json($request);
        $this->passwords->confirm($user, $in->str('current'));
        $new = $in->str('new');
        if (($problem = $policy->problem($new, $user->username)) !== null) {
            $this->fail(400, $problem);
        }
        $user->forceFill(['password_hash' => $this->passwords->hash($new)])->save();
        $request->session()->migrate(true);
        $revoked = $sessions->revokeUser((int) $user->id, keepCurrent: true); // diğer cihazlardaki oturumlar kapanır
        $this->audit->record('password_change', (int) $user->id, $revoked ? "{$revoked} cihazdan çıkış yapıldı" : '');
        $this->notices->passwordChanged($user);

        return $this->ok(['revoked' => $revoked]);
    }

    /** Hassas bir işlemden önce şifreyi yeniden doğrular; 10 dakika boyunca tekrar sorulmaz. */
    public function reauth(Request $request, User $user): JsonResponse
    {
        $this->passwords->confirm($user, Input::json($request)->str('password'));
        $this->audit->record('reauth', (int) $user->id);

        return $this->ok();
    }

    /* ---------- e-posta ---------- */

    /** Adresi ekler, değiştirir ya da (boş gönderilirse) kaldırır. Sıfırlama bağlantıları buraya gittiği için şifre sorulur. */
    public function saveEmail(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $this->passwords->confirm($user, $in->str('password'));
        $email = mb_strtolower(trim($in->str('email')));
        if ($email !== '' && (mb_strlen($email) > 254 || filter_var($email, FILTER_VALIDATE_EMAIL) === false)) {
            $this->fail(400, 'Geçerli bir e-posta adresi yaz (ornek@alanadi.com gibi).');
        }
        if ($email !== '' && User::query()->whereKeyNot($user->id)->whereRaw('LOWER(email) = ?', [$email])->exists()) {
            $this->fail(409, 'Bu adres başka bir hesapta kayıtlı.');
        }
        $old = (string) $user->email;
        $user->forceFill(['email' => $email === '' ? null : $email, 'reset_hash' => null, 'reset_expires' => null])->save();
        $this->audit->record('email_change', (int) $user->id, $email === '' ? 'kaldırıldı' : 'güncellendi');
        if ($old !== '' && $old !== $email) {
            $this->notices->emailChanged($user, $old);
        }

        return $this->ok(['email' => $user->email]);
    }

    public function saveAlerts(Request $request, User $user): JsonResponse
    {
        $on = Input::json($request)->flag('on');
        $user->forceFill(['alerts' => $on])->save();

        return $this->ok(['alerts' => $on]);
    }

    /* ---------- açık oturumlar ---------- */

    public function sessions(User $user, SessionRegistry $sessions): JsonResponse
    {
        return $this->ok(['sessions' => $sessions->list((int) $user->id)]);
    }

    public function revokeSession(Request $request, User $user, SessionRegistry $sessions): JsonResponse
    {
        $in = Input::json($request);
        if ($in->flag('others')) {
            $revoked = $sessions->revokeUser((int) $user->id, keepCurrent: true);
            $this->audit->record('session_revoke', (int) $user->id, "diğer {$revoked} oturum");

            return $this->ok(['revoked' => $revoked]);
        }
        $id = $in->str('id');
        if (! preg_match('/^[a-f0-9]{16}$/', $id)) {
            $this->fail(400, 'Geçersiz oturum.');
        }
        $revoked = $sessions->revokeByPrefix((int) $user->id, $id);
        $this->audit->record('session_revoke', (int) $user->id, $id);

        return $this->ok(['revoked' => $revoked]);
    }

    /* ---------- geçiş anahtarları ---------- */

    public function passkeys(User $user): JsonResponse
    {
        $passkeys = $user->passkeys()->orderBy('id')->get(['id', 'name', 'created_at', 'last_used_at'])
            ->map(fn (Passkey $p) => ['id' => (int) $p->id, 'name' => $p->name, 'created_at' => $p->created_at, 'last_used_at' => $p->last_used_at]);

        return $this->ok(['passkeys' => $passkeys->all()]);
    }

    public function passkeyOptions(Request $request, User $user, WebAuthn $webauthn): JsonResponse
    {
        $this->passwords->confirm($user, Input::json($request)->str('password'));

        return $this->ok(['options' => $webauthn->registrationOptions($user)]);
    }

    public function addPasskey(Request $request, User $user, WebAuthn $webauthn): JsonResponse
    {
        $in = Input::json($request);
        if (($error = $webauthn->register($user, $in->all())) !== null) {
            $this->fail(400, $error);
        }
        $this->audit->record('passkey_add', (int) $user->id, Text::limit($in->str('name'), 80));

        return $this->ok();
    }

    public function deletePasskey(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $this->passwords->confirm($user, $in->str('password'));
        $user->passkeys()->whereKey($in->int('id'))->delete();
        $this->audit->record('passkey_delete', (int) $user->id, (string) $in->int('id'));

        return $this->ok();
    }

    /* ---------- iki adımlı doğrulama ---------- */

    /** Yeni bir gizli anahtar üretir; kullanıcı kodu doğrulayana kadar yalnızca oturumda durur. */
    public function beginTotp(User $user, Totp $totp): JsonResponse
    {
        $secret = $totp->newSecret();
        session(['totp_tmp' => $secret]);

        return $this->ok(['secret' => $secret, 'uri' => $totp->uri($secret, $user->username)]);
    }

    public function enableTotp(Request $request, User $user, Totp $totp, RecoveryCodes $recovery, Sealer $sealer): JsonResponse
    {
        $in = Input::json($request);
        $this->passwords->confirm($user, $in->str('password'));
        $secret = (string) session('totp_tmp', '');
        if ($secret === '') {
            $this->fail(400, 'Kurulum süresi doldu. Baştan başlat.');
        }
        $step = $totp->matchingStep($secret, $in->str('code'));
        if ($step === null) {
            $this->fail(400, 'Kod tutmadı. Telefonundaki saatin doğru olduğundan emin ol ve güncel kodu yaz.');
        }
        [$plain, $hashes] = $recovery->generate();
        $user->forceFill(['totp_secret' => $sealer->seal($secret), 'totp_recovery' => json_encode($hashes), 'totp_last' => $step])->save();
        session()->forget('totp_tmp');
        $this->audit->record('totp_on', (int) $user->id);

        return $this->ok(['recovery' => $plain]);
    }

    public function disableTotp(Request $request, User $user): JsonResponse
    {
        $this->passwords->confirm($user, Input::json($request)->str('password'));
        $user->forceFill(['totp_secret' => null, 'totp_recovery' => null, 'totp_last' => null])->save();
        $this->audit->record('totp_off', (int) $user->id);
        $this->notices->twoFactorOff($user);

        return $this->ok();
    }
}
