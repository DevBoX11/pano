<?php

declare(strict_types=1);

namespace App\Services\Auth;

/** Oturum listesinde gösterilen cihaz bilgisi. */
final class Device
{
    private const BROWSERS = ['Edg/' => 'Edge', 'OPR/' => 'Opera', 'SamsungBrowser' => 'Samsung Internet', 'Firefox/' => 'Firefox', 'CriOS' => 'Chrome', 'Chrome/' => 'Chrome', 'Safari/' => 'Safari'];

    private const SYSTEMS = ['iPhone' => 'iPhone', 'iPad' => 'iPad', 'Android' => 'Android', 'Windows' => 'Windows', 'Mac OS X' => 'Mac', 'Macintosh' => 'Mac', 'CrOS' => 'ChromeOS', 'Linux' => 'Linux'];

    /** Tarayıcı ve cihaz adını kısa ve okunur yazar: "Chrome · Windows" gibi. */
    public static function name(string $userAgent): string
    {
        $browser = self::firstMatch(self::BROWSERS, $userAgent) ?? 'Tarayıcı';
        $system = self::firstMatch(self::SYSTEMS, $userAgent);

        return $system !== null ? "{$browser} · {$system}" : $browser;
    }

    /** Adresin son bölümünü gizler: 203.0.113.x */
    public static function maskIp(string $ip): string
    {
        if (str_contains($ip, ':')) {
            return implode(':', \array_slice(explode(':', $ip), 0, 3)).':…';
        }
        $parts = explode('.', $ip);

        return \count($parts) === 4 ? "{$parts[0]}.{$parts[1]}.{$parts[2]}.x" : $ip;
    }

    /** @param array<string, string> $map */
    private static function firstMatch(array $map, string $userAgent): ?string
    {
        foreach ($map as $needle => $name) {
            if (str_contains($userAgent, $needle)) {
                return $name;
            }
        }

        return null;
    }
}
