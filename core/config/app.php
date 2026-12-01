<?php

use App\Support\PanoConfig;

return [
    'name' => 'Panel',
    'env' => env('APP_ENV', 'production'),
    'debug' => (bool) env('APP_DEBUG', false),
    'url' => env('APP_URL', 'http://localhost'),
    'timezone' => 'UTC',
    'locale' => 'tr',
    'fallback_locale' => 'en',
    'faker_locale' => 'tr_TR',
    'cipher' => 'AES-256-CBC',
    // Çerez şifreleme anahtarı, uygulama anahtarından türetilir (aynı anahtar iki ayrı algoritmada kullanılmaz).
    'key' => 'base64:'.base64_encode(hash_hkdf('sha256', PanoConfig::appKey(), 32, 'moganbox-pano/cookies')),
    'previous_keys' => [],
    'maintenance' => ['driver' => 'file', 'store' => 'file'],
];
