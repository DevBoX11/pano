<?php

return [
    // Şifreler Argon2id ile saklanır; sunucuda Argon2 yoksa bcrypt kullanılır.
    'driver' => defined('PASSWORD_ARGON2ID') ? 'argon2id' : 'bcrypt',
    'bcrypt' => ['rounds' => (int) env('BCRYPT_ROUNDS', 12), 'verify' => false],
    // PHP'nin varsayılan Argon2id ayarları; 3.x'in ürettiği özetlerle aynıdır (girişte yeniden özetleme gerekmez).
    'argon' => ['memory' => (int) env('ARGON_MEMORY', 65536), 'threads' => 1, 'time' => (int) env('ARGON_TIME', 4), 'verify' => false],
    // Eski bcrypt özetleri girişte kendiliğinden Argon2id'ye geçer (AuthController).
    'rehash_on_login' => false,
];
