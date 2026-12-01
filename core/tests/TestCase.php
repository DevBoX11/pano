<?php

declare(strict_types=1);

namespace Tests;

use App\Models\ProjectMember;
use App\Models\User;
use App\Services\Auth\Passwords;
use App\Services\Projects\ProjectContext;
use App\Services\System\Upgrade;
use App\Support\AppName;
use App\Support\Dates;
use App\Support\Files;
use App\Support\PanoConfig;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Sleep;

abstract class TestCase extends BaseTestCase
{
    use RefreshDatabase;

    public const PASSWORD = 'göl kıyısında üç kurbağa';

    /** Sızıntı servisinin (Have I Been Pwned) testlerde döndüreceği yanıt; boşsa hiçbir şifre sızmış sayılmaz. */
    protected string $pwned = '';

    protected function setUp(): void
    {
        parent::setUp();
        Sleep::fake();                 // hatalı girişlerdeki bekleme testleri yavaşlatmasın
        Http::preventStrayRequests();  // hiçbir test dışarıya istek atmasın
        Http::fake(['api.pwnedpasswords.com/*' => fn () => Http::response($this->pwned)]);
        $this->app->make(Upgrade::class)->forget();
        $this->app->make(ProjectContext::class)->clear();
        AppName::forget();
        config(['pano.human_check.enabled' => false]); // robot doğrulaması kendi testinde denenir
        // Her test boş bir panel klasörüyle başlar
        foreach (['uploads', 'backups', 'finance', 'reports'] as $dir) {
            Files::removeTree(PanoConfig::root().'/'.$dir);
        }
        @mkdir(PanoConfig::root().'/uploads', 0755);
    }

    /** Yeni bir tarayıcı: kendi çerezleri ve oturumu olan ayrı bir ziyaretçi. */
    protected function browser(): Browser
    {
        return new Browser($this);
    }

    protected function makeUser(string $name = 'yonetici', string $role = 'admin', string $password = self::PASSWORD): User
    {
        $user = User::query()->create([
            'username' => $name, 'password_hash' => $this->app->make(Passwords::class)->hash($password), 'role' => $role === 'admin' ? 'admin' : 'user', 'created_at' => Dates::now(),
        ]);
        // Test kullanıcıları, geçişteki gibi 1. projenin üyesidir: yönetici → sahip; editor/viewer → eski erişimin aynısı
        ProjectMember::query()->create([
            'project_id' => 1, 'user_id' => $user->id, 'role' => ProjectMember::roleFor($role), 'perms' => ProjectMember::permsFor($role), 'created_at' => Dates::now(),
        ]);

        return $user;
    }

    /** Giriş yapmış bir tarayıcı döner. */
    protected function signedIn(string $name = 'yonetici', string $role = 'admin'): Browser
    {
        $user = User::query()->where('username', $name)->first() ?? $this->makeUser($name, $role);
        $browser = $this->browser();
        $browser->post('login', ['username' => $user->username, 'password' => self::PASSWORD])->assertOk();

        return $browser;
    }
}
