<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Enums\Module;
use App\Exceptions\ApiException;
use App\Http\Csp;
use App\Models\Project;
use App\Models\User;
use App\Services\AiAccess\Clients;
use App\Services\AiAccess\Grants;
use App\Services\AiAccess\Redirects;
use App\Services\AiAccess\Tokens;
use App\Services\Audit\AuditLog;
use App\Services\Auth\Passwords;
use App\Services\Auth\Reauth;
use App\Services\Projects\ProjectAccess;
use App\Services\System\Fonts;
use App\Support\AppName;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/**
 * Yapay zekâ bağlantısı için OAuth 2.1 yetkilendirme sunucusu (oauth.php).
 * Asistan (Claude, ChatGPT) kişinin hesabıyla, kişinin seçtiği projede ve verdiği yetkiyle çalışır.
 */
final class OAuthController extends Controller
{
    public function __construct(private readonly Clients $clients, private readonly Tokens $tokens, private readonly AuditLog $audit) {}

    public function __invoke(Request $request): Response
    {
        $meta = (string) $request->query('meta', '');
        if ($meta !== '') {
            return $meta === 'server' ? $this->serverMeta($request) : $this->resourceMeta($request);
        }

        return match ((string) $request->query('step', '')) {
            'register' => $this->register($request),
            'authorize' => $request->isMethod('POST') ? $this->decide($request) : $this->authorize($request),
            'token' => $this->token($request),
            'revoke' => $this->revoke($request),
            default => response()->json(['error' => 'invalid_request'], 404),
        };
    }

    public static function issuer(Request $request): string
    {
        return rtrim($request->getSchemeAndHttpHost().$request->getBasePath(), '/');
    }

    private function resourceMeta(Request $request): JsonResponse
    {
        $root = self::issuer($request);

        return response()->json([
            'resource' => $root.'/mcp.php', 'authorization_servers' => [$root],
            'scopes_supported' => ['panel'], 'bearer_methods_supported' => ['header'], 'resource_name' => AppName::get(),
        ]);
    }

    private function serverMeta(Request $request): JsonResponse
    {
        $root = self::issuer($request);
        $at = fn (string $step) => $root.'/oauth.php?step='.$step;

        return response()->json([
            'issuer' => $root,
            'authorization_endpoint' => $at('authorize'), 'token_endpoint' => $at('token'),
            'registration_endpoint' => $at('register'), 'revocation_endpoint' => $at('revoke'),
            'response_types_supported' => ['code'], 'grant_types_supported' => ['authorization_code', 'refresh_token'],
            'code_challenge_methods_supported' => ['S256'], 'token_endpoint_auth_methods_supported' => ['none'],
            'client_id_metadata_document_supported' => true, 'authorization_response_iss_parameter_supported' => true,
            'scopes_supported' => ['panel'],
        ]);
    }

    private function register(Request $request): JsonResponse
    {
        $json = json_decode((string) $request->getContent(), true);
        try {
            return response()->json($this->clients->register(\is_array($json) ? $json : []), 201);
        } catch (ApiException $e) {
            return response()->json($e->body, 400);
        }
    }

    /** @return array{client: array{name: string, redirect_uris: list<string>}, params: array<string, string>}|string İstek ya da hata cümlesi */
    private function request(Request $request): array|string
    {
        $q = fn (string $k) => \is_string($v = $request->query($k)) ? $v : '';
        $params = ['client_id' => $q('client_id'), 'redirect_uri' => $q('redirect_uri'), 'state' => $q('state'),
            'code_challenge' => $q('code_challenge'), 'resource' => $q('resource')];
        $client = $params['client_id'] !== '' ? $this->clients->resolve($params['client_id']) : null;
        if ($client === null) {
            return 'Bu asistan tanınmadı. Bağlantıyı asistanın kendi ekranından yeniden başlat.';
        }
        if (! Redirects::matches($params['redirect_uri'], $client['redirect_uris'])) {
            return 'Asistanın dönüş adresine izin verilmiyor.';
        }
        if ($q('response_type') !== 'code' || $q('code_challenge_method') !== 'S256' || \strlen($params['code_challenge']) < 43) {
            return 'Bağlantı isteği eksik (PKCE gerekli).';
        }

        return ['client' => $client, 'params' => $params];
    }

    private function authorize(Request $request): Response
    {
        $nonce = Csp::nonce($request);
        $req = $this->request($request);
        if (\is_string($req)) {
            return $this->page($request, 'error', ['message' => $req], 400);
        }
        $user = Auth::user();
        if (! $user instanceof User) {
            // Panelin kendi giriş ekranı; girişten sonra sayfa yenilenir ve izin ekranı açılır
            return response()->view('login', ['nonce' => $nonce, 'fonts' => Fonts::css(), 'shareBad' => false]);
        }

        return $this->consent($request, $user, $req);
    }

