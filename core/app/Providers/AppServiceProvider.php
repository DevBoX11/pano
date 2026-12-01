<?php

declare(strict_types=1);

namespace App\Providers;

use App\Services\AiAccess\AiCaller;
use App\Services\Assets\AssetVault;
use App\Services\Auth\PanoGuard;
use App\Services\Auth\SessionRegistry;
use App\Services\Crypto\Sealer;
use App\Services\Database\RetryingMySqlConnector;
use App\Services\Projects\ProjectContext;
use App\Services\System\Upgrade;
use App\Services\Update\GitHubReleases;
use App\Services\Update\Updater;
use App\Support\AppName;
use App\Support\PanoConfig;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Blade;
use Illuminate\Support\Facades\View;
use Illuminate\Support\ServiceProvider;

final class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Panel klasörü aynı zamanda web köküdür (index.php, assets/ burada)
        $this->app->usePublicPath(PanoConfig::root());

        // Paylaşımlı sunucunun anlık bağlantı reddetmelerinde yeniden deneyen bağlayıcı
        $this->app->bind('db.connector.mysql', RetryingMySqlConnector::class);

        $this->app->singleton(Sealer::class, fn () => new Sealer(PanoConfig::appKey()));
        $this->app->singleton(SessionRegistry::class);
        $this->app->scoped(ProjectContext::class);
        $this->app->scoped(AiCaller::class);

        $this->app->singleton(AssetVault::class, fn (Application $app) => new AssetVault(
            $app->make(Sealer::class),
            resource_path('panel'),
            storage_path('app/sealed'),
            hash_hkdf('sha256', PanoConfig::appKey(), 32, 'moganbox-pano/assets'),
        ));

        $this->app->singleton(Updater::class, fn () => new Updater(
            root: PanoConfig::root(),
            core: base_path(),
            backups: (string) config('pano.backups'),
            staging: storage_path('staging'),
            pending: config('pano.uploads').'/_guncelleme.zip',
            version: (string) config('pano.version'),
            keep: (int) config('pano.history.releases'),
        ));

        $this->app->singleton(GitHubReleases::class, fn (Application $app) => new GitHubReleases(
            $app->make(Sealer::class),
            (string) config('pano.github.api'),
            (string) config('pano.version'),
            (int) config('pano.limits.update'),
        ));

        $this->app->singleton(Upgrade::class, fn (Application $app) => new Upgrade(
            $app->make('migrator'),
            storage_path('framework/upgrade.ok'),
            (string) config('pano.version'),
            (int) config('pano.schema'),
        ));
    }

    public function boot(): void
    {
        // Panelin adı ve baş harfi (logo kutucuğu) bütün sayfalarda
        View::composer(['login', 'install', 'panel', 'oauth'], function ($view) {
            $name = AppName::get();
            $view->with(['appName' => $name, 'appInitial' => mb_strtoupper(mb_substr($name, 0, 1))]);
        });
        Auth::extend('pano', function (Application $app) {
            $guard = new PanoGuard($app->make(SessionRegistry::class));
            // Uzun ömürlü süreçlerde (testler) her yeni istekte koruyucunun önceki sonucu unutulur
            $app->refresh('request', $guard, 'setRequest');

            return $guard;
        });

        // @inline('js/login.js'): resources/ altındaki bir dosyayı sayfanın içine olduğu gibi yazar
        Blade::directive('inline', fn (string $path) => "<?php echo file_get_contents(resource_path({$path})); ?>");
    }
}
