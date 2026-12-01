<?php

/*
 * Testler gerçek panel klasörüne dokunmaz: her çalıştırmada geçici bir panel kökü kurulur
 * (config.php, uploads/, backups/, storage/) ve veritabanı olarak bellekteki SQLite kullanılır.
 */

$root = sys_get_temp_dir().'/pano-test-'.bin2hex(random_bytes(4));
mkdir($root.'/uploads', 0755, true);
putenv('PANO_ROOT='.$root);

file_put_contents($root.'/config.php', "<?php\nreturn ".var_export([
    'db_host' => 'localhost', 'db_port' => 3306, 'db_name' => 'test', 'db_user' => 'test', 'db_pass' => 'test',
    'app_key' => base64_encode(str_repeat('k', 32)),
], true).";\n");

register_shutdown_function(function () use ($root) {
    $items = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
    foreach ($items as $item) {
        $item->isDir() ? @rmdir($item->getPathname()) : @unlink($item->getPathname());
    }
    @rmdir($root);
});

require __DIR__.'/../vendor/autoload.php';
