<?php

declare(strict_types=1);

namespace App\Services\AiAccess;

use App\Exceptions\ApiException;
use App\Support\Dates;
use App\Support\Text;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * OAuth istemcileri: Dinamik kayıt (DCR, RFC 7591) ya da istemci kimlik belgesi (CIMD: client_id bir HTTPS adresidir).
 */
final class Clients
{
    /** DCR: istemciyi kaydeder. @return array<string, mixed> RFC 7591 yanıtı */
    public function register(array $json): array
    {
        $uris = array_values(array_filter((array) ($json['redirect_uris'] ?? []), 'is_string'));
        if ($uris === [] || \count($uris) > 10) {
            throw self::bad('invalid_redirect_uri', 'redirect_uris gerekli.');
        }
        foreach ($uris as $u) {
            if (! Redirects::allowed($u)) {
                throw self::bad('invalid_redirect_uri', 'Bu dönüş adresine izin verilmiyor: '.$u);
            }
        }
        $id = 'mgc_'.bin2hex(random_bytes(16));
        $name = Text::limit(trim(\is_string($json['client_name'] ?? null) ? $json['client_name'] : 'Asistan'), 120) ?: 'Asistan';
        DB::table('pano_oauth_clients')->insert([
            'client_id' => $id, 'name' => $name, 'redirect_uris' => (string) json_encode($uris), 'kind' => 'dcr', 'created_at' => Dates::now(),
        ]);

        return [
            'client_id' => $id, 'client_name' => $name, 'redirect_uris' => $uris, 'token_endpoint_auth_method' => 'none',
            'grant_types' => ['authorization_code', 'refresh_token'], 'response_types' => ['code'], 'client_id_issued_at' => time(),
        ];
    }

    /** @return array{name: string, redirect_uris: list<string>}|null */
    public function resolve(string $clientId): ?array
    {
        $row = DB::table('pano_oauth_clients')->where('client_id', $clientId)->first();
        if ($row !== null && ($row->kind === 'dcr' || ($row->fetched_at !== null && $row->fetched_at > Dates::ago(86400)))) {
            return ['name' => (string) $row->name, 'redirect_uris' => (array) json_decode((string) $row->redirect_uris, true)];
        }
        if (! str_starts_with($clientId, 'https://') || \strlen($clientId) > 191) {
            return null;
        }

        return $this->fetch($clientId);
    }

    /** CIMD: istemcinin kendi adresinden kimlik belgesi (10 sn, 64 KB). @return array{name: string, redirect_uris: list<string>}|null */
    private function fetch(string $url): ?array
    {
        try {
            $r = Http::timeout(10)->withOptions(['allow_redirects' => false])->accept('application/json')->get($url);
            if (! $r->successful() || \strlen($r->body()) > 65536) {
                return null;
            }
            $doc = $r->json();
        } catch (Throwable) {
            return null;
        }
        if (! \is_array($doc) || ($doc['client_id'] ?? null) !== $url) {
            return null;
        }
        $uris = array_values(array_filter((array) ($doc['redirect_uris'] ?? []), fn ($u) => \is_string($u) && Redirects::allowed($u)));
        if ($uris === []) {
            return null;
        }
        $name = Text::limit(trim(\is_string($doc['client_name'] ?? null) ? $doc['client_name'] : parse_url($url, PHP_URL_HOST)), 120);
        DB::table('pano_oauth_clients')->updateOrInsert(['client_id' => $url], [
            'name' => $name, 'redirect_uris' => (string) json_encode($uris), 'kind' => 'cimd', 'created_at' => Dates::now(), 'fetched_at' => Dates::now(),
        ]);

        return ['name' => $name, 'redirect_uris' => $uris];
    }

    public static function bad(string $code, string $description): ApiException
    {
        return new ApiException(400, ['error' => $code, 'error_description' => $description]);
    }
}
