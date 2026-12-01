<?php

use App\Support\PanoConfig;

return [
    // Sürüm numarası tek yerde: derleme ve güncelleme denetimi buradan okur.
    'version' => '4.31.0',

    // Güncelleme paketlerini imzalayan anahtarların açık (herkese açık) parçaları, base64 Ed25519.
    // Özel parça yalnızca GitHub'da (Actions gizli değeri PANO_SIGNING_KEY) durur. Liste boşsa imza aranmaz.
    'update_keys' => require __DIR__.'/update-keys.php',

    // Veritabanı şeması sürümü: her yapı değişikliğinde artar (göçler otomatik çalışır).
    'schema' => 19,
    // Pano verisinin biçim sürümü. Bundan eski sürümle kaydetmeye çalışan sekmeler reddedilir (yeni kart türleri silinmesin diye).
    'board_schema' => 2,

    'root' => PanoConfig::root(),
    'uploads' => PanoConfig::root().'/uploads',
    'backups' => PanoConfig::root().'/backups',

    // Girişte robot doğrulaması (iş kanıtı): max büyüdükçe bulmaca zorlaşır (50000: bilgisayarda yarım saniyenin altı, telefonda 1-2 saniye)
    'human_check' => [
        'enabled' => env('PANO_HUMAN_CHECK', true),
        'max' => 50000,
    ],
    'session' => [
        'idle' => 14 * 86400, // 14 gün kullanılmayan oturum kapanır
        'max' => 30 * 86400,  // her oturum en fazla 30 gün sürer
    ],

    'limits' => [
        'image' => 12 * 1024 * 1024,
        'board' => 8 * 1024 * 1024,
        'update' => 60 * 1024 * 1024,
    ],

    'images' => ['image/webp' => 'webp', 'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/gif' => 'gif'],

    'history' => [
        'versions' => 60,       // pano ve belge başına saklanan sürüm sayısı
        'releases' => 2,        // saklanan önceki panel sürümü sayısı
    ],

    'github' => [
        'api' => rtrim((string) PanoConfig::get('gh_api_base', 'https://api.github.com'), '/'),
    ],
];
