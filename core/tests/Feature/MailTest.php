<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\AuditEntry;
use App\Models\User;
use App\Services\Mail\Mailer;
use App\Support\Dates;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\SentMessage;
use Symfony\Component\Mailer\Transport\TransportInterface;
use Symfony\Component\Mime\Email;
use Symfony\Component\Mime\RawMessage;
use Tests\TestCase;

final class MailTest extends TestCase
{
    /** @var list<Email> */
    private array $sent = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutDefer(); // e-postalar yanıttan sonra değil hemen gönderilsin
        $box = &$this->sent;
        Mailer::$transportOverride = new class($box) implements TransportInterface
        {
            public function __construct(private array &$box) {}

            public function send(RawMessage $message, ?Envelope $envelope = null): ?SentMessage
            {
                $this->box[] = $message;

                return new SentMessage($message, $envelope ?? Envelope::create($message));
            }

            public function __toString(): string
            {
                return 'test://';
            }
        };
    }

    protected function tearDown(): void
    {
        Mailer::$transportOverride = null;
        parent::tearDown();
    }

    private function configure($b): void
    {
        $b->post('mail_save', ['host' => 'smtp.hostinger.com', 'port' => 465, 'user' => 'bildirim@alanadi.com', 'pass' => 'gizli-şifre', 'from_name' => 'Moganbox', 'url' => 'https://panel.alanadi.com'])
            ->assertOk()->assertJsonPath('mail.ready', true)->assertJsonMissingPath('mail.pass');
    }

    public function test_admin_configures_smtp_and_sends_a_test_without_exposing_the_password(): void
    {
        $b = $this->signedIn();
        $b->get('mail_get')->assertOk()->assertJsonPath('mail.ready', false);
        $b->post('mail_save', ['host' => 'smtp.hostinger.com', 'port' => 25, 'user' => 'x@y.com', 'pass' => 'a', 'url' => 'https://p.example'])->assertStatus(400);
        $b->post('mail_save', ['host' => 'smtp.hostinger.com', 'port' => 465, 'user' => 'x@y.com', 'pass' => 'a', 'url' => 'http://p.example'])->assertStatus(400);
        $this->configure($b);
        $this->assertStringNotContainsString('gizli-şifre', $b->get('mail_get')->getContent());
        $b->post('mail_test', ['to' => 'ben@example.com'])->assertOk();
        $this->assertCount(1, $this->sent);
        $this->assertSame('ben@example.com', $this->sent[0]->getTo()[0]->getAddress());
        $this->assertSame('bildirim@alanadi.com', $this->sent[0]->getFrom()[0]->getAddress());

        // düzenleyici ayarlara erişemez
        $this->makeUser('ayse', 'editor');
        $this->signedIn('ayse', 'editor')->get('mail_get')->assertStatus(403);
    }

    public function test_password_reset_by_email_link(): void
    {
        $b = $this->signedIn();
        $this->configure($b);
        $b->post('email_save', ['email' => 'Yonetici@Example.com', 'password' => 'yanlış'])->assertStatus(403);
        $b->post('email_save', ['email' => 'Yonetici@Example.com', 'password' => self::PASSWORD])->assertOk()->assertJson(['email' => 'yonetici@example.com']);
        $this->sent = [];

        $guest = $this->browser();
        $guest->get('status')->assertJson(['reset' => true]);
        // olmayan hesap için de aynı cevap (hesap var mı belli olmaz) ve e-posta gitmez
        $same = $guest->post('reset_request', ['who' => 'kimse'])->assertOk()->json('message');
        $this->assertCount(0, $this->sent);
        $this->assertSame($same, $guest->post('reset_request', ['who' => 'YONETICI@example.com'])->assertOk()->json('message'));
        $this->assertCount(1, $this->sent);
        $mail = $this->sent[0];
        $this->assertSame('yonetici@example.com', $mail->getTo()[0]->getAddress());
        $this->assertMatchesRegularExpression('#https://panel\.alanadi\.com/\?sifirla=([A-Za-z0-9_-]{43})#', $mail->getTextBody());
        preg_match('#sifirla=([A-Za-z0-9_-]{43})#', $mail->getTextBody(), $m);

        // iki dakika içinde ikinci bağlantı gönderilmez
        $guest->post('reset_request', ['who' => 'yonetici'])->assertOk();
        $this->assertCount(1, $this->sent);

        $guest->post('reset_finish', ['token' => str_repeat('a', 43), 'password' => 'yepyeni uzun şifre'])->assertStatus(400)->assertJson(['code' => 'reset_bad']);
        $guest->post('reset_finish', ['token' => $m[1], 'password' => 'kısa'])->assertStatus(400);
        $guest->post('reset_finish', ['token' => $m[1], 'password' => 'yepyeni uzun şifre'])->assertOk();
        $b->get('me')->assertStatus(401); // eski oturumlar kapandı
        $guest->post('reset_finish', ['token' => $m[1], 'password' => 'bir başka uzun şifre'])->assertStatus(400); // tek kullanımlık
        $this->browser()->post('login', ['username' => 'yonetici', 'password' => 'yepyeni uzun şifre'])->assertOk();
        $this->assertStringContainsString('sıfırlandı', $this->sent[1]->getSubject()); // uyarı da gitti
    }

    public function test_reset_link_uses_the_saved_panel_address_not_the_host_header(): void
    {
        $b = $this->signedIn();
        $this->configure($b);
        $b->post('email_save', ['email' => 'yonetici@example.com', 'password' => self::PASSWORD])->assertOk();
        $evil = $this->browser();
        $evil->headers['Host'] = 'kotu-site.example';
        $evil->post('reset_request', ['who' => 'yonetici'])->assertOk();
        $this->assertStringNotContainsString('kotu-site', $this->sent[0]->getTextBody());
        $this->assertStringContainsString('https://panel.alanadi.com/', $this->sent[0]->getTextBody());
    }

    public function test_security_alerts(): void
    {
        $b = $this->signedIn();
        $this->configure($b);
        $b->post('email_save', ['email' => 'yonetici@example.com', 'password' => self::PASSWORD])->assertOk();
        $this->sent = [];

        // aynı tarayıcıdan tekrar giriş: uyarı yok; yeni tarayıcı: uyarı
        $this->browser()->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertOk();
        $this->assertCount(0, $this->sent);
        $phone = $this->browser();
        $phone->headers['User-Agent'] = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1';
        $phone->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertOk();
        $this->assertCount(1, $this->sent);
        $this->assertStringContainsString('yeni bir cihaz', $this->sent[0]->getSubject());
        $this->assertStringContainsString('iPhone', $this->sent[0]->getTextBody());

        $b->post('password_change', ['current' => self::PASSWORD, 'new' => 'yepyeni uzun şifre'])->assertOk();
        $this->assertStringContainsString('değiştirildi', $this->sent[1]->getSubject());

        // uyarılar kapatılınca gitmez
        $b->post('alerts_save', ['on' => false])->assertOk();
        $b->post('password_change', ['current' => 'yepyeni uzun şifre', 'new' => 'bir başka uzun şifre'])->assertOk();
        $this->assertCount(2, $this->sent);

        // adres değişince eski adrese haber gider
        $b->post('email_save', ['email' => 'yeni@example.com', 'password' => 'bir başka uzun şifre'])->assertOk();
        $this->assertSame('yonetici@example.com', $this->sent[2]->getTo()[0]->getAddress());
        $this->assertSame('yeni@example.com', User::query()->first()->email);
    }

    public function test_lockout_alert_is_sent_once(): void
    {
        $b = $this->signedIn();
        $this->configure($b);
        $b->post('email_save', ['email' => 'yonetici@example.com', 'password' => self::PASSWORD])->assertOk();
        $this->sent = [];
        $id = (int) User::query()->value('id');
        for ($i = 0; $i < 19; $i++) { // farklı adreslerden gelmiş 19 hatalı deneme
            AuditEntry::query()->insert(['created_at' => Dates::now(), 'user_id' => $id, 'event' => 'login_fail', 'ip' => '10.0.0.'.$i, 'user_agent' => '', 'detail' => '']);
        }
        $this->browser()->post('login', ['username' => 'yonetici', 'password' => 'yanlış'])->assertStatus(403); // 20. deneme: kilit
        $this->browser()->post('login', ['username' => 'yonetici', 'password' => 'yanlış'])->assertStatus(429);
        $alerts = array_filter($this->sent, fn (Email $m) => str_contains((string) $m->getSubject(), 'hatalı giriş'));
        $this->assertCount(1, $alerts);
    }
}
