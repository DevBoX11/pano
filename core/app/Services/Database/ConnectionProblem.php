<?php

declare(strict_types=1);

namespace App\Services\Database;

use App\Support\Text;
use Throwable;

/** Veritabanı bağlantı hatalarını tanır ve kullanıcıya anlaşılır Türkçe bir cümleye çevirir. */
final class ConnectionProblem
{
    private const SIGNS = [
        'Access denied', 'Unknown database', 'getaddrinfo', 'No such host', "Can't connect", 'Connection refused', 'Connection timed out',
        'Operation not permitted', 'Too many connections', 'max_user_connections', 'Resource temporarily unavailable', 'could not find driver',
        'server has gone away', 'No such file or directory',
    ];

    /** Bu hata veritabanına bağlanamamaktan mı kaynaklanıyor? */
    public static function matches(Throwable $e): bool
    {
        if (! $e instanceof \PDOException && ! $e->getPrevious() instanceof \PDOException) {
            return false;
        }
        foreach (self::SIGNS as $sign) {
            if (stripos($e->getMessage(), $sign) !== false) {
                return true;
            }
        }

        return false;
    }

    public static function hint(Throwable $e): string
    {
        $m = $e->getMessage();
        $has = fn (string ...$needles) => array_filter($needles, fn ($n) => stripos($m, $n) !== false) !== [];

        return match (true) {
            $has('Access denied') => "Kullanıcı adı ya da şifre yanlış. Hostinger'daki veritabanı kullanıcı adını (u…_ ile başlayan tam hali) ve şifresini kontrol et.",
            $has('Unknown database') => 'Bu adla bir veritabanı yok. Veritabanı adını u…_ ile başlayan tam haliyle yaz.',
            $has('getaddrinfo', 'No such host', "Can't connect", 'Connection refused', 'No such file or directory') => 'Veritabanı sunucusuna ulaşılamadı. Sunucu adresini "localhost" olarak bırak.',
            $has('Operation not permitted', 'Too many connections', 'max_user_connections') => 'Sunucu şu an aynı anda çok fazla bağlantıyı reddetti (hosting sınırı). Bu geçicidir; birkaç saniye sonra tekrar dene. Verilerin güvende.',
            $has('could not find driver') => 'Sunucuda PHP MySQL sürücüsü (pdo_mysql) kapalı. hPanel > PHP Yapılandırması bölümünden pdo_mysql eklentisini aç.',
            default => 'Veritabanına bağlanılamadı: '.Text::limit($m, 160),
        };
    }
}
