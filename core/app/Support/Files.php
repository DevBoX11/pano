<?php

declare(strict_types=1);

namespace App\Support;

use FilesystemIterator;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;

/** Dosya sistemi yardımcıları. */
final class Files
{
    /** Dosyayı önce geçici adla yazar, sonra yerine taşır; yarım yazılmış dosya hiçbir zaman görünmez. */
    public static function writeAtomic(string $path, string $data, int $mode = 0644): bool
    {
        $dir = \dirname($path);
        if (! is_dir($dir) && ! @mkdir($dir, 0755, true) && ! is_dir($dir)) {
            return false;
        }
        $tmp = $path.'.upd-'.bin2hex(random_bytes(4));
        if (@file_put_contents($tmp, $data) === false) {
            return false;
        }
        @chmod($tmp, $mode);
        if (! @rename($tmp, $path)) {
            @unlink($tmp);

            return false;
        }

        return true;
    }

    /** Klasörü içindekilerle birlikte siler. */
    public static function removeTree(string $dir): void
    {
        if (is_link($dir) || is_file($dir)) {
            @unlink($dir);

            return;
        }
        if (! is_dir($dir)) {
            return;
        }
        $items = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
        foreach ($items as $item) {
            $item->isDir() && ! $item->isLink() ? @rmdir($item->getPathname()) : @unlink($item->getPathname());
        }
        @rmdir($dir);
    }

    /**
     * Klasördeki dosyaları, klasöre göreli yollarıyla listeler.
     *
     * @return \Generator<string, \SplFileInfo> yol => dosya
     */
    public static function walk(string $dir): \Generator
    {
        if (! is_dir($dir)) {
            return;
        }
        $items = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS));
        foreach ($items as $item) {
            if ($item->isFile()) {
                yield str_replace('\\', '/', substr($item->getPathname(), \strlen($dir) + 1)) => $item;
            }
        }
    }

    /** @return array{0: int, 1: int} [dosya sayısı, toplam bayt] */
    public static function measure(string $dir): array
    {
        $count = $bytes = 0;
        foreach (self::walk($dir) as $file) {
            $count++;
            $bytes += $file->getSize();
        }

        return [$count, $bytes];
    }
}
