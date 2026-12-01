<?php

use App\Models\User;

return [
    'defaults' => ['guard' => 'pano', 'passwords' => null],

    // "pano" koruyucusu: sunucu taraflı, tek tek kapatılabilen oturumlar (bkz. App\Services\Auth\SessionRegistry).
    'guards' => [
        'pano' => ['driver' => 'pano', 'provider' => 'users'],
    ],

    'providers' => [
        'users' => ['driver' => 'eloquent', 'model' => User::class],
    ],

    'passwords' => [],
    'password_timeout' => 10800,
];
