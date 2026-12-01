<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\LoginSession;
use App\Models\Passkey;
use App\Models\User;
use App\Support\Base64Url;
use Tests\TestCase;

final class AccountTest extends TestCase
{
    public function test_password_change_signs_out_other_devices(): void
    {
        $phone = $this->signedIn();
        $laptop = $this->signedIn();
        $laptop->post('password_change', ['current' => 'yanlış', 'new' => 'yepyeni bir cümle'])->assertStatus(403);
        $laptop->post('password_change', ['current' => self::PASSWORD, 'new' => 'kısa'])->assertStatus(400);
        $laptop->post('password_change', ['current' => self::PASSWORD, 'new' => 'yepyeni bir cümle'])->assertOk()->assertJson(['revoked' => 1]);
        $laptop->get('me')->assertOk();
        $phone->get('me')->assertStatus(401);
        $this->browser()->post('login', ['username' => 'yonetici', 'password' => 'yepyeni bir cümle'])->assertOk();
    }

    public function test_sessions_list_and_revoke(): void
    {
        $phone = $this->signedIn();
        $phone->headers['User-Agent'] = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit Version/17.0 Safari/604.1';
        $phone->get('me');
        $this->travel(5)->minutes();
        $laptop = $this->signedIn();
        $list = $laptop->get('sessions')->assertOk()->json('sessions');
        $this->assertCount(2, $list);
        $this->assertTrue($list[0]['current']);
        $this->assertSame('127.0.0.x', $list[0]['ip']);
        $this->assertSame(16, strlen($list[1]['id']));

        $laptop->post('session_revoke', ['id' => 'x'])->assertStatus(400);
        $laptop->post('session_revoke', ['id' => $list[0]['id']])->assertJson(['revoked' => 0]); // bu cihazın oturumu kapatılamaz
        $laptop->post('session_revoke', ['id' => $list[1]['id']])->assertJson(['revoked' => 1]);
        $phone->get('me')->assertStatus(401);
        $this->signedIn();
        $laptop->post('session_revoke', ['others' => true])->assertJson(['revoked' => 1]);
        $this->assertSame(1, LoginSession::query()->count());
    }

    public function test_passkey_registration_and_login(): void
    {
        $b = $this->signedIn();
        $b->post('passkey_reg_begin', ['password' => 'yanlış'])->assertStatus(403);
        $options = $b->post('passkey_reg_begin', ['password' => self::PASSWORD])->assertOk()->json('options');
        $this->assertSame('localhost', $options['rp']['id']);
        $this->assertSame(43, strlen($options['user']['id']));

        $key = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
        $spki = $this->der(openssl_pkey_get_details($key)['key']);
        $credentialId = random_bytes(32);
        $attested = str_repeat("\0", 16).pack('n', 32).$credentialId.'cose';
        $client = fn (string $type, string $challenge, string $origin = 'http://localhost') => json_encode(['type' => $type, 'challenge' => $challenge, 'origin' => $origin]);

        $registration = [
            'id' => Base64Url::encode($credentialId), 'name' => 'MacBook',
            'clientDataJSON' => Base64Url::encode($client('webauthn.create', $options['challenge'])),
            'authenticatorData' => Base64Url::encode($this->authData(0x45, 0).$attested),
            'publicKey' => Base64Url::encode($spki), 'alg' => -7,
        ];
        $b->post('passkey_reg_finish', $registration)->assertOk();
        $b->post('passkey_reg_finish', $registration)->assertStatus(400)->assertJson(['error' => 'Süre doldu. Tekrar dene.']); // meydan okuma tek kullanımlık
        $b->get('passkeys')->assertJson(['passkeys' => [['name' => 'MacBook']]]);
        $b->get('me')->assertJson(['passkeys' => 1]);
        $b->post('logout');

        $login = function (int $counter, string $origin = 'http://localhost') use ($key, $credentialId, $client): array {
            $guest = $this->browser();
            $challenge = $guest->post('passkey_login_begin')->assertOk()->json('options.challenge');
            $clientData = $client('webauthn.get', $challenge, $origin);
            $authData = $this->authData(0x05, $counter);
            openssl_sign($authData.hash('sha256', $clientData, true), $signature, $key, OPENSSL_ALGO_SHA256);

            return [$guest, $guest->post('passkey_login_finish', [
                'id' => Base64Url::encode($credentialId), 'clientDataJSON' => Base64Url::encode($clientData),
                'authenticatorData' => Base64Url::encode($authData), 'signature' => Base64Url::encode($signature),
                'userHandle' => User::query()->value('wa_handle'),
            ])];
        };
        [$guest, $response] = $login(5);
        $response->assertOk()->assertJson(['user' => 'yonetici']);
        $guest->get('me')->assertOk();
        $this->assertSame('passkey', LoginSession::query()->orderByDesc('created_at')->value('method'));
        $this->assertSame(5, (int) Passkey::query()->value('sign_count'));

        $login(5)[1]->assertStatus(403); // sayaç geri gitti: kopyalanmış anahtar
        $login(6, 'https://evil.example')[1]->assertStatus(403);
        $login(7)[1]->assertOk();

        $b = $this->signedIn();
        $b->post('passkey_delete', ['id' => Passkey::query()->value('id'), 'password' => self::PASSWORD])->assertOk();
        $this->assertSame(0, Passkey::query()->count());
    }

