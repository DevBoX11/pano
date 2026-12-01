<?php

declare(strict_types=1);

namespace App\Services\Mail;

use App\Models\AuditEntry;
use App\Models\User;
use App\Services\Audit\AuditLog;
use App\Services\Auth\Device;
use App\Support\AppName;
use App\Support\Dates;
use Throwable;

/**
 * Panelin gönderdiği e-postalar: şifre sıfırlama bağlantısı ve güvenlik uyarıları.
 *
 * Uyarılar yanıt kullanıcıya gittikten sonra gönderilir (defer); SMTP yavaşsa giriş yavaşlamaz.
 * Gönderilemezse olay günlüğüne "mail_fail" yazılır, işlem yine de tamamlanmış sayılır.
 */
final class Notices
{
    public function __construct(private readonly Mailer $mailer, private readonly AuditLog $audit) {}

    /** Uyarı gönderilebilir mi: SMTP hazır, kullanıcının adresi var ve uyarıları açık. */
    public function canAlert(User $user): bool
    {
        return $this->mailer->ready() && (string) $user->email !== '' && (bool) ($user->alerts ?? true);
    }

    /** Bu tarayıcıdan daha önce giriş yapılmamışsa uyarır. signIn'den, giriş kaydı yazılmadan önce çağrılır. */
    public function loginIfNewDevice(User $user, string $method): void
    {
        if (! $this->canAlert($user)) {
            return;
        }
        $ua = substr((string) request()->userAgent(), 0, 255);
        $known = AuditEntry::query()->where('event', 'login_ok')->where('user_id', $user->id)
            ->where('user_agent', $ua)->where('created_at', '>', Dates::ago(180 * 86400))->exists();
        if ($known) {
            return;
        }
        $how = ['password' => 'şifre', 'totp' => 'şifre ve iki adımlı kod', 'recovery' => 'şifre ve kurtarma kodu', 'passkey' => 'geçiş anahtarı'][$method] ?? $method;
        $this->alert($user, 'Hesabına yeni bir cihazdan giriş yapıldı', [
            AppName::get().' hesabına ('.$user->username.') daha önce görmediğimiz bir cihazdan giriş yapıldı.',
            $this->where().' · Giriş yolu: '.$how,
            'Bu sendin, bir şey yapmana gerek yok. Sen değilsen hemen şifreni değiştir ve Hesabım > Açık oturumlar bölümünden bu oturumu kapat.',
        ]);
    }

    public function passwordChanged(User $user, string $how = 'değiştirildi'): void
    {
        $this->alert($user, 'Panel şifren '.$how, [
            AppName::get().' hesabının ('.$user->username.') şifresi '.$how.'. Diğer cihazlardaki oturumlar kapatıldı.',
            $this->where(),
            'Bunu sen yapmadıysan hemen yöneticiye haber ver.',
        ]);
    }

    public function twoFactorOff(User $user): void
    {
        $this->alert($user, 'İki adımlı doğrulama kapatıldı', [
            AppName::get().' hesabında ('.$user->username.') iki adımlı doğrulama kapatıldı. Artık giriş için yalnızca şifre yetiyor.',
            $this->where(),
            'Bunu sen yapmadıysan hemen şifreni değiştir ve iki adımlı doğrulamayı yeniden aç.',
        ]);
    }

    public function lockedOut(User $user): void
    {
        $this->alert($user, 'Hesabına çok sayıda hatalı giriş denendi', [
            AppName::get().' hesabına ('.$user->username.') son 15 dakikada çok sayıda yanlış şifreyle giriş denendi. Hesap 15 dakika boyunca şifreyle girişe kapatıldı.',
            'Son deneme: '.$this->where(),
            'Bu sen değilsen şifrenin uzun ve başka yerde kullanmadığın bir şifre olduğundan emin ol. İki adımlı doğrulamayı açmak hesabını korur.',
        ]);
    }

    /** Adres değişince eski adrese haber verilir (biri adresi kendi adresiyle değiştirdiyse sahibi öğrensin). */
    public function emailChanged(User $user, string $oldEmail): void
    {
        if (! $this->mailer->ready() || $oldEmail === '') {
            return;
        }
        $this->deliver($user, $oldEmail, 'Panel e-posta adresin değiştirildi', [
            AppName::get().' hesabının ('.$user->username.') e-posta adresi değiştirildi. Uyarılar ve şifre sıfırlama bağlantıları artık yeni adrese gidecek.',
            $this->where(),
            'Bunu sen yapmadıysan hemen yöneticiye haber ver.',
        ]);
    }

    /** Şifre sıfırlama bağlantısı. Uyarı ayarından bağımsız olarak gönderilir. */
    public function resetLink(User $user, string $token): void
    {
        $link = $this->mailer->panelUrl().'?sifirla='.$token;
        $this->deliver($user, (string) $user->email, 'Panel şifreni sıfırla', [
            AppName::get().' hesabın ('.$user->username.') için şifre sıfırlama istendi.',
            'Yeni şifreni belirlemek için aşağıdaki düğmeye bas. Bağlantı 30 dakika geçerli ve yalnızca bir kez kullanılabilir.',
            'Bunu sen istemediysen bu e-postayı yok say; şifren değişmez.',
        ], ['Şifremi sıfırla', $link]);
    }

