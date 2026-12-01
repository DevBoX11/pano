<?php

declare(strict_types=1);

namespace App\Services\System;

use App\Models\User;
use App\Services\Assets\AssetVault;
use App\Services\Auth\Passwords;
use App\Support\PanoConfig;

/** Güvenlik denetimi: Sistem sayfasında gösterilen kontrol listesi ve tek tıkla düzeltilebilenler. */
final class SecurityAudit
{
    public function __construct(private readonly AssetVault $assets, private readonly Passwords $passwords) {}

    /** @return list<array{id: string, ok: bool, label: string, fix: string}> */
    public function run(User $user): array
    {
        $root = PanoConfig::root();
        $config = PanoConfig::file();
        $perm = is_file($config) ? (fileperms($config) & 0777) : 0;
        $sessions = storage_path('framework/sessions');

        return [
            $this->check('https', request()->isSecure(), 'Bağlantı HTTPS ile şifreli',
                "hPanel > Güvenlik > SSL bölümünden alan adına SSL kur ve 'HTTPS'ye zorla' seçeneğini aç."),
            $this->check('install', ! is_file($root.'/install.php'), 'Kurulum sihirbazı (install.php) silinmiş',
                'Aşağıdaki Düzelt düğmesi siler.'),
            $this->check('config', $perm !== 0 && ! ($perm & 0007), 'config.php başkalarınca okunamıyor'.($perm ? sprintf(' (izin %o)', $perm) : ''),
                'Aşağıdaki Düzelt düğmesi izni 600 yapar.'),
            $this->check('app', is_file(base_path('.htaccess')) && ! is_file($root.'/index.html'), 'Panel kodu sadece giriş yapana gönderiliyor',
                'Güncellemeyi yeniden uygula.'),
            $this->check('sealed', $this->assets->allSealed(), 'Panel kod dosyaları sunucuda şifreli duruyor',
                'Paneli bir kez yenile; dosyalar ilk açılışta kendiliğinden şifrelenir.'),
            $this->check('htaccess', is_file($root.'/.htaccess') && is_file(config('pano.uploads').'/.htaccess') && is_file(storage_path('.htaccess')),
                'Erişim kuralları (.htaccess) yerinde', 'Güncellemeyi yeniden uygula.'),
            $this->check('signed', config('pano.update_keys') !== [] && \function_exists('sodium_crypto_sign_verify_detached'), 'Güncellemeler imzayla doğrulanıyor',
                'Sunucuda PHP "sodium" eklentisini aç (hPanel > PHP Yapılandırması > PHP Eklentileri).'),
            $this->check('totp', $user->hasTotp(), 'Hesabında iki adımlı doğrulama açık',
                'Hesap ve güvenlik bölümünden iki adımlı doğrulamayı aç.'),
            $this->check('passkey', $user->passkeys()->exists(), 'Hesabında geçiş anahtarı (passkey) var',
                'Hesap ve güvenlik bölümünden bir geçiş anahtarı ekle: şifresiz, oltalamaya dayanıklı giriş.'),
            $this->check('crypto', PanoConfig::keyStoredInConfig(), 'Gizli değerler (2FA anahtarları, GitHub tokenı) şifreli saklanıyor',
                'config.php yazılabilir olmalı; panel anahtarı kendisi oluşturur.'),
            $this->check('argon', $this->passwords->usesArgon(), 'Şifreler Argon2id ile saklanıyor',
                "Sunucunun PHP'sinde Argon2 yok; bcrypt kullanılıyor. hPanel > PHP Yapılandırması'ndan başka bir PHP 8.3+ sürümü seçmek genelde çözer."),
            $this->check('sessdir', is_dir($sessions) && is_writable($sessions), 'Oturum dosyaları panelin kendi kapalı klasöründe',
                'Panel klasörünün izinlerini 755 yap.'),
            $this->check('errors', ! config('app.debug'), 'Hata ayrıntıları ziyaretçiye gösterilmiyor',
                'Hata ayıklama kipi açık kalmış; panelin ayarlarında kapat.'),
            $this->check('php', version_compare(PHP_VERSION, '8.3', '>='), 'PHP sürümü güncel (8.3 ya da üstü)',
                "hPanel > PHP Yapılandırması'ndan PHP 8.3 ya da üstünü seç."),
            $this->check('phppatch', self::phpPatched(PHP_VERSION), 'PHP güvenlik yamaları yüklü ('.PHP_VERSION.')',
                'Sunucudaki PHP\'nin bilinen güvenlik açıkları var. hPanel > PHP Yapılandırması\'ndan aynı sürümün en yenisini ya da bir üst sürümü seç; Hostinger düzeltmeyi genelde birkaç gün içinde kendisi yükler.'),
        ];
    }

    /**
     * Kendiliğinden düzeltilebilenleri düzeltir.
     *
     * @return list<string> Yapılan işlemler
     */
    public function fix(): array
    {
        $done = [];
        $install = PanoConfig::root().'/install.php';
        if (is_file($install) && @unlink($install)) {
            $done[] = 'install.php silindi';
        }
        $config = PanoConfig::file();
        if (is_file($config) && (fileperms($config) & 0077) && @chmod($config, 0600)) {
            $done[] = 'config.php izinleri 600 yapıldı';
        }
        clearstatcache();

        return $done;
    }

    /** Bilinen güvenlik açığı olmayan en düşük yama sürümleri (roave/security-advisories, Kasım 2026). */
    private const PHP_SAFE = ['8.2' => '8.2.35', '8.3' => '8.3.36', '8.4' => '8.4.27', '8.5' => '8.5.12'];

    public static function phpPatched(string $version): bool
    {
        $minor = implode('.', \array_slice(explode('.', $version), 0, 2));
        $safe = self::PHP_SAFE[$minor] ?? null;

        return $safe === null ? version_compare($version, '8.6', '>=') : version_compare(preg_replace('/[^0-9.].*$/', '', $version), $safe, '>=');
    }

    private function check(string $id, bool $ok, string $label, string $fix): array
    {
        return ['id' => $id, 'ok' => $ok, 'label' => $label, 'fix' => $ok ? '' : $fix];
    }
}