    /** @param array{client: array{name: string, redirect_uris: list<string>}, params: array<string, string>} $req */
    private function consent(Request $request, User $user, array $req, string $error = ''): Response
    {
        $csrf = $request->session()->get('oauth_csrf');
        if (! \is_string($csrf)) {
            $csrf = bin2hex(random_bytes(16));
            $request->session()->put('oauth_csrf', $csrf);
        }
        $projects = Project::query()->join('pano_project_members as m', 'm.project_id', '=', 'pano_projects.id')
            ->where('m.user_id', $user->id)->whereNull('pano_projects.disabled_at')->orderBy('pano_projects.id')
            ->get(['pano_projects.id', 'pano_projects.name', 'm.role'])->map(fn ($p) => ['id' => (int) $p->id, 'name' => (string) $p->name, 'owner' => $p->getAttribute('role') === 'owner'])->all();

        return $this->page($request, 'consent', [
            'client' => $req['client']['name'], 'host' => (string) parse_url($req['params']['redirect_uri'], PHP_URL_HOST),
            'user' => $user->full_name ?: $user->username, 'projects' => $projects, 'csrf' => $csrf, 'error' => $error,
            'modules' => array_map(fn (Module $m) => ['key' => $m->value, 'label' => $m->label()], Module::cases()),
            'needPassword' => ! Reauth::fresh(),
        ]);
    }

    private function decide(Request $request): Response
    {
        $req = $this->request($request);
        if (\is_string($req)) {
            return $this->page($request, 'error', ['message' => $req], 400);
        }
        $user = Auth::user();
        $csrf = $request->session()->get('oauth_csrf');
        if (! $user instanceof User || ! \is_string($csrf) || ! hash_equals($csrf, (string) $request->input('csrf'))) {
            return $this->page($request, 'error', ['message' => 'Oturum süresi doldu. Bağlantıyı asistanın ekranından yeniden başlat.'], 400);
        }
        $p = $req['params'];
        $back = fn (array $extra) => $p['redirect_uri'].(str_contains($p['redirect_uri'], '?') ? '&' : '?')
            .http_build_query($extra + ['state' => $p['state'], 'iss' => self::issuer($request)]);
        if ($request->input('decision') !== 'allow') {
            return $this->page($request, 'redirect', ['url' => $back(['error' => 'access_denied']), 'allowed' => false]);
        }
        if (! Reauth::fresh()) {
            if (! app(Passwords::class)->matches($user, (string) $request->input('password'))) {
                return $this->consent($request, $user, $req, 'Şifre yanlış.');
            }
            Reauth::mark();
        }
        $project = (int) $request->input('project');
        $member = ProjectAccess::member($user, $project);
        if ($member === null || Project::query()->whereKey($project)->whereNotNull('disabled_at')->exists()) {
            return $this->page($request, 'error', ['message' => 'Bu projeye izin veremezsin.'], 400);
        }
        $perms = \is_array($request->input('perm')) ? $request->input('perm') : [];
        $grant = Grants::create($user, $project, $p['client_id'], $req['client']['name'], $perms, (bool) $request->input('owner_actions'));
        $code = $this->tokens->issueCode($grant, $p['code_challenge'], $p['redirect_uri'], $p['resource']);
        $this->audit->record('ai_connect', (int) $user->id, $req['client']['name'].' · proje '.$project);

        return $this->page($request, 'redirect', ['url' => $back(['code' => $code]), 'allowed' => true]);
    }

    private function token(Request $request): JsonResponse
    {
        $in = fn (string $k) => \is_string($v = $request->input($k)) ? $v : '';
        try {
            $body = match ($in('grant_type')) {
                'authorization_code' => $this->tokens->exchange($in('code'), $in('code_verifier'), $in('redirect_uri'), $in('client_id')),
                'refresh_token' => $this->tokens->refresh($in('refresh_token'), $in('client_id')),
                default => throw Clients::bad('unsupported_grant_type', 'grant_type authorization_code ya da refresh_token olmalı.'),
            };
        } catch (ApiException $e) {
            return response()->json($e->body, 400, ['Cache-Control' => 'no-store']);
        }

        return response()->json($body, 200, ['Cache-Control' => 'no-store', 'Pragma' => 'no-cache']);
    }

    private function revoke(Request $request): JsonResponse
    {
        $token = $request->input('token');
        if (\is_string($token) && $token !== '') {
            $this->tokens->revoke($token);
        }

        return response()->json([]);
    }

    /** @param array<string, mixed> $data */
    private function page(Request $request, string $mode, array $data, int $status = 200): Response
    {
        return response()->view('oauth', ['nonce' => Csp::nonce($request), 'fonts' => Fonts::css(), 'mode' => $mode] + $data, $status);
    }
}
