<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\AuditEntry;
use App\Models\User;
use App\Services\Audit\AuditLog;
use App\Services\Auth\HumanCheck;
use App\Services\Auth\LoginThrottle;
use App\Services\Auth\PasswordPolicy;
use App\Services\Auth\Passwords;
use App\Services\Auth\RecoveryCodes;
use App\Services\Auth\SessionRegistry;
use App\Services\Auth\Totp;
use App\Services\Auth\WebAuthn;
use App\Services\Crypto\Sealer;
use App\Services\Mail\Mailer;
use App\Services\Mail\Notices;
use App\Services\Projects\ProjectBackfill;
use App\Support\AppName;
use App\Support\Dates;
use App\Support\Text;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Sleep;

/** Giriş, çıkış ve ilk hesabın oluşturulması. Buradaki işlemler giriş yapmadan çağrılır. */
final class SessionController extends Controller
{
    /** Şifre doğrulandıktan sonra iki adımlı kodun girilmesi için tanınan süre. */
    private const PENDING_TTL = 300;

    private const PENDING_MAX_TRIES = 5;

    public function __construct(private readonly AuditLog $audit, private readonly LoginThrottle $throttle, private readonly Passwords $passwords, private readonly HumanCheck $human, private readonly Notices $notices) {}

    /** Giriş ekranının ilk sorduğu şey: giriş yapılmış mı, ilk hesap oluşturulmuş mu, 2FA adımı bekliyor mu? */
    public function status(): JsonResponse
    {
        $signedIn = Auth::check();

        return $this->ok([
            'version' => config('pano.version'),
            'name' => AppName::get(),
            'auth' => $signedIn,
            'setup' => ! User::query()->exists(),
            'user' => session('name'),
            'pending2fa' => session()->has('pending_uid') && time() - (int) session('pending_at', 0) < self::PENDING_TTL,
            'human' => $this->human->enabled(),
            'reset' => app(Mailer::class)->ready(),
        ]);
    }

    /** Robot doğrulaması için yeni bulmaca. */
    public function humanChallenge(): JsonResponse
    {
        return $this->ok(['challenge' => $this->human->issue()]);
    }

    public function login(Request $request): JsonResponse
    {
        $this->throttle->guardIp();
        $in = Input::json($request);
        $this->human->guard($request->json('human'));
        $name = trim($in->str('username'));
        $password = $in->str('password');

        $user = User::query()->where('username', $name)->first();
        if ($user !== null) {
            $this->throttle->guardAccount((int) $user->id);
        } else {
            $this->passwords->burn($password); // kullanıcı yoksa da aynı sürede cevap ver
        }
        if ($user === null || ! $this->passwords->matches($user, $password)) {
            Sleep::for(1)->second();
            $this->audit->record('login_fail', $user?->id, Text::limit($name, 64));
            if ($user !== null && $this->throttle->accountFails((int) $user->id) === LoginThrottle::PER_ACCOUNT) {
                $this->notices->lockedOut($user); // hesap kilitlendiği anda bir kez haber verilir
            }
            $this->fail(403, 'Kullanıcı adı ya da şifre yanlış.');
        }
        $this->passwords->upgrade($user, $password);

        if ($user->hasTotp()) {
            // Şifre doğru; oturum ancak ikinci adımdan sonra açılır
            session()->invalidate();
            session(['pending_uid' => (int) $user->id, 'pending_at' => time(), 'pending_tries' => 0]);

            return $this->ok(['need2fa' => true]);
        }

        return $this->signIn($user, 'password');
    }