    private function authData(int $flags, int $counter): string
    {
        return hash('sha256', 'localhost', true).chr($flags).pack('N', $counter);
    }

    private function der(string $pem): string
    {
        return base64_decode(preg_replace('/-----[^-]+-----|\s/', '', $pem));
    }

    public function test_user_management(): void
    {
        $admin = $this->signedIn();
        $admin->post('user_add', ['username' => 'ali', 'password' => 'ali uzun şifre', 'role' => 'user'])->assertStatus(400); // kullanıcı adını içeriyor
        $admin->post('user_add', ['username' => 'ali', 'password' => 'dalgalı göl kenarı', 'role' => 'tanrı'])->assertStatus(400)->assertJson(['error' => 'Geçersiz rol.']);
        $admin->post('user_add', ['username' => 'ali', 'password' => 'dalgalı göl kenarı', 'role' => 'user'])->assertOk();
        $admin->post('user_add', ['username' => 'ali', 'password' => 'dalgalı göl kenarı'])->assertStatus(409);
        $users = $admin->get('users')->assertOk()->json();
        $this->assertSame('ali', $users['users'][1]['username']);
        $this->assertFalse($users['users'][1]['totp']);
        $this->assertNull($users['users'][1]['last_login_at']);
        $me = $users['me'];
        $ali = $users['users'][1]['id'];

        $aliBrowser = $this->browser();
        $aliBrowser->post('login', ['username' => 'ali', 'password' => 'dalgalı göl kenarı'])->assertOk();
        $admin->post('user_update', ['id' => $ali, 'role' => 'admin'])->assertOk();
        $aliBrowser->get('me')->assertStatus(401); // rolü değişen kullanıcı yeniden girer

        $admin->post('user_update', ['id' => $me, 'role' => 'user'])->assertStatus(400)->assertJson(['error' => 'Kendi yönetici yetkini kaldıramazsın.']);
        $admin->post('user_delete', ['id' => $me])->assertStatus(400);
        $admin->post('user_update', ['id' => $ali, 'password' => 'yeni dalgalı şifre'])->assertOk();
        $admin->post('user_update', ['id' => 999, 'role' => 'user'])->assertStatus(404);
        $admin->post('user_delete', ['id' => $ali])->assertOk();
        $this->assertSame(1, User::query()->count());
        $events = array_values(array_filter(array_column($admin->get('logs')->json('logs'), 'event'), fn ($e) => str_starts_with($e, 'user_')));
        $this->assertSame(['user_delete', 'user_update', 'user_update', 'user_add'], $events);
    }
}
