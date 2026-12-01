<?php

declare(strict_types=1);

namespace App\Services\Auth;

use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Şifre sızıntı listelerinde var mı? (Have I Been Pwned, k-anonimlik.)
 * Sunucudan yalnızca şifre özetinin ilk 5 karakteri çıkar; şifrenin kendisi hiçbir yere gönderilmez.
 */
final class PwnedPasswords
{
    private const ENDPOINT = 'https://api.pwnedpasswords.com/range/';

    /** Kaç kez sızdığını döner; servise ulaşılamazsa null. */
    public function count(string $password): ?int
    {
        $sha = strtoupper(sha1($password));
        try {
            $response = Http::timeout(4)->connectTimeout(3)
                ->withHeaders(['Add-Padding' => 'true', 'User-Agent' => 'Studio-Panel'])
                ->get(self::ENDPOINT.substr($sha, 0, 5));
        } catch (Throwable) {
            return null;
        }
        if ($response->status() !== 200) {
            return null;
        }
        $suffix = substr($sha, 5);
        foreach (explode("\n", $response->body()) as $line) {
            $parts = explode(':', trim($line));
            if (\count($parts) === 2 && hash_equals($suffix, strtoupper($parts[0]))) {
                return (int) $parts[1];
            }
        }

        return 0;
    }
}
