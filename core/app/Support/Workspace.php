<?php

declare(strict_types=1);

namespace App\Support;

/** Çalışma klasörlerini hazırlar ve web'den erişime kapatır. */
final class Workspace
{
    /**
     * Klasörü ve altındaki her şeyi web'den erişime kapatır. İkinci bölüm, kökteki "index.php açık" kuralını da ezer
     * (alt klasörlerde index.php adlı dosyalar olabilir).
     */
    public const DENY = "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Order allow,deny\n  Deny from all\n</IfModule>\n"
        ."<FilesMatch \".\">\n  <IfModule mod_authz_core.c>\n    Require all denied\n  </IfModule>\n  <IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n  </IfModule>\n</FilesMatch>\n";

    public static function prepare(string $storage): void
    {
        if (is_file($storage.'/.ready')) {
            return;
        }
        foreach (['', '/app', '/app/sealed', '/framework', '/framework/sessions', '/framework/views', '/framework/cache', '/framework/cache/data', '/logs'] as $dir) {
            if (! is_dir($storage.$dir)) {
                @mkdir($storage.$dir, 0700, true);
            }
        }
        self::deny($storage);
        @touch($storage.'/.ready');
    }

    /** Klasörü .htaccess ile dışarıya kapatır; klasör yoksa oluşturur. Yazılabiliyorsa true. */
    public static function deny(string $dir, int $mode = 0700): bool
    {
        if (! is_dir($dir) && ! @mkdir($dir, $mode, true) && ! is_dir($dir)) {
            return false;
        }
        if (! is_file($dir.'/.htaccess')) {
            @file_put_contents($dir.'/.htaccess', self::DENY);
        }

        return is_writable($dir);
    }
}
