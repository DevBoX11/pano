<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Enums\Access;
use App\Enums\Module;
use App\Http\Csp;
use App\Http\Resources\Profile;
use App\Models\User;
use App\Services\Assets\AssetVault;
use App\Services\Boards\Boards;
use App\Services\Projects\ProjectAccess;
use App\Services\Projects\ProjectContext;
use App\Services\Shares\Shares;
use App\Services\System\Fonts;
use App\Services\System\Upgrade;
use App\Support\AppName;
use App\Support\PanoConfig;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Panelin tek sayfası (index.php).
 *
 * Panelin kodu (CSS, JavaScript, sayfa yapısı) yalnızca giriş yapmış kullanıcıya ya da geçerli bir paylaşım
 * bağlantısına gönderilir. Diğer herkes küçük, kendi içinde tamam bir giriş ekranı görür.
 */
final class ShellController extends Controller
{
    /** asset.php bu süre içinde veritabanına gitmeden dosya verir. */
    private const ASSET_PERMIT = 300;

    /** 3.x'teki arayüz seçimi çerezi; artık tek arayüz var, görülürse silinir. */
    private const LEGACY_UI_COOKIE = 'pano_ui';

    public function __construct(private readonly AssetVault $assets, private readonly Shares $shares, private readonly Upgrade $upgrade, private readonly Boards $boards) {}

    public function __invoke(Request $request): Response
    {
        if (! PanoConfig::installed()) {
            return is_file(PanoConfig::root().'/install.php')
                ? new RedirectResponse('install.php')
                : response('Panel kurulmamış.', 503, ['Content-Type' => 'text/plain; charset=utf-8']);
        }
        // 3.x'in arayüz seçimi adresi (?arayuz=klasik) artık tek arayüze açılır
        if ($request->query->has('arayuz')) {
            return $this->forgetInterfaceChoice(new RedirectResponse('./'));
        }
        $nonce = Csp::nonce($request);

        // Veritabanına ulaşılamıyorsa giriş ekranı yine açılır; hata orada, anlaşılır bir cümleyle gösterilir
        $user = null;
        $share = null;
        $shareToken = strtolower((string) $request->query('s', ''));
        try {
            $this->upgrade->ensure();
            $user = Auth::user();
            if ($user === null && $shareToken !== '') {
                $share = $this->shares->find($shareToken);
            }
        } catch (Throwable $e) {
            report($e);
        }

        if ($user instanceof User || $share !== null) {
            if ($share !== null) {
                $request->session()->put('share', $shareToken);
            }

            return $this->panel($request, $user instanceof User ? $user : null, $nonce);
        }

        return response()->view('login', ['nonce' => $nonce, 'fonts' => Fonts::css(), 'shareBad' => $shareToken !== '']);
    }

    private function panel(Request $request, ?User $user, string $nonce): Response
    {
        $session = $request->session();
        $this->assets->prepare(); // kod dosyalarını (gerekiyorsa) şifreler
        $session->put('assets_until', time() + self::ASSET_PERMIT);

        if ($this->assets->index() === null) {
            return response('Panel dosyaları eksik ya da okunamadı. Güncellemeyi yeniden uygula.', 500, ['Content-Type' => 'text/plain; charset=utf-8']);
        }
        $bundle = $this->assets->bundle();
        $tag = fn (string $name) => ['url' => $this->assets->url($name, $session->getId()), 'sri' => $this->assets->sri($name)];

        Csp::allowExternalConnections($request);

        $response = response()->view('panel', [
            'nonce' => $nonce,
            'fonts' => Fonts::css(),
            'css' => array_map($tag, $bundle['css']),
            'js' => array_map($tag, $bundle['js']),
            'boot' => json_encode($this->boot($user), JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_INVALID_UTF8_SUBSTITUTE),
        ]);

        return $request->cookies->has(self::LEGACY_UI_COOKIE) ? $this->forgetInterfaceChoice($response) : $response;
    }

    /**
     * Sayfaya gömülen açılış verisi: durum, hesap ve kullanıcının etkin projesindeki ilk pano.
     *
     * @return array<string, mixed>
     */
    public function boot(?User $user): array
    {
        $boot = ['status' => [
            'ok' => true, 'version' => config('pano.version'), 'name' => AppName::get(), 'auth' => $user !== null, 'setup' => false,
            'user' => session('name'), 'pending2fa' => false,
        ]];
        if ($user !== null) {
            try {
                $preferred = session('project_id');
                $project = ProjectContext::forUser($user, is_numeric($preferred) ? (int) $preferred : null);
                if ($project !== null) {
                    app(ProjectContext::class)->set($project);
                    session()->put('project_id', $project);
                }
                $boot['me'] = Profile::of($user); // proje kurulduktan sonra: etkin proje ve yetkiler
                // Panoyu görme yetkisi olmayana pano gömülmez
                if ($project !== null && ProjectAccess::can($user, Module::Board, Access::View)) {
                    $boot['board'] = $this->boards->payload($this->boards->id(0));
                }
            } catch (Throwable $e) {
                report($e);
            }
        }

        return $boot;
    }

    private function forgetInterfaceChoice(Response $response): Response
    {
        $response->headers->setCookie(new Cookie(self::LEGACY_UI_COOKIE, '', 1, '/'));

        return $response;
    }
}
