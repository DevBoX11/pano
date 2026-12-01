<?php

declare(strict_types=1);

namespace App\Services\Crypto;

/**
 * Gizli değerleri (2FA anahtarları, GitHub tokenı, panel kod dosyaları) uygulama anahtarıyla şifreler.
 *
 * Biçim 3.x sürümleriyle aynıdır, eski kayıtlar olduğu gibi okunur:
 *   v1:<base64(nonce[24] + şifreli)>   XChaCha20-Poly1305 (sodium)
 *   v2:<base64(iv[12] + etiket[16] + şifreli)>   AES-256-GCM (sodium yoksa)
 * Öneki olmayan değer, şifreleme gelmeden önce yazılmış düz metindir ve olduğu gibi döner.
 */
final class Sealer
{
    private const AAD = 'pano';

    /** @param string $key 32 baytlık anahtar */
    public function __construct(private readonly string $key) {}

    public function seal(string $plain): string
    {
        if ($plain === '') {
            return '';
        }
        if (\function_exists('sodium_crypto_aead_xchacha20poly1305_ietf_encrypt')) {
            $nonce = random_bytes(24);

            return 'v1:'.base64_encode($nonce.sodium_crypto_aead_xchacha20poly1305_ietf_encrypt($plain, self::AAD, $nonce, $this->key));
        }
        $iv = random_bytes(12);
        $tag = '';
        $cipher = openssl_encrypt($plain, 'aes-256-gcm', $this->key, OPENSSL_RAW_DATA, $iv, $tag, self::AAD);

        return 'v2:'.base64_encode($iv.$tag.$cipher);
    }

    /** Çözülemeyen (bozuk ya da başka anahtarla şifrelenmiş) değer için boş metin döner. */
    public function unseal(?string $value): string
    {
        if ($value === null || $value === '') {
            return '';
        }
        $version = substr($value, 0, 3);
        if ($version !== 'v1:' && $version !== 'v2:') {
            return $value;
        }
        $bytes = base64_decode(substr($value, 3), true);
        if ($bytes === false) {
            return '';
        }
        if ($version === 'v1:') {
            if (! \function_exists('sodium_crypto_aead_xchacha20poly1305_ietf_decrypt') || \strlen($bytes) < 40) {
                return '';
            }
            $plain = sodium_crypto_aead_xchacha20poly1305_ietf_decrypt(substr($bytes, 24), self::AAD, substr($bytes, 0, 24), $this->key);
        } else {
            if (\strlen($bytes) < 28) {
                return '';
            }
            $plain = openssl_decrypt(substr($bytes, 28), 'aes-256-gcm', $this->key, OPENSSL_RAW_DATA, substr($bytes, 0, 12), substr($bytes, 12, 16), self::AAD);
        }

        return $plain === false ? '' : $plain;
    }

    public function isSealed(?string $value): bool
    {
        return $value !== null && (str_starts_with($value, 'v1:') || str_starts_with($value, 'v2:'));
    }
}
