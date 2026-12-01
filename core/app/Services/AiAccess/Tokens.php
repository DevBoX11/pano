<?php

declare(strict_types=1);

namespace App\Services\AiAccess;

use App\Models\AiGrant;
use App\Models\User;
use App\Services\Projects\ProjectAccess;
use App\Support\Dates;
use Illuminate\Support\Facades\DB;

/**
 * Yetki kodu, erişim ve yenileme belirteçleri. Yalnızca SHA-256 özetleri saklanır.
 * Erişim 1 saat, yenileme 30 gün ve her kullanımda döner; eski yenileme belirteci yeniden gelirse zincirin hepsi iptal edilir.
 */
final class Tokens
{
    public const ACCESS_TTL = 3600;

    public const REFRESH_TTL = 30 * 86400;

    public const CODE_TTL = 60;

    public function issueCode(AiGrant $grant, string $challenge, string $redirect, string $resource): string
    {
        $code = self::random('mgk_');
        DB::table('pano_oauth_codes')->insert([
            'hash' => hash('sha256', $code), 'grant_id' => $grant->id, 'challenge' => $challenge,
            'redirect_uri' => $redirect, 'resource' => $resource, 'expires_at' => Dates::in(self::CODE_TTL),
        ]);

        return $code;
    }

    /** @return array{access_token: string, refresh_token: string, expires_in: int, token_type: string, scope: string} */
    public function exchange(string $code, string $verifier, string $redirect, string $clientId): array
    {
        $row = DB::table('pano_oauth_codes')->where('hash', hash('sha256', $code))->first();
        $grant = $row !== null ? $this->grant((int) $row->grant_id) : null;
        $pkce = rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '=');
        if ($row === null || $grant === null || $row->used_at !== null || $row->expires_at < Dates::now()
            || $grant->client_id !== $clientId || $row->redirect_uri !== $redirect || \strlen($verifier) < 43 || ! hash_equals((string) $row->challenge, $pkce)) {
            throw Clients::bad('invalid_grant', 'Kod geçersiz, süresi dolmuş ya da daha önce kullanılmış.');
        }
        $claimed = DB::table('pano_oauth_codes')->where('id', $row->id)->whereNull('used_at')->update(['used_at' => Dates::now()]);
        if ($claimed !== 1) {
            throw Clients::bad('invalid_grant', 'Kod daha önce kullanılmış.');
        }

        return $this->pair($grant, bin2hex(random_bytes(16)));
    }

    /** @return array{access_token: string, refresh_token: string, expires_in: int, token_type: string, scope: string} */
    public function refresh(string $refresh, string $clientId): array
    {
        $row = DB::table('pano_oauth_tokens')->where('hash', hash('sha256', $refresh))->where('kind', 'refresh')->first();
        if ($row === null) {
            throw Clients::bad('invalid_grant', 'Yenileme belirteci geçersiz.');
        }
        if ($row->used_at !== null || $row->revoked_at !== null) {
            // Kullanılmış belirteç yeniden geldi: çalınmış olabilir, zincirin hepsi iptal
            DB::table('pano_oauth_tokens')->where('family', $row->family)->whereNull('revoked_at')->update(['revoked_at' => Dates::now()]);
            throw Clients::bad('invalid_grant', 'Yenileme belirteci geçersiz.');
        }
        $grant = $this->grant((int) $row->grant_id);
        if ($row->expires_at < Dates::now() || $grant === null || $grant->client_id !== $clientId || $this->user($grant) === null) {
            throw Clients::bad('invalid_grant', 'Yenileme belirteci geçersiz.');
        }
        DB::table('pano_oauth_tokens')->where('id', $row->id)->update(['used_at' => Dates::now()]);
        DB::table('pano_oauth_tokens')->where('family', $row->family)->where('kind', 'access')->whereNull('revoked_at')->update(['revoked_at' => Dates::now()]);

        return $this->pair($grant, (string) $row->family);
    }

    /** Erişim belirtecinin izni; geçersizse, izin kesilmişse ya da kişi artık projede değilse null. */
    public function authenticate(string $access): ?AiGrant
    {
        $row = DB::table('pano_oauth_tokens')->where('hash', hash('sha256', $access))->where('kind', 'access')->first();
        if ($row === null || $row->revoked_at !== null || $row->expires_at < Dates::now()) {
            return null;
        }
        $grant = $this->grant((int) $row->grant_id);
        if ($grant === null || $this->user($grant) === null) {
            return null;
        }
        if ($grant->last_used_at === null || $grant->last_used_at < Dates::ago(60)) {
            AiGrant::query()->allProjects()->whereKey($grant->id)->update(['last_used_at' => Dates::now()]);
        }

        return $grant;
    }

    /** Belirteci (ve zincirini) iptal eder; bilinmeyen belirteçte de sessizce başarılı (RFC 7009). */
    public function revoke(string $token): void
    {
        $row = DB::table('pano_oauth_tokens')->where('hash', hash('sha256', $token))->first();
        if ($row !== null) {
            DB::table('pano_oauth_tokens')->where('family', $row->family)->whereNull('revoked_at')->update(['revoked_at' => Dates::now()]);
        }
    }

    /** İzni kesince bütün belirteçleri de iptal olur. */
    public function revokeGrant(int $grantId): void
    {
        AiGrant::query()->allProjects()->whereKey($grantId)->whereNull('revoked_at')->update(['revoked_at' => Dates::now()]);
        DB::table('pano_oauth_tokens')->where('grant_id', $grantId)->whereNull('revoked_at')->update(['revoked_at' => Dates::now()]);
    }

    public function user(AiGrant $grant): ?User
    {
        $user = User::query()->find($grant->user_id);

        return $user !== null && ProjectAccess::member($user, (int) $grant->project_id) !== null ? $user : null;
    }

    private function grant(int $id): ?AiGrant
    {
        return AiGrant::query()->allProjects()->whereKey($id)->whereNull('revoked_at')->first();
    }

    /** @return array{access_token: string, refresh_token: string, expires_in: int, token_type: string, scope: string} */
    private function pair(AiGrant $grant, string $family): array
    {
        $access = self::random('mga_');
        $refresh = self::random('mgf_');
        DB::table('pano_oauth_tokens')->insert([
            ['hash' => hash('sha256', $access), 'grant_id' => $grant->id, 'kind' => 'access', 'family' => $family, 'expires_at' => Dates::in(self::ACCESS_TTL), 'used_at' => null, 'revoked_at' => null],
            ['hash' => hash('sha256', $refresh), 'grant_id' => $grant->id, 'kind' => 'refresh', 'family' => $family, 'expires_at' => Dates::in(self::REFRESH_TTL), 'used_at' => null, 'revoked_at' => null],
        ]);

        return ['access_token' => $access, 'refresh_token' => $refresh, 'expires_in' => self::ACCESS_TTL, 'token_type' => 'Bearer', 'scope' => 'panel'];
    }

    private static function random(string $prefix): string
    {
        return $prefix.rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    }
}