    /** İkinci adım: doğrulama uygulamasındaki kod ya da bir kurtarma kodu. */
    public function secondFactor(Request $request, Totp $totp, RecoveryCodes $recovery, Sealer $sealer): JsonResponse
    {
        $this->throttle->guardIp();
        $pendingId = (int) session('pending_uid', 0);
        if ($pendingId < 1 || time() - (int) session('pending_at', 0) > self::PENDING_TTL) {
            $this->clearPending();
            $this->fail(400, 'Süre doldu. Kullanıcı adın ve şifrenle tekrar gir.', ['code' => 'expired']);
        }
        // Bir giriş denemesinde en fazla 5 kod denenebilir
        $tries = (int) session('pending_tries', 0) + 1;
        session(['pending_tries' => $tries]);
        if ($tries > self::PENDING_MAX_TRIES) {
            $this->clearPending();
            $this->fail(400, 'Çok fazla yanlış kod. Kullanıcı adın ve şifrenle tekrar gir.', ['code' => 'expired']);
        }

        $user = User::query()->find($pendingId);
        $code = Input::json($request)->str('code');
        $step = $user?->hasTotp() ? $totp->matchingStep($sealer->unseal($user->totp_secret), $code) : null;
        if ($step !== null && $step <= (int) $user->totp_last) {
            $this->fail(403, 'Bu kod az önce kullanıldı. Uygulamada yeni kodun çıkmasını bekle.');
        }
        if ($user === null || ! $user->hasTotp() || ($step === null && ! $recovery->redeem($user, $code))) {
            Sleep::for(1)->second();
            $this->audit->record('login_fail', $pendingId, 'iki adımlı kod');
            $this->fail(403, 'Kod yanlış. Uygulamadaki güncel 6 haneli kodu ya da bir kurtarma kodunu yaz.');
        }
        if ($step !== null) {
            $user->totp_last = $step;
        }

        return $this->signIn($user, $step !== null ? 'totp' : 'recovery', 'iki adımlı');
    }

    /** Panelin ilk hesabını oluşturur (yalnızca hiç hesap yokken). */
    public function setup(Request $request, PasswordPolicy $policy): JsonResponse
    {
        $taken = fn () => $this->fail(409, 'Hesap zaten oluşturulmuş. Giriş yap.');
        if (User::query()->exists()) {
            $taken();
        }
        $in = Input::json($request);
        $this->human->guard($request->json('human'));
        $name = trim($in->str('username'));
        $password = $in->str('password');
        if (! $policy->validUsername($name)) {
            $this->fail(400, PasswordPolicy::USERNAME_HINT);
        }
        if (($problem = $policy->problem($password, $name)) !== null) {
            $this->fail(400, $problem);
        }
        $user = DB::transaction(function () use ($name, $password, $taken): User {
            if (User::query()->lockForUpdate()->count() > 0) {
                $taken(); // aynı anda gelen ikinci istek
            }

            return User::query()->create([
                'username' => $name, 'password_hash' => $this->passwords->hash($password), 'role' => 'admin',
                'created_at' => Dates::now(), 'last_login_at' => Dates::now(),
            ]);
        });
        ProjectBackfill::run(); // ilk hesap ilk projenin sahibi olur (boş kurulumda üyelik yoktur)
        Auth::guard()->login($user, 'setup');
        $this->audit->record('setup', (int) $user->id, $name);

        return $this->ok(['user' => $name]);
    }

    public function logout(): JsonResponse
    {
        if (($user = Auth::user()) !== null) {
            $this->audit->record('logout', (int) $user->id);
        }
        Auth::guard()->logout();

        // Bu cihazdaki panel kodunu tarayıcı önbelleğinden sil
        return $this->ok()->header('Clear-Site-Data', '"cache"');
    }

    public function passkeyOptions(WebAuthn $webauthn): JsonResponse
    {
        $this->throttle->guardIp();

        return $this->ok(['options' => $webauthn->loginOptions()]);
    }

    public function passkeyLogin(Request $request, WebAuthn $webauthn): JsonResponse
    {
        $this->throttle->guardIp();
        $user = $webauthn->verifyLogin(Input::json($request)->all());
        if ($user === null) {
            Sleep::for(1)->second();
            $this->audit->record('login_fail', null, 'geçiş anahtarı');
            $this->fail(403, 'Geçiş anahtarı doğrulanamadı. Bu panele kayıtlı bir anahtar seçtiğinden emin ol.');
        }

        return $this->signIn($user, 'passkey', 'geçiş anahtarı');
    }

