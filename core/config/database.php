<?php

use App\Support\PanoConfig;

return [
    'default' => env('DB_CONNECTION', 'mysql'),

    'connections' => [
        'mysql' => [
            'driver' => 'mysql',
            'host' => PanoConfig::get('db_host') ?: 'localhost',
            'port' => (int) PanoConfig::get('db_port', 3306),
            'database' => (string) PanoConfig::get('db_name', ''),
            'username' => (string) PanoConfig::get('db_user', ''),
            'password' => (string) PanoConfig::get('db_pass', ''),
            'charset' => 'utf8mb4',
            'collation' => 'utf8mb4_unicode_ci',
            'prefix' => '',
            'strict' => false,
            'engine' => 'InnoDB',
            'timezone' => '+00:00', // bütün tarihler UTC saklanır
            'options' => [PDO::ATTR_EMULATE_PREPARES => false, PDO::ATTR_TIMEOUT => 5],
        ],

        'sqlite' => [
            'driver' => 'sqlite',
            'database' => env('DB_DATABASE', ':memory:'),
            'prefix' => '',
            'foreign_key_constraints' => false,
        ],
    ],

    'migrations' => ['table' => 'pano_migrations', 'update_date_on_publish' => false],
];
