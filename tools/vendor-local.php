<?php
/**
 * Geliştirme aracı: tools/vendor-from-github.php ile indirilen paketlerden core/vendor klasörünü kurar.
 *
 *   php tools/vendor-local.php <çözüm-klasörü> [core-klasörü]
 *
 * core/composer.json'a dokunmaz; yanına yerel depoları gösteren composer.local.json yazar ve onu kullanır.
 * (Yayın derlemesi GitHub Actions'ta normal "composer install" ile yapılır.)
 */
declare(strict_types=1);

$src = rtrim($argv[1] ?? '', '/');
$core = rtrim($argv[2] ?? __DIR__.'/../core', '/');
$resolved = json_decode((string) @file_get_contents("$src/resolved.json"), true);
if (! is_array($resolved)) { fwrite(STDERR, "resolved.json bulunamadı: önce vendor-from-github.php çalıştır.\n"); exit(2); }

$json = json_decode((string) file_get_contents("$core/composer.json"), true);
$repos = [['packagist.org' => false]];
foreach ($resolved as $name => $info) {
    $repos[] = ['type' => 'path', 'url' => "$src/pkgs/$name", 'options' => ['symlink' => false, 'versions' => [$name => $info['version']]]];
}
$json['repositories'] = $repos;
$json['config']['preferred-install'] = 'source';
unset($json['config']['platform']);
file_put_contents("$core/composer.local.json", json_encode($json, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)."\n");

$cmd = 'cd '.escapeshellarg($core).' && COMPOSER=composer.local.json COMPOSER_ALLOW_SUPERUSER=1 composer update --no-interaction --no-progress '.implode(' ', array_map('escapeshellarg', array_slice($argv, 3))).' 2>&1';
passthru($cmd, $code);
exit($code);