    /* ---------- şifremi unuttum ---------- */

    /** Sıfırlama bağlantısı ister. Hesap var mı yok mu belli olmasın diye cevap her zaman aynıdır. */
    public function resetRequest(Request $request, Mailer $mailer): JsonResponse
    {
        $this->throttle->guardIp();
        $this->human->guard($request->json('human'));
        if (! $mailer->ready()) {
            $this->fail(400, 'Panelde e-posta gönderimi ayarlanmamış. Şifreni yöneticiye sıfırlat.');
        }
        $ip = substr((string) $request->ip(), 0, 45);
        $recent = AuditEntry::query()->where('event', 'reset_request')->where('ip', $ip)->where('created_at', '>', Dates::ago(LoginThrottle::WINDOW))->count();
        if ($recent >= 5) {
            $this->fail(429, 'Çok fazla sıfırlama isteği gönderildi. 15 dakika sonra tekrar dene.');
        }
        $who = trim(Input::json($request)->str('who'));
        $this->audit->record('reset_request', null, Text::limit($who, 64));
        $user = $who === '' ? null : User::query()->where('username', $who)
            ->orWhere(fn ($q) => $q->whereNotNull('email')->whereRaw('LOWER(email) = ?', [mb_strtolower($who)]))->first();
        if ($user !== null && (string) $user->email !== '' && ! $this->audit->recently('reset_sent', (int) $user->id, 120)) {
            $token = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
            $user->forceFill(['reset_hash' => hash('sha256', $token), 'reset_expires' => Dates::in(30 * 60)])->save();
            $this->audit->record('reset_sent', (int) $user->id);
            $this->notices->resetLink($user, $token);
        }

        return $this->ok(['message' => 'Bu bilgilerle kayıtlı bir hesap varsa şifre sıfırlama bağlantısı e-posta adresine gönderildi. Gelen kutunu (ve gereksiz klasörünü) kontrol et.']);
    }

    /** E-postadaki bağlantıyla yeni şifre belirler. Bütün oturumlar kapanır; iki adımlı doğrulama açık kalır. */
    public function resetFinish(Request $request, PasswordPolicy $policy, SessionRegistry $sessions): JsonResponse
    {
        $this->throttle->guardIp();
        $in = Input::json($request);
        $token = $in->str('token');
        $user = preg_match('/^[A-Za-z0-9_-]{43}$/', $token)
            ? User::query()->where('reset_hash', hash('sha256', $token))->where('reset_expires', '>', Dates::now())->first()
            : null;
        if ($user === null) {
            $this->audit->record('login_fail', null, 'sıfırlama bağlantısı');
            $this->fail(400, 'Bu bağlantı geçersiz ya da süresi dolmuş. Şifremi unuttum bölümünden yenisini iste.', ['code' => 'reset_bad']);
        }
        $password = $in->str('password');
        if (($problem = $policy->problem($password, $user->username)) !== null) {
            $this->fail(400, $problem);
        }
        $user->forceFill(['password_hash' => $this->passwords->hash($password), 'reset_hash' => null, 'reset_expires' => null])->save();
        $sessions->revokeUser((int) $user->id);
        $this->audit->record('password_reset', (int) $user->id, 'e-posta bağlantısıyla');
        $this->notices->passwordChanged($user, 'sıfırlandı');

        return $this->ok(['user' => $user->username]);
    }

    private function signIn(User $user, string $method, string $detail = ''): JsonResponse
    {
        $this->notices->loginIfNewDevice($user, $method); // giriş kaydı yazılmadan önce: bu tarayıcı daha önce görüldü mü?
        $user->forceFill(['last_login_at' => Dates::now()])->save();
        Auth::guard()->login($user, $method);
        $this->audit->record('login_ok', (int) $user->id, $detail);

        return $this->ok(['user' => $user->username]);
    }

    private function clearPending(): void
    {
        session()->forget(['pending_uid', 'pending_at', 'pending_tries']);
    }
}
