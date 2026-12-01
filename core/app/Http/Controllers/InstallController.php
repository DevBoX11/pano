<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Enums\Role;
use App\Models\Project;
use App\Models\User;
use App\Services\Audit\AuditLog;
use App\Services\Auth\PasswordPolicy;
use App\Services\Auth\Passwords;
use App\Services\Database\ConnectionProblem;
use App\Services\Images\ImageStore;
use App\Services\Projects\ProjectBackfill;
use App\Services\Projects\Projects;
use App\Services\System\Fonts;
use App\Services\System\Upgrade;
use App\Support\AppName;
use App\Support\Dates;
use App\Support\PanoConfig;
use App\Support\Text;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Kurulum sihirbazı (install.php): sunucuyu denetler, veritabanı bağlantısını dener, tabloları ve ilk hesabı
 * oluşturur, config.php dosyasını yazar. Kurulu bir panelde ayarları yeniden yapmak yalnızca giriş yapmış kullanıcıya açıktır.
 */
final class InstallController extends Controller
{
    private const TABLES = ['pano_logs', 'pano_images', 'pano_boards', 'pano_users', 'pano_meta', 'pano_board_versions', 'pano_shares',
        'pano_docs', 'pano_doc_versions', 'pano_sessions', 'pano_passkeys', 'pano_migrations'];

    public function __construct(
        private readonly Upgrade $upgrade,
        private readonly PasswordPolicy $policy,
        private readonly Passwords $passwords,
        private readonly ImageStore $uploads,
        private readonly AuditLog $audit,
    ) {}

    public function __invoke(Request $request): Response
    {
        $session = $request->session();
        $checks = $this->checks();
        $blocking = array_filter($checks, fn (array $c) => $c['required'] && ! $c['ok']) !== [];

        $config = PanoConfig::load();
        [$existingUser, $configError] = $this->currentState($config);
        $installed = $existingUser !== '';
        $signedIn = $installed && Auth::check();
        // Ayarları yeniden yapmak (veritabanı bilgilerini değiştirmek) yalnızca yöneticiye açık
        $admin = $signedIn && Auth::user() instanceof User && Auth::user()->role() === Role::Admin;
        $force = $request->query->has('yeniden') && $admin;
        // config.php var ama veritabanına ulaşılamıyorsa sihirbaz kilitlenir: yoksa herkes ayarları kendi veritabanına çevirebilirdi
        $locked = $config !== null && ! $installed && ! $admin;

        if (! $session->has('install_csrf')) {
            $session->put('install_csrf', bin2hex(random_bytes(16)));
        }
        $view = [
            'version' => config('pano.version'), 'fonts' => Fonts::css(), 'checks' => $checks, 'blocking' => $blocking,
            'installed' => $installed, 'force' => $force, 'signedIn' => $signedIn, 'existingUser' => $existingUser,
            'configError' => $locked ? '' : $configError, 'locked' => $locked, 'admin' => $admin, 'hasConfig' => $config !== null, 'done' => false, 'errors' => [], 'notes' => [],
            'manualConfig' => '', 'accountCreated' => false,
            'values' => ['db_host' => $config['db_host'] ?? 'localhost', 'db_name' => $config['db_name'] ?? '', 'db_user' => $config['db_user'] ?? '', 'username' => '', 'app_name' => '', 'project_name' => ''],
        ];

        if ($request->isMethod('POST') && (! $installed || $force) && ! $locked && ! $blocking) {
            $view = array_merge($view, hash_equals((string) $session->get('install_csrf'), (string) $request->request->get('csrf', ''))
                ? $this->install($request, $config)
                : ['errors' => ['form' => 'Form süresi doldu. Sayfayı yenileyip tekrar dene.']]);
            if ($view['done']) {
                $session->put('install_csrf', bin2hex(random_bytes(16)));
            }
        }
        $view['csrf'] = $session->get('install_csrf');

        return response()->view('install', $view);
    }

