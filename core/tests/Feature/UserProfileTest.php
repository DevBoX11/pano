<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Mail\Mailer;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\SentMessage;
use Symfony\Component\Mailer\Transport\TransportInterface;
use Symfony\Component\Mime\Email;
use Symfony\Component\Mime\RawMessage;
use Tests\TestCase;

final class UserProfileTest extends TestCase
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

    public function test_admin_adds_user_with_profile_and_invite_link(): void
    {
        $b = $this->signedIn();
        // e-posta ayarlanmadan davet olmaz
        $b->post('user_add', ['username' => 'ayse', 'role' => 'user', 'invite' => true, 'email' => 'ayse@example.com'])->assertStatus(400);
        $this->configure($b);
        $b->post('user_add', ['username' => 'ayse', 'role' => 'user', 'invite' => true])->assertStatus(400); // adres yok
        $b->post('user_add', ['username' => 'ayse', 'role' => 'user', 'invite' => true, 'email' => 'Ayse@Example.com',
            'full_name' => 'Ayşe Yılmaz', 'title' => 'Seviye tasarımcısı', 'phone' => '+90 555 111 22 33'])->assertOk();
        $this->assertCount(1, $this->sent);
        $mail = $this->sent[0];
        $this->assertSame('ayse@example.com', $mail->getTo()[0]->getAddress());
        $this->assertStringContainsString('Kullanıcı adın: ayse', $mail->getTextBody());
        $this->assertStringNotContainsString(self::PASSWORD, $mail->getTextBody());
        preg_match('#sifirla=([A-Za-z0-9_-]{43})#', $mail->getTextBody(), $m);

        $u = collect($b->get('users')->json('users'))->firstWhere('username', 'ayse');
        $this->assertSame('Ayşe Yılmaz', $u['full_name']);
        $this->assertSame('Seviye tasarımcısı', $u['title']);
        $this->assertTrue($u['invited']);

        $g = $this->browser();
        $g->post('reset_finish', ['token' => $m[1], 'password' => 'ayşenin uzun şifresi'])->assertOk()->assertJson(['user' => 'ayse']);
        $this->browser()->post('login', ['username' => 'ayse', 'password' => 'ayşenin uzun şifresi'])->assertOk();
    }

    public function test_admin_edits_profile_and_resends_link(): void
    {
        $b = $this->signedIn();
        $this->configure($b);
        $b->post('user_add', ['username' => 'mert', 'role' => 'user', 'password' => 'göl kenarında sabah kahvesi'])->assertOk();
        $id = collect($b->get('users')->json('users'))->firstWhere('username', 'mert')['id'];
        $this->assertCount(0, $this->sent);

        $b->post('user_send_link', ['id' => $id])->assertStatus(400); // adres yok
        $b->post('user_update', ['id' => $id, 'phone' => 'abc'])->assertStatus(400);
        $b->post('user_update', ['id' => $id, 'full_name' => '  Mert   Kaya ', 'email' => 'mert@example.com', 'title' => 'Programcı'])->assertOk();
        $u = collect($b->get('users')->json('users'))->firstWhere('username', 'mert');
        $this->assertSame('Mert Kaya', $u['full_name']);
        $this->assertSame('mert@example.com', $u['email']);

        $this->browser()->post('login', ['username' => 'mert', 'password' => 'göl kenarında sabah kahvesi'])->assertOk(); // hiç girmemiş olsa davet metni giderdi
        $b->post('user_send_link', ['id' => $id])->assertOk();
        $b->post('user_send_link', ['id' => $id])->assertStatus(429); // bir dakika dolmadan tekrar yok
        $this->assertCount(2, $this->sent); // yeni cihaz uyarısı + bağlantı
        $this->assertStringContainsString('eski şifren çalışmaya devam eder', $this->sent[1]->getTextBody());
        // eski şifre bağlantı kullanılmadan çalışır
        $this->browser()->post('login', ['username' => 'mert', 'password' => 'göl kenarında sabah kahvesi'])->assertOk();

        // aynı adres iki hesapta olamaz
        $b->post('user_update', ['id' => $id, 'email' => 'YONETICI@example.com'])->assertOk();
        $b->post('email_save', ['email' => 'yonetici@example.com', 'password' => self::PASSWORD])->assertStatus(409);

        // düzenleyici kullanıcı listesine erişemez
        $this->makeUser('izci', 'viewer');
        $this->signedIn('izci', 'viewer')->get('users')->assertStatus(403);
    }
}
