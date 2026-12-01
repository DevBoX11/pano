<?php

declare(strict_types=1);

namespace App\Support;

use App\Exceptions\ApiException;
use App\Models\Meta;
use Throwable;

/**
 * Panelin adı: kurulumda kuran kişi belirler, sonra Sistem sayfasından değişir (sistem ayarı `app_name`).
 * Giriş sayfası, kenar çubuğu, sekme başlığı, e-postalar, PDF'ler, iki adımlı doğrulama uygulaması ve geçiş anahtarı bu adı gösterir.
 */
final class AppName
{
    public const DEFAULT = 'Stüdyo Paneli';

    public const MAX = 40;

    private static ?string $cache = null;

    public static function get(): string
    {
        if (self::$cache !== null) {
            return self::$cache;
        }
        try {
            $name = trim((string) Meta::read('app_name'));
        } catch (Throwable) {
            return self::DEFAULT; // veritabanına ulaşılamıyor: ad önbelleğe alınmaz
        }

        return self::$cache = $name !== '' ? $name : self::DEFAULT;
    }

    /** Adı denetler ve kaydeder; geçersizse 400. */
    public static function set(string $name): string
    {
        $name = self::clean($name);
        if ($name === '') {
            throw ApiException::make(400, 'Panel adı 1-'.self::MAX.' karakter olmalı.');
        }
        Meta::write('app_name', $name);
        self::$cache = $name;

        return $name;
    }

    /** Görünmez karakterler atılır, boşluklar sadeleşir; sınırı aşarsa boş döner. */
    public static function clean(string $name): string
    {
        $name = Text::clean((string) preg_replace('/\s+/u', ' ', Text::printable($name)), 200);

        return mb_strlen($name) > self::MAX ? '' : $name;
    }

    /** Testler ve ayar değişince: bir sonraki okuma veritabanından. */
    public static function forget(): void
    {
        self::$cache = null;
    }
}
