<?php

use Monolog\Handler\NullHandler;
use Monolog\Handler\StreamHandler;

return [
    'default' => env('LOG_CHANNEL', 'daily'),
    'deprecations' => ['channel' => 'null', 'trace' => false],
    'channels' => [
        // Hata ayrıntıları ziyaretçiye gösterilmez; yalnızca bu dosyaya yazılır (7 gün saklanır).
        'daily' => ['driver' => 'daily', 'path' => storage_path('logs/pano.log'), 'level' => 'warning', 'days' => 7, 'replace_placeholders' => true],
        'stderr' => ['driver' => 'monolog', 'handler' => StreamHandler::class, 'handler_with' => ['stream' => 'php://stderr'], 'level' => 'debug'],
        'null' => ['driver' => 'monolog', 'handler' => NullHandler::class],
    ],
];