    /** Yöneticinin gönderdiği şifre belirleme bağlantısı (yeni hesap ya da şifresini unutan ekip üyesi). */
    public function invite(User $user, string $token, bool $isNew, string $by): void
    {
        $link = $this->mailer->panelUrl().'?sifirla='.$token;
        $hello = $user->full_name ? 'Merhaba '.$user->full_name.',' : 'Merhaba,';
        $lines = $isNew
            ? [$hello, $by.' seni '.AppName::get().' paneline ekledi. Kullanıcı adın: '.$user->username, 'Şifreni kendin belirlemek için aşağıdaki düğmeye bas. Bağlantı 3 gün geçerli ve yalnızca bir kez kullanılabilir.']
            : [$hello, $by.' '.AppName::get().' hesabın ('.$user->username.') için yeni şifre belirleme bağlantısı gönderdi.', 'Yeni şifreni belirlemek için aşağıdaki düğmeye bas. Bağlantı 3 gün geçerli ve yalnızca bir kez kullanılabilir. Şifreni belirleyene kadar eski şifren çalışmaya devam eder.'];
        $this->deliver($user, (string) $user->email, $isNew ? 'Panele davet edildin' : 'Yeni şifre belirleme bağlantın', $lines, [$isNew ? 'Şifremi belirle' : 'Yeni şifre belirle', $link]);
    }

    /** Ayarları denemek için: hemen gönderir, hata olursa fırlatır. */
    public function test(string $to): void
    {
        [$text, $html] = $this->render('E-posta ayarları çalışıyor', ['Bu bir deneme e-postası. '.AppName::get().' artık bu hesapla şifre sıfırlama bağlantıları ve güvenlik uyarıları gönderebilir.'], null);
        $this->mailer->send($to, AppName::get().': deneme e-postası', $text, $html);
    }

    /** @param list<string> $lines */
    private function alert(User $user, string $subject, array $lines): void
    {
        if ($this->canAlert($user)) {
            $this->deliver($user, (string) $user->email, $subject, $lines);
        }
    }

    /** @param list<string> $lines @param array{0: string, 1: string}|null $button */
    private function deliver(User $user, string $to, string $subject, array $lines, ?array $button = null): void
    {
        [$text, $html] = $this->render($subject, $lines, $button);
        $userId = (int) $user->id;
        defer(function () use ($to, $subject, $text, $html, $userId) {
            try {
                $this->mailer->send($to, AppName::get().': '.$subject, $text, $html);
            } catch (Throwable $e) {
                $this->audit->record('mail_fail', $userId, mb_substr($subject.' · '.$e->getMessage(), 0, 250));
            }
        });
    }

    private function where(): string
    {
        $time = (new \DateTimeImmutable('now', new \DateTimeZone('Europe/Istanbul')))->format('d.m.Y H:i');

        return 'Zaman: '.$time.' (Türkiye) · Cihaz: '.Device::name((string) request()->userAgent()).' · Adres: '.Device::maskIp((string) request()->ip());
    }

    /**
     * Sade, her e-posta programında düzgün görünen ileti (tablo tabanlı, satır içi stil).
     *
     * @param  list<string>  $lines  @param array{0: string, 1: string}|null $button
     * @return array{0: string, 1: string} düz metin ve HTML
     */
    private function render(string $title, array $lines, ?array $button): array
    {
        $text = $title."\n\n".implode("\n\n", $lines).($button ? "\n\n".$button[0].': '.$button[1] : '')."\n\n-- \n".AppName::get();
        $e = fn (string $s) => htmlspecialchars($s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $body = implode('', array_map(fn ($l) => '<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#3a3a3c">'.$e($l).'</p>', $lines));
        if ($button) {
            $body .= '<p style="margin:22px 0 8px"><a href="'.$e($button[1]).'" style="display:inline-block;background:#007AFF;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:999px">'.$e($button[0]).'</a></p>'
                .'<p style="margin:0 0 6px;font-size:12px;color:#8e8e93;word-break:break-all">Düğme çalışmazsa bu adresi tarayıcına yapıştır: '.$e($button[1]).'</p>';
        }
        $html = '<!doctype html><html lang="tr"><body style="margin:0;padding:24px 12px;background:#f2f2f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">'
            .'<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">'
            .'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:20px;padding:28px">'
            .'<tr><td><p style="margin:0 0 18px;font-weight:700;font-size:16px;color:#1c1c1e">'.$e(AppName::get()).'</p>'
            .'<h1 style="margin:0 0 16px;font-size:21px;line-height:1.3;color:#1c1c1e">'.$e($title).'</h1>'.$body
            .'</td></tr></table>'
            .'<p style="margin:16px 0 0;font-size:12px;color:#8e8e93">Bu e-posta '.$e(AppName::get()).' tarafından otomatik gönderildi.</p>'
            .'</td></tr></table></body></html>';

        return [$text, $html];
    }
}
