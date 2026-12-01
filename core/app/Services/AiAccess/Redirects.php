<?php

declare(strict_types=1);

namespace App\Services\AiAccess;

/**
 * Asistanların OAuth dönüş adresleri. Yalnızca bilinen asistanlar ve yerel (Claude Code) adresler kabul edilir.
 */
final class Redirects
{
    public const EXACT = [
        'https://claude.ai/api/mcp/auth_callback',
        'https://chatgpt.com/connector_platform_oauth_redirect',
    ];

    public static function allowed(string $uri): bool
    {
        if (\in_array($uri, self::EXACT, true)) {
            return true;
        }
        if (preg_match('#^https://chatgpt\.com/connector/oauth/[A-Za-z0-9_-]{1,128}$#', $uri) === 1) {
            return true;
        }

        return self::loopback($uri) !== null;
    }

    /** Yerel adresi portsuz biçime çevirir (http://localhost/callback); yerel değilse null. */
    public static function loopback(string $uri): ?string
    {
        $p = parse_url($uri);
        if (! \is_array($p) || ($p['scheme'] ?? '') !== 'http' || ! \in_array($p['host'] ?? '', ['localhost', '127.0.0.1'], true)) {
            return null;
        }
        if (($p['path'] ?? '') !== '/callback' || isset($p['query']) || isset($p['fragment']) || isset($p['user'])) {
            return null;
        }

        return 'http://'.$p['host'].'/callback';
    }

    /** İstemcinin kayıtlı adreslerinden biriyle eşleşiyor mu (yerel adreslerde port önemsiz). @param list<string> $registered */
    public static function matches(string $uri, array $registered): bool
    {
        if (! self::allowed($uri)) {
            return false;
        }
        $loop = self::loopback($uri);
        foreach ($registered as $r) {
            if ($r === $uri || ($loop !== null && self::loopback($r) === $loop)) {
                return true;
            }
        }

        return false;
    }
}
