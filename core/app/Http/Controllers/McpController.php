<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Exceptions\ApiException;
use App\Services\AiAccess\Tokens;
use App\Services\AiAccess\Toolbox;
use App\Support\AppName;
use App\Support\Throttle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use stdClass;
use Symfony\Component\HttpFoundation\Response;

/**
 * MCP sunucusu (mcp.php): Claude, ChatGPT ve benzeri asistanlar panele buradan bağlanır.
 * Akış yok (Streamable HTTP, her istek tek JSON yanıtı); kimlik OAuth erişim belirteci (oauth.php).
 */
final class McpController extends Controller
{
    public const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

    public const CALLS_PER_MINUTE = 120;

    public function __construct(private readonly Tokens $tokens, private readonly Toolbox $toolbox) {}

    public function __invoke(Request $request): Response
    {
        if (! $request->isMethod('POST')) {
            return response('', 405, ['Allow' => 'POST']);
        }
        $header = (string) $request->headers->get('Authorization', '');
        $grant = str_starts_with($header, 'Bearer ') ? $this->tokens->authenticate(substr($header, 7)) : null;
        $user = $grant !== null ? $this->tokens->user($grant) : null;
        if ($grant === null || $user === null) {
            $meta = OAuthController::issuer($request).'/oauth.php?meta=resource';

            return response()->json(['error' => 'invalid_token'], 401, ['WWW-Authenticate' => 'Bearer resource_metadata="'.$meta.'"']);
        }
        $msg = json_decode((string) $request->getContent(), true);
        if (! \is_array($msg) || ($msg['jsonrpc'] ?? null) !== '2.0' || ! \is_string($msg['method'] ?? null)) {
            return self::rpcError(null, -32600, 'Geçersiz istek.');
        }
        if (! \array_key_exists('id', $msg)) {
            return response('', 202); // bildirim (notifications/*): yanıt beklenmez
        }
        $id = $msg['id'];
        $params = \is_array($msg['params'] ?? null) ? $msg['params'] : [];

        switch ($msg['method']) {
            case 'initialize':
                $asked = \is_string($params['protocolVersion'] ?? null) ? $params['protocolVersion'] : '';

                return self::result($id, [
                    'protocolVersion' => \in_array($asked, self::VERSIONS, true) ? $asked : '2025-06-18',
                    'capabilities' => ['tools' => ['listChanged' => false]],
                    'serverInfo' => ['name' => AppName::get(), 'version' => (string) config('pano.version')],
                    'instructions' => AppName::get().': oyun geliştirme paneli. Araçlar bu kişinin seçtiği projede ve verdiği yetkiyle çalışır. '
                        .'Panoya kart eklemek için board_add_cards, görev için task_add/task_update, GDD için gdd_section_update en kolay yoldur. '
                        .'Belgeler: doc=1 tasarım belgesi, doc=2 görev tahtası. Silme ve geri alma işlemlerinden önce kullanıcıya sor.',
                ]);
            case 'ping':
                return self::result($id, []);
            case 'tools/list':
                return self::result($id, ['tools' => $this->toolbox->tools($grant, $user)]);
            case 'tools/call':
                try {
                    Throttle::hit('ai-call:'.$grant->id, self::CALLS_PER_MINUTE, 60, 'Çok fazla çağrı: bir dakika bekle.');
                } catch (ApiException $e) {
                    return response()->json(['jsonrpc' => '2.0', 'id' => $id, 'error' => ['code' => -32000, 'message' => (string) ($e->body['error'] ?? 'Çok fazla çağrı.')]], 429);
                }
                $name = \is_string($params['name'] ?? null) ? $params['name'] : '';
                $args = \is_array($params['arguments'] ?? null) ? $params['arguments'] : [];
                $result = $this->toolbox->call($grant, $user, $name, $args);

                return $result === null ? self::rpcError($id, -32602, 'Bilinmeyen ya da asistana kapalı araç: '.$name) : self::result($id, $result);
            default:
                return self::rpcError($id, -32601, 'Desteklenmeyen yöntem: '.$msg['method']);
        }
    }

    private static function result(mixed $id, array $result): JsonResponse
    {
        return response()->json(['jsonrpc' => '2.0', 'id' => $id, 'result' => $result === [] ? new stdClass : $result]);
    }

    private static function rpcError(mixed $id, int $code, string $message): JsonResponse
    {
        return response()->json(['jsonrpc' => '2.0', 'id' => $id, 'error' => ['code' => $code, 'message' => $message]]);
    }
}
