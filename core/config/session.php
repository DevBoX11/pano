<?php

return [
    // Oturum verisi sunucuda, panelin kapalı çalışma klasöründe durur; tarayıcıda yalnızca kimlik çerezi vardır.
    'driver' => env('SESSION_DRIVER', 'file'),
    'lifetime' => 30 * 24 * 60,
    'expire_on_close' => false,
    'encrypt' => false,
    'files' => storage_path('framework/sessions'),
    'connection' => null,
    'table' => 'sessions',
    'store' => null,
    'lottery' => [2, 100],
    // Çerez adı ve "secure" bayrağı her istekte bağlantıya göre ayarlanır (bkz. SessionCookie ara katmanı):
    // HTTPS'te "__Host-mbpano" (yalnızca bu alan adı, yalnızca HTTPS), aksi halde "mbpano".
    'cookie' => 'mbpano',
    'path' => '/',
    'domain' => null,
    'secure' => false,
    'http_only' => true,
    'same_site' => 'strict',
    'partitioned' => false,
    'serialization' => 'json',
];
