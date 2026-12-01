<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Models\Passkey;
use App\Models\User;
use App\Support\AppName;
use App\Support\Base64Url;
use App\Support\Dates;
use App\Support\Text;
use Illuminate\Database\UniqueConstraintViolationException;

/**
 * Geçiş anahtarları (WebAuthn Level 2): parmak izi, yüz tanıma ya da cihaz PIN'iyle şifresiz giriş.
 *
 * Tarayıcı açık anahtarı SPKI biçiminde verir (getPublicKey), bu yüzden CBOR çözmeye gerek yoktur.
 * Her işlem şunları doğrular: tek kullanımlık meydan okuma, köken (origin), alan adı özeti (rpIdHash),
 * kullanıcının hazır bulunduğu (UP) ve doğrulandığı (UV) bayrakları, imza ve imza sayacı.
 */
final class WebAuthn
{
    public const MAX_PER_USER = 10;

    private const CHALLENGE_TTL = 300;

    private const ALG_ES256 = -7;

    private const ALG_RS256 = -257;

    private const FLAG_USER_PRESENT = 0x01;

    private const FLAG_USER_VERIFIED = 0x04;

    private const FLAG_ATTESTED_DATA = 0x40;

    /** @return array{0: string, 1: string} [rpId, origin] bu isteğin adresinden */
    public function relyingParty(): array
    {
        $request = request();
        $host = strtolower((string) $request->headers->get('host', ''));
        if (! preg_match('/^[a-z0-9.-]+(:\d{1,5})?$/', $host)) {
            $host = 'localhost';
        }

        return [(string) preg_replace('/:\d+$/', '', $host), ($request->isSecure() ? 'https://' : 'http://').$host];
    }

    /** Tek kullanımlık meydan okuma üretir ve oturuma yazar. $slot: wa_login ya da wa_reg */
    public function challenge(string $slot): string
    {
        $challenge = Base64Url::encode(random_bytes(32));
        session([$slot => ['c' => $challenge, 't' => time()]]);

        return $challenge;
    }

    /** Giriş için tarayıcıya verilecek seçenekler. */
    public function loginOptions(): array
    {
        return [
            'challenge' => $this->challenge('wa_login'),
            'rpId' => $this->relyingParty()[0],
            'timeout' => 120000,
            'userVerification' => 'required',
            'allowCredentials' => [],
        ];
    }

    /** Yeni anahtar kaydı için tarayıcıya verilecek seçenekler. */
    public function registrationOptions(User $user): array
    {
        return [
            'challenge' => $this->challenge('wa_reg'),
            'rp' => ['id' => $this->relyingParty()[0], 'name' => AppName::get()],
            'user' => ['id' => $this->handle($user), 'name' => $user->username, 'displayName' => $user->username],
            'pubKeyCredParams' => [['type' => 'public-key', 'alg' => self::ALG_ES256], ['type' => 'public-key', 'alg' => self::ALG_RS256]],
            'authenticatorSelection' => ['residentKey' => 'required', 'requireResidentKey' => true, 'userVerification' => 'required'],
            'attestation' => 'none',
            'timeout' => 120000,
            'excludeCredentials' => $user->passkeys()->pluck('cred_id')->map(fn ($id) => ['type' => 'public-key', 'id' => $id])->all(),
        ];
    }

    /**
     * Kayıt sonucunu doğrular ve geçiş anahtarını kaydeder.
     *
     * @param  array<string, mixed>  $in  Tarayıcıdan gelen yanıt (base64url alanlar)
     * @return string|null Hata açıklaması; başarılıysa null
     */
    public function register(User $user, array $in): ?string
    {
        $challenge = $this->takeChallenge('wa_reg');
        if ($challenge === null) {
            return 'Süre doldu. Tekrar dene.';
        }
        $rawId = Base64Url::decode($this->field($in, 'id'));
        $clientData = Base64Url::decode($this->field($in, 'clientDataJSON'));
        $authData = Base64Url::decode($this->field($in, 'authenticatorData'));
        $spki = Base64Url::decode($this->field($in, 'publicKey'));
        $alg = (int) ($in['alg'] ?? 0);

        if ($rawId === '' || \strlen($rawId) > 1023 || ! $this->clientDataValid($clientData, 'webauthn.create', $challenge)) {
            return 'Doğrulama başarısız oldu.';
        }
        $info = $this->parseAuthData($authData);
        if ($info === null || ! ($info['flags'] & self::FLAG_ATTESTED_DATA) || \strlen($authData) < 55) {
            return 'Cihaz doğrulaması başarısız oldu.';
        }
        // Kimlik, cihazın imzaladığı veride de aynı olmalı (aaguid[16] + uzunluk[2] + kimlik)
        $idLength = (int) unpack('n', substr($authData, 53, 2))[1];
        if (! hash_equals($rawId, substr($authData, 55, $idLength))) {
            return 'Anahtar kimliği tutmuyor.';
        }
        if (! \in_array($alg, [self::ALG_ES256, self::ALG_RS256], true) || $spki === '') {
            return 'Bu cihazın anahtar türü desteklenmiyor.';
        }
        $pem = $this->pem($spki);
        if (! $this->keyAcceptable($pem, $alg)) {
            return 'Anahtar okunamadı.';
        }
        if ($user->passkeys()->count() >= self::MAX_PER_USER) {
            return 'En fazla 10 geçiş anahtarı ekleyebilirsin.';
        }
        try {
            Passkey::query()->insert([
                'user_id' => $user->id,
                'cred_id' => Base64Url::encode($rawId),
                'pubkey' => $pem,
                'alg' => $alg,
                'sign_count' => $info['count'],
                'name' => Text::clean($this->field($in, 'name'), 80, 'Geçiş anahtarı'),
                'created_at' => Dates::now(),
            ]);
        } catch (UniqueConstraintViolationException) {
            return 'Bu geçiş anahtarı zaten kayıtlı.';
        }

        return null;
    }

