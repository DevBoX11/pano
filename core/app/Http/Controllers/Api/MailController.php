<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\User;
use App\Services\Audit\AuditLog;
use App\Services\Mail\Mailer;
use App\Services\Mail\Notices;
use App\Support\AppName;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Throwable;

/** Yönetici: e-posta (SMTP) ayarları ve deneme gönderimi. */
final class MailController extends Controller
{
    public function __construct(private readonly Mailer $mailer, private readonly AuditLog $audit) {}

    public function show(Request $request): JsonResponse
    {
        $s = $this->mailer->publicSettings();
        if ($s['url'] === '') {
            $s['url_guess'] = 'https://'.$request->getHttpHost().$request->getBasePath().'/'; // ilk kurulumda öneri
        }

        return $this->ok(['mail' => $s]);
    }

    public function save(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $host = strtolower(trim($in->str('host')));
        $port = $in->int('port');
        $login = trim($in->str('user'));
        $url = trim($in->str('url'));
        $name = trim($in->str('from_name')) ?: AppName::get();
        if (! preg_match('/^[a-z0-9.-]{3,253}$/', $host)) {
            $this->fail(400, 'SMTP sunucusunu yaz (Hostinger için smtp.hostinger.com).');
        }
        if (! \in_array($port, [465, 587], true)) {
            $this->fail(400, 'Bağlantı noktası 465 (SSL) ya da 587 (STARTTLS) olmalı.');
        }
        if (filter_var($login, FILTER_VALIDATE_EMAIL) === false) {
            $this->fail(400, 'Kullanıcı adı, gönderen e-posta adresinin kendisi olmalı (bildirim@alanadi.com gibi).');
        }
        if (! preg_match('~^https://[^\s/?#]+(/[^\s?#]*)?$~', $url)) {
            $this->fail(400, 'Panel adresi https:// ile başlamalı (https://panel.alanadi.com gibi).');
        }
        if (mb_strlen($name) > 60 || preg_match('/[\r\n<>"]/', $name)) {
            $this->fail(400, 'Gönderen adı en fazla 60 karakter olabilir ve özel işaret içeremez.');
        }
        $password = $in->str('pass');
        if ($password === '' && $this->mailer->settings()['pass'] === '') {
            $this->fail(400, 'E-posta hesabının şifresini yaz.');
        }
        $this->mailer->save($host, $port, $login, $password, $name, $url);
        $this->audit->record('mail_settings', (int) $user->id, $host.' · '.$login);

        return $this->ok(['mail' => $this->mailer->publicSettings()]);
    }

    /** Ayarlarla hemen bir deneme e-postası gönderir; hata olursa sunucunun cevabı gösterilir. */
    public function test(Request $request, User $user, Notices $notices): JsonResponse
    {
        if (! $this->mailer->ready()) {
            $this->fail(400, 'Önce ayarları kaydet.');
        }
        $to = trim(Input::json($request)->str('to')) ?: (string) $user->email;
        if (filter_var($to, FILTER_VALIDATE_EMAIL) === false) {
            $this->fail(400, 'Denemenin gideceği adresi yaz.');
        }
        try {
            $notices->test($to);
        } catch (Throwable $e) {
            $this->audit->record('mail_fail', (int) $user->id, mb_substr('deneme · '.$e->getMessage(), 0, 250));
            $this->fail(502, self::explain($e->getMessage()));
        }
        $this->audit->record('mail_test', (int) $user->id, $to);

        return $this->ok(['to' => $to]);
    }

    public function clear(User $user): JsonResponse
    {
        $this->mailer->clear();
        $this->audit->record('mail_settings', (int) $user->id, 'kaldırıldı');

        return $this->ok();
    }

    /** SMTP hatasını herkesin anlayacağı dile çevirir. */
    public static function explain(string $error): string
    {
        $e = strtolower($error);

        return match (true) {
            str_contains($e, 'authenticat') || str_contains($e, '535') => 'E-posta sunucusu kullanıcı adını ya da şifreyi kabul etmedi. Hostinger > E-postalar bölümündeki tam adresi ve o hesabın şifresini yaz.',
            str_contains($e, 'connection could not be established') || str_contains($e, 'timed out') || str_contains($e, 'timeout') => 'E-posta sunucusuna bağlanılamadı. Sunucu adını ve bağlantı noktasını (465) kontrol et.',
            str_contains($e, 'certificate') || str_contains($e, 'ssl') || str_contains($e, 'tls') => 'Güvenli bağlantı kurulamadı. 465 yerine 587 bağlantı noktasını dene.',
            str_contains($e, 'sender') || str_contains($e, '553') || str_contains($e, '550') => 'Sunucu gönderen adresini reddetti. Kullanıcı adı, giriş yaptığın e-posta adresiyle aynı olmalı.',
            default => 'E-posta gönderilemedi. Sunucunun cevabı: '.mb_substr($error, 0, 200),
        };
    }
}