    /**
     * Formu işler.
     *
     * @param  array<string, mixed>|null  $current  Şu anki config.php
     * @return array<string, mixed> Görünüme eklenecek alanlar
     */
    private function install(Request $request, ?array $current): array
    {
        $field = fn (string $key) => \is_string($v = $request->request->get($key)) ? $v : '';
        $values = [
            'db_host' => trim($field('db_host')) ?: 'localhost', 'db_name' => trim($field('db_name')), 'db_user' => trim($field('db_user')), 'username' => trim($field('username')),
            'app_name' => trim($field('app_name')), 'project_name' => trim($field('project_name')),
        ];
        $dbPass = $field('db_pass');
        // Şifre boş bırakıldıysa ve aynı veritabanı kullanıcısıysa kayıtlı şifre kullanılır
        if ($dbPass === '' && $current !== null && $current['db_user'] === $values['db_user'] && $current['db_name'] === $values['db_name']) {
            $dbPass = (string) $current['db_pass'];
        }

        $errors = array_filter([
            'db_name' => $values['db_name'] === '' ? 'Veritabanı adını yaz.' : null,
            'db_user' => $values['db_user'] === '' ? 'Veritabanı kullanıcı adını yaz.' : null,
            'db_pass' => $dbPass === '' ? 'Veritabanı şifresini yaz.' : null,
            'app_name' => $values['app_name'] !== '' && AppName::clean($values['app_name']) === '' ? 'Panel adı en çok '.AppName::MAX.' karakter olabilir.' : null,
            'project_name' => mb_strlen($values['project_name']) > 80 ? 'Proje adı en çok 80 karakter olabilir.' : null,
        ]);
        if ($errors !== []) {
            return ['values' => $values, 'errors' => $errors];
        }

        $settings = ['db_host' => $values['db_host'], 'db_port' => 3306, 'db_name' => $values['db_name'], 'db_user' => $values['db_user'], 'db_pass' => $dbPass];
        try {
            $this->connect($settings);
        } catch (Throwable $e) {
            return ['values' => $values, 'errors' => ['db' => ConnectionProblem::hint($e)]];
        }

        $notes = [];
        try {
            if ($request->request->getBoolean('reset')) {
                array_map(fn (string $table) => Schema::dropIfExists($table), self::TABLES);
            }
            $this->upgrade->migrate();
            $existing = (string) User::query()->orderBy('id')->value('username');
        } catch (Throwable $e) {
            return ['values' => $values, 'errors' => ['db' => 'Tablolar oluşturulamadı: '.Text::limit($e->getMessage(), 180)]];
        }

        $needAccount = $existing === '';
        if (! $needAccount) {
            $notes[] = "Veritabanındaki mevcut hesap korundu: {$existing}. Bu hesapla giriş yapabilirsin.";
        } else {
            $pw1 = $field('pw1');
            $errors = array_filter([
                'username' => ! $this->policy->validUsername($values['username']) ? PasswordPolicy::USERNAME_HINT : null,
                'pw1' => $this->policy->problem($pw1, $values['username']),
                'pw2' => $pw1 !== $field('pw2') ? 'İki şifre aynı değil.' : null,
            ]);
            if ($errors !== []) {
                return ['values' => $values, 'errors' => $errors];
            }
            $user = User::query()->create([
                'username' => $values['username'], 'password_hash' => $this->passwords->hash($pw1), 'role' => 'admin', 'created_at' => Dates::now(),
            ]);
            ProjectBackfill::run(); // ilk hesap ilk projenin sahibi olur
            AppName::set($values['app_name'] !== '' ? $values['app_name'] : AppName::DEFAULT);
            if ($values['project_name'] !== '') {
                Project::query()->whereKey(1)->update(['name' => Projects::cleanName($values['project_name'])]);
            }
            Auth::guard()->login($user, 'setup');
            $this->audit->record('setup', (int) $user->id, 'install.php');
        }

        // Çerezleri ve gizli değerleri şifreleyen anahtar, kullanılmakta olan anahtarla aynı kalmalı
        $settings['app_key'] = base64_encode(PanoConfig::appKey());
        $manual = '';
        if (! PanoConfig::write($settings)) {
            $manual = "<?php\nreturn ".var_export($settings, true).";\n";
            $notes[] = 'config.php dosyası yazılamadı. Aşağıdaki metni panel klasöründe config.php adlı bir dosyaya yapıştırıp kaydet.';
        }
        $this->upgrade->forget();
        // Kurulum bitti: sihirbaz kendini siler (ayarlar elle yazılacaksa kalır)
        if ($manual === '' && is_file($wizard = PanoConfig::root().'/install.php') && @unlink($wizard)) {
            $notes[] = 'Güvenlik için install.php silindi.';
        }

        return ['values' => $values, 'done' => true, 'notes' => $notes, 'manualConfig' => $manual, 'accountCreated' => $needAccount];
    }

    /** Verilen ayarlarla bağlanır; sonraki bütün veritabanı işlemleri bu bağlantıyı kullanır. */
    private function connect(array $settings): void
    {
        config(['database.connections.mysql' => array_merge(config('database.connections.mysql'), [
            'host' => $settings['db_host'], 'port' => $settings['db_port'], 'database' => $settings['db_name'],
            'username' => $settings['db_user'], 'password' => $settings['db_pass'],
        ])]);
        DB::purge();
        DB::connection()->getPdo();
    }

    /** @return array{0: string, 1: string} [panelin ilk hesabının adı (kurulu değilse boş), şu anki ayarların hatası] */
    private function currentState(?array $config): array
    {
        if ($config === null) {
            return ['', ''];
        }
        try {
            return [Schema::hasTable('pano_users') ? (string) User::query()->orderBy('id')->value('username') : '', ''];
        } catch (Throwable $e) {
            return ['', ConnectionProblem::hint($e)];
        }
    }

    /** @return list<array{name: string, ok: bool, fix: string, required: bool}> Sunucu ön koşulları */
    private function checks(): array
    {
        $root = PanoConfig::root();
        $check = fn (string $name, bool $ok, string $fix, bool $required) => compact('name', 'ok', 'fix', 'required');

        return [
            $check('PHP 8.3 veya üstü', version_compare(PHP_VERSION, '8.3.0', '>='), 'Sürüm '.PHP_VERSION.'. hPanel > PHP Yapılandırması bölümünden 8.3 seç.', true),
            $check('PDO MySQL eklentisi', \extension_loaded('pdo_mysql'), 'hPanel > PHP Yapılandırması > PHP Eklentileri bölümünden pdo_mysql eklentisini aç.', true),
            $check('Panel klasörüne yazma izni', is_writable($root) || (is_file(PanoConfig::file()) && is_writable(PanoConfig::file())), "Dosya Yöneticisi'nde panel klasörüne sağ tıkla > İzinler > 755 yap.", true),
            $check('uploads klasörü', $this->uploads->ensureDirectory(), 'panel içinde "uploads" adlı bir klasör oluştur ve izinlerini 755 yap.', true),
            $check('storage klasörü', is_writable(storage_path('framework')), 'panel içindeki "storage" klasörünün izinlerini 755 yap.', true),
            $check('zip (panel içinden güncelleme)', class_exists(\ZipArchive::class), 'Zorunlu değil. Kapalıysa güncellemeleri elle yüklemen gerekir.', false),
            $check('sodium (gizli değerlerin şifrelenmesi)', \function_exists('sodium_crypto_aead_xchacha20poly1305_ietf_encrypt'), 'Zorunlu değil; yoksa AES-256-GCM kullanılır.', false),
        ];
    }
}