    /**
     * Girişi doğrular. Başarılıysa anahtarın sahibi olan kullanıcıyı döner.
     *
     * @param  array<string, mixed>  $in  Tarayıcıdan gelen yanıt (base64url alanlar)
     */
    public function verifyLogin(array $in): ?User
    {
        $challenge = $this->takeChallenge('wa_login');
        if ($challenge === null) {
            return null;
        }
        $credentialId = $this->field($in, 'id');
        if (! preg_match('/^[A-Za-z0-9_-]{16,1400}$/', $credentialId)) {
            return null;
        }
        $passkey = Passkey::query()->where('cred_id', $credentialId)->first();
        $user = $passkey !== null ? User::query()->find($passkey->user_id) : null;
        if ($passkey === null || $user === null) {
            return null;
        }
        $clientData = Base64Url::decode($this->field($in, 'clientDataJSON'));
        $authData = Base64Url::decode($this->field($in, 'authenticatorData'));
        $signature = Base64Url::decode($this->field($in, 'signature'));
        $handle = $this->field($in, 'userHandle');

        if (! $this->clientDataValid($clientData, 'webauthn.get', $challenge)) {
            return null;
        }
        $info = $this->parseAuthData($authData);
        if ($info === null || $signature === '') {
            return null;
        }
        if ($handle !== '' && ! hash_equals((string) $user->wa_handle, $handle)) {
            return null;
        }
        if (openssl_verify($authData.hash('sha256', $clientData, true), $signature, (string) $passkey->pubkey, OPENSSL_ALGO_SHA256) !== 1) {
            return null;
        }
        // Kopyalanmış anahtar koruması: sayaç kullanılıyorsa hep artmalı
        $previous = (int) $passkey->sign_count;
        if ($previous > 0 && $info['count'] <= $previous) {
            return null;
        }
        $passkey->forceFill(['sign_count' => $info['count'], 'last_used_at' => Dates::now()])->save();

        return $user;
    }

    /** Kullanıcının WebAuthn tanıtıcısı (kullanıcı adını açığa vurmayan rastgele değer); yoksa üretilir. */
    public function handle(User $user): string
    {
        if ((string) $user->wa_handle === '') {
            $user->forceFill(['wa_handle' => Base64Url::encode(random_bytes(32))])->save();
        }

        return (string) $user->wa_handle;
    }

    /** Oturumdaki meydan okumayı alır ve hemen siler (tek kullanımlık, 5 dakika geçerli). */
    private function takeChallenge(string $slot): ?string
    {
        $value = session()->pull($slot);

        return (\is_array($value) && time() - (int) ($value['t'] ?? 0) <= self::CHALLENGE_TTL) ? (string) ($value['c'] ?? '') : null;
    }

    /** clientDataJSON: işlem türü, meydan okuma ve köken tutmalı; başka bir siteden gelmemeli. */
    private function clientDataValid(string $json, string $type, string $challenge): bool
    {
        $data = json_decode($json, true);
        $origin = $this->relyingParty()[1];

        return \is_array($data) && ($data['type'] ?? '') === $type && \is_string($data['challenge'] ?? null)
            && hash_equals($challenge, (string) $data['challenge']) && hash_equals($origin, (string) ($data['origin'] ?? ''))
            && empty($data['crossOrigin']);
    }

    /**
     * authenticatorData: alan adı özeti doğru mu, kullanıcı dokundu mu (UP) ve doğrulandı mı (UV, PIN ya da biyometri)?
     *
     * @return array{flags: int, count: int}|null
     */
    private function parseAuthData(string $authData): ?array
    {
        if (\strlen($authData) < 37) {
            return null;
        }
        if (! hash_equals(hash('sha256', $this->relyingParty()[0], true), substr($authData, 0, 32))) {
            return null;
        }
        $flags = \ord($authData[32]);
        if (! ($flags & self::FLAG_USER_PRESENT) || ! ($flags & self::FLAG_USER_VERIFIED)) {
            return null;
        }

        return ['flags' => $flags, 'count' => (int) unpack('N', substr($authData, 33, 4))[1]];
    }

    private function pem(string $der): string
    {
        return "-----BEGIN PUBLIC KEY-----\n".chunk_split(base64_encode($der), 64, "\n")."-----END PUBLIC KEY-----\n";
    }

    /** Yalnızca P-256 (ES256) ve en az 2048 bit RSA (RS256) anahtarlar kabul edilir. */
    private function keyAcceptable(string $pem, int $alg): bool
    {
        $key = @openssl_pkey_get_public($pem);
        $details = $key ? openssl_pkey_get_details($key) : null;
        if (! $details) {
            return false;
        }
        if ($alg === self::ALG_ES256) {
            return $details['type'] === OPENSSL_KEYTYPE_EC && ($details['ec']['curve_name'] ?? '') === 'prime256v1';
        }

        return $details['type'] === OPENSSL_KEYTYPE_RSA && $details['bits'] >= 2048;
    }

    /** @param array<string, mixed> $in */
    private function field(array $in, string $key): string
    {
        return \is_string($in[$key] ?? null) ? $in[$key] : '';
    }
}
