<?php

declare(strict_types=1);

namespace App\Services\Mail;

use App\Models\Meta;
use App\Services\Crypto\Sealer;
use App\Support\AppName;
use Symfony\Component\Mailer\Transport\Smtp\EsmtpTransport;
use Symfony\Component\Mailer\Transport\TransportInterface;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;

/**
 * Panelin e-posta göndericisi: Hostinger (ya da başka bir sağlayıcı) e-posta hesabıyla SMTP üzerinden gönderir.
 *
 * Ayarlar veritabanında durur; şifre Sealer ile şifrelenir ve hiçbir yanıtta geri gönderilmez.
 * Panel adresi de burada saklanır: e-postadaki bağlantılar isteğin Host başlığından değil bu adresten kurulur
 * (başlığı değiştiren biri sıfırlama bağlantısını kendi sitesine yönlendiremesin).
 */
final class Mailer
{
    private const KEY = 'mail';

    /** Testlerde gönderilen iletileri yakalamak için yerine konan taşıyıcı. */
    public static ?TransportInterface $transportOverride = null;

    public function __construct(private readonly Sealer $sealer) {}

    /** @return array{host: string, port: int, user: string, pass: string, from_name: string, url: string} */
    public function settings(): array
    {
        $s = json_decode((string) Meta::read(self::KEY), true);
        $s = \is_array($s) ? $s : [];

        return [
            'host' => (string) ($s['host'] ?? 'smtp.hostinger.com'),
            'port' => (int) ($s['port'] ?? 465),
            'user' => (string) ($s['user'] ?? ''),
            'pass' => (string) ($s['pass'] ?? ''),
            'from_name' => (string) ($s['from_name'] ?? AppName::get()),
            'url' => (string) ($s['url'] ?? ''),
        ];
    }

    /** Arayüze gönderilen hâli: şifre yerine yalnızca kayıtlı olup olmadığı. */
    public function publicSettings(): array
    {
        $s = $this->settings();
        $hasPass = $s['pass'] !== '';
        unset($s['pass']);

        return $s + ['has_pass' => $hasPass, 'ready' => $this->ready()];
    }

    public function ready(): bool
    {
        $s = $this->settings();

        return $s['host'] !== '' && $s['user'] !== '' && $s['pass'] !== '' && $s['url'] !== '';
    }

    /** Boş bırakılan şifre eskisini korur. */
    public function save(string $host, int $port, string $user, ?string $password, string $fromName, string $url): void
    {
        $old = $this->settings();
        Meta::write(self::KEY, json_encode([
            'host' => $host, 'port' => $port, 'user' => $user,
            'pass' => $password !== null && $password !== '' ? $this->sealer->seal($password) : $old['pass'],
            'from_name' => $fromName, 'url' => rtrim($url, '/').'/',
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }

    public function clear(): void
    {
        Meta::write(self::KEY, null);
    }

    /** Panelin dışarıdan görünen adresi ("https://panel.ornek.com/"). */
    public function panelUrl(): string
    {
        return $this->settings()['url'];
    }

    /**
     * İletiyi gönderir. Sunucuya ulaşılamazsa ya da giriş reddedilirse Symfony'nin TransportException'ı fırlar.
     */
    public function send(string $to, string $subject, string $text, string $html): void
    {
        $s = $this->settings();
        $email = (new Email)
            ->from(new Address($s['user'], $s['from_name']))
            ->to($to)
            ->subject($subject)
            ->text($text)
            ->html($html);
        $email->getHeaders()->addTextHeader('Auto-Submitted', 'auto-generated');
        $this->transport($s)->send($email);
    }

    private function transport(array $s): TransportInterface
    {
        if (self::$transportOverride !== null) {
            return self::$transportOverride;
        }
        // 465: baştan şifreli (SSL); 587: STARTTLS ile şifreye geçer
        $transport = new EsmtpTransport($s['host'], $s['port'], $s['port'] === 465);
        $transport->setUsername($s['user']);
        $transport->setPassword($this->sealer->unseal($s['pass']));
        $transport->getStream()->setTimeout(12);

        return $transport;
    }
}
