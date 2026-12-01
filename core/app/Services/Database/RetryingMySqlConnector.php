<?php

declare(strict_types=1);

namespace App\Services\Database;

use Illuminate\Database\Connectors\MySqlConnector;
use PDOException;

/**
 * Paylaşımlı sunucu aynı anda çok bağlantı açılınca bir anlığına reddedebilir
 * (2002 Operation not permitted, 1040 Too many connections, 1203 max_user_connections).
 * Bunlar geçicidir: kısa aralarla birkaç kez daha denenir.
 */
final class RetryingMySqlConnector extends MySqlConnector
{
    private const ATTEMPTS = 4;

    private const TRANSIENT = ['Operation not permitted', 'Too many connections', 'max_user_connections', 'Resource temporarily unavailable'];

    public function connect(array $config)
    {
        for ($try = 1; ; $try++) {
            try {
                return parent::connect($config);
            } catch (PDOException $e) {
                if ($try >= self::ATTEMPTS || ! self::transient($e->getMessage())) {
                    throw $e;
                }
                usleep(250_000 * $try);
            }
        }
    }

    public static function transient(string $message): bool
    {
        foreach (self::TRANSIENT as $needle) {
            if (stripos($message, $needle) !== false) {
                return true;
            }
        }

        return false;
    }
}
