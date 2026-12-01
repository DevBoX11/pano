<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Controllers\OAuthController;
use App\Http\Input;
use App\Models\AiGrant;
use App\Models\User;
use App\Services\AiAccess\Tokens;
use App\Services\Audit\AuditLog;
use App\Services\Projects\Perms;
use App\Support\Dates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Yapay zekâ bağlantıları: kişinin kendi bağlantıları (Hesabım) ve projedeki bütün bağlantılar (Proje ayarları). */
final class AiGrantController extends Controller
{
    public function __construct(private readonly Tokens $tokens, private readonly AuditLog $audit) {}

    public function mine(Request $request, User $user): JsonResponse
    {
        $rows = AiGrant::query()->allProjects()->where('user_id', $user->id)->whereNull('revoked_at')->orderByDesc('id')->get();
        $names = DB::table('pano_projects')->pluck('name', 'id');

        return $this->ok([
            'mcp_url' => OAuthController::issuer($request).'/mcp.php',
            'grants' => $rows->map(fn (AiGrant $g) => self::row($g) + ['project' => (string) ($names[$g->project_id] ?? '')])->values()->all(),
        ]);
    }

    public function revokeMine(Request $request, User $user): JsonResponse
    {
        $g = AiGrant::query()->allProjects()->whereKey(Input::json($request)->int('id'))->where('user_id', $user->id)->whereNull('revoked_at')->first()
            ?? $this->fail(404, 'Bağlantı bulunamadı.');
        $this->tokens->revokeGrant((int) $g->id);
        $this->audit->record('ai_revoke', (int) $user->id, $g->client_name);

        return $this->ok();
    }

    public function project(): JsonResponse
    {
        $users = DB::table('pano_users')->pluck('username', 'id');
        $rows = AiGrant::query()->whereNull('revoked_at')->orderByDesc('id')->get();

        return $this->ok(['grants' => $rows->map(fn (AiGrant $g) => self::row($g) + ['username' => (string) ($users[$g->user_id] ?? '?')])->values()->all()]);
    }

    public function revokeProject(Request $request, User $user): JsonResponse
    {
        $g = AiGrant::query()->whereKey(Input::json($request)->int('id'))->whereNull('revoked_at')->first() ?? $this->fail(404, 'Bağlantı bulunamadı.');
        $this->tokens->revokeGrant((int) $g->id);
        $this->audit->record('ai_revoke', (int) $user->id, $g->client_name.' · kişi '.$g->user_id);

        return $this->ok();
    }

    /** @return array<string, mixed> */
    private static function row(AiGrant $g): array
    {
        return [
            'id' => (int) $g->id, 'client_name' => $g->client_name, 'perms' => Perms::normalize($g->perms), 'owner_actions' => (bool) $g->owner_actions,
            'created_at' => Dates::iso($g->created_at), 'last_used_at' => Dates::iso($g->last_used_at),
        ];
    }
}
