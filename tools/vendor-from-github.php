<?php
/**
 * Geliştirme aracı: Composer paketlerini packagist yerine doğrudan GitHub'daki kaynak depolarından çözer.
 * (Packagist'e erişimi olmayan, ama GitHub'a git ile erişebilen ortamlar için.)
 *
 *   [TARGET_PHP=8.3.0] php tools/vendor-from-github.php <çıktı-klasörü> paket:kısıt [paket:kısıt ...]
 *
 * Her paket için etiketleri listeler, bütün kısıtları sağlayan en yeni kararlı sürümü seçer, o etiketi sığ kopyalar
 * ve bağımlılıklarını aynı şekilde izler. Sonuç: <çıktı>/pkgs/<paket> klasörleri ve <çıktı>/resolved.json.
 */
declare(strict_types=1);
// Sürüm kısıtlarını karşılaştırmak için Composer'ın kendi içindeki composer/semver kullanılır (phar:// uzantı ister)
$phar = getenv('COMPOSER_PHAR') ?: trim((string)shell_exec('command -v composer'));
if (!str_ends_with($phar, '.phar')) { $copy = sys_get_temp_dir() . '/composer-' . md5($phar . filemtime($phar)) . '.phar'; if (!is_file($copy)) copy($phar, $copy); $phar = $copy; }
require 'phar://' . $phar . '/vendor/autoload.php';

use Composer\Semver\Semver;
use Composer\Semver\VersionParser;

$out = rtrim($argv[1] ?? '', '/');
if ($out === '' || $argc < 3) { fwrite(STDERR, "kullanım: php vendor-from-github.php <çıktı> paket:kısıt ...\n"); exit(2); }
@mkdir("$out/pkgs", 0777, true); @mkdir("$out/tags", 0777, true);

// Depo adı paket adından farklı olanlar
const REPO = [
    'nesbot/carbon' => 'CarbonPHP/carbon', 'carbonphp/carbon-doctrine-types' => 'CarbonPHP/carbon-doctrine-types',
    'egulias/email-validator' => 'egulias/EmailValidator', 'tijsverkoyen/css-to-inline-styles' => 'tijsverkoyen/CssToInlineStyles',
    'phpoption/phpoption' => 'schmittjoh/php-option', 'graham-campbell/result-type' => 'GrahamCampbell/Result-Type',
    'dflydev/dot-access-data' => 'dflydev/dflydev-dot-access-data', 'monolog/monolog' => 'Seldaek/monolog',
    'guzzlehttp/guzzle' => 'guzzle/guzzle', 'guzzlehttp/psr7' => 'guzzle/psr7', 'guzzlehttp/promises' => 'guzzle/promises', 'guzzlehttp/uri-template' => 'guzzle/uri-template',
    'psr/container' => 'php-fig/container', 'psr/log' => 'php-fig/log', 'psr/simple-cache' => 'php-fig/simple-cache', 'psr/clock' => 'php-fig/clock',
    'psr/event-dispatcher' => 'php-fig/event-dispatcher', 'psr/http-client' => 'php-fig/http-client', 'psr/http-factory' => 'php-fig/http-factory',
    'psr/http-message' => 'php-fig/http-message', 'psr/cache' => 'php-fig/cache',
    'league/commonmark' => 'thephpleague/commonmark', 'league/config' => 'thephpleague/config', 'league/flysystem' => 'thephpleague/flysystem',
    'league/flysystem-local' => 'thephpleague/flysystem-local', 'league/mime-type-detection' => 'thephpleague/mime-type-detection',
    'league/uri' => 'thephpleague/uri', 'league/uri-interfaces' => 'thephpleague/uri-interfaces', 'league/uri-components' => 'thephpleague/uri-components',
    'phpunit/phpunit' => 'sebastianbergmann/phpunit', 'phpunit/php-code-coverage' => 'sebastianbergmann/php-code-coverage',
    'phpunit/php-file-iterator' => 'sebastianbergmann/php-file-iterator', 'phpunit/php-invoker' => 'sebastianbergmann/php-invoker',
    'phpunit/php-text-template' => 'sebastianbergmann/php-text-template', 'phpunit/php-timer' => 'sebastianbergmann/php-timer',
    'sebastian/cli-parser' => 'sebastianbergmann/cli-parser', 'sebastian/comparator' => 'sebastianbergmann/comparator', 'sebastian/complexity' => 'sebastianbergmann/complexity',
    'sebastian/diff' => 'sebastianbergmann/diff', 'sebastian/environment' => 'sebastianbergmann/environment', 'sebastian/exporter' => 'sebastianbergmann/exporter',
    'sebastian/global-state' => 'sebastianbergmann/global-state', 'sebastian/lines-of-code' => 'sebastianbergmann/lines-of-code',
    'sebastian/object-enumerator' => 'sebastianbergmann/object-enumerator', 'sebastian/object-reflector' => 'sebastianbergmann/object-reflector',
    'sebastian/recursion-context' => 'sebastianbergmann/recursion-context', 'sebastian/type' => 'sebastianbergmann/type', 'sebastian/version' => 'sebastianbergmann/version',
    'sebastian/git-state' => 'sebastianbergmann/git-state', 'staabm/side-effects-detector' => 'staabm/side-effects-detector',
    'myclabs/deep-copy' => 'myclabs/DeepCopy', 'nikic/php-parser' => 'nikic/PHP-Parser', 'theseer/tokenizer' => 'theseer/tokenizer',
    'phar-io/manifest' => 'phar-io/manifest', 'phar-io/version' => 'phar-io/version', 'mockery/mockery' => 'mockery/mockery', 'hamcrest/hamcrest-php' => 'hamcrest/hamcrest-php',
    'doctrine/inflector' => 'doctrine/inflector', 'doctrine/lexer' => 'doctrine/lexer', 'doctrine/deprecations' => 'doctrine/deprecations',
    'pragmarx/google2fa' => 'antonioribeiro/google2fa', 'paragonie/constant_time_encoding' => 'paragonie/constant_time_encoding',
];
$vp = new VersionParser();
$sh = static function (string $cmd, ?int &$code = null): string { exec($cmd . ' 2>&1', $o, $code); return implode("\n", $o); };
$url = static fn (string $p): string => 'https://github.com/' . (REPO[$p] ?? $p) . '.git';

/** Kararlı etiketler: [normalleştirilmiş sürüm => etiket adı] */
$tags = static function (string $p) use ($out, $sh, $url, $vp): array {
    $cache = "$out/tags/" . str_replace('/', '__', $p) . '.json';
    if (is_file($cache)) return json_decode((string)file_get_contents($cache), true);
    $raw = $sh('timeout 90 git ls-remote --tags --refs ' . escapeshellarg($url($p)), $code);
    if ($code !== 0) { fwrite(STDERR, "!! $p etiketleri alınamadı ({$url($p)}): " . substr($raw, 0, 200) . "\n"); exit(1); }
    $res = [];
    foreach (explode("\n", $raw) as $line) {
        if (!preg_match('~refs/tags/(\S+)$~', $line, $m)) continue;
        try { $n = $vp->normalize($m[1]); } catch (Throwable $e) { continue; }
        if (VersionParser::parseStability($n) !== 'stable') continue;
        $res[$n] = $m[1];
    }
    file_put_contents($cache, json_encode($res));
    return $res;
};
$fetch = static function (string $p, string $tag) use ($out, $sh, $url): array {
    $dir = "$out/pkgs/$p";
    $mark = "$dir/.tag";
    if (!is_file($mark) || trim((string)file_get_contents($mark)) !== $tag) {
        $sh('rm -rf ' . escapeshellarg($dir)); @mkdir(dirname($dir), 0777, true);
        $o = $sh('timeout 300 git clone -q --depth 1 -c advice.detachedHead=false --branch ' . escapeshellarg($tag) . ' ' . escapeshellarg($url($p)) . ' ' . escapeshellarg($dir), $code);
        if ($code !== 0) { fwrite(STDERR, "!! $p@$tag kopyalanamadı: $o\n"); exit(1); }
        $sh('rm -rf ' . escapeshellarg("$dir/.git"));
        file_put_contents($mark, $tag);
    }
    $j = json_decode((string)file_get_contents("$dir/composer.json"), true);
    if (strtolower($j['name'] ?? '') !== $p) { fwrite(STDERR, "!! $p: depo başka bir paket içeriyor (" . ($j['name'] ?? '?') . ")\n"); exit(1); }
    return $j;
};
$virtual = static fn (string $n): bool => $n === 'php' || str_starts_with($n, 'ext-') || str_starts_with($n, 'lib-') || str_starts_with($n, 'composer') || str_ends_with($n, '-implementation') || !str_contains($n, '/');

$root = [];
foreach (array_slice($argv, 2) as $a) { [$p, $c] = explode(':', $a, 2); $root[strtolower($p)] = $c; }

$chosen = []; $meta = []; $rejected = [];
// Paketlerin desteklemesi gereken en düşük PHP sürümü (yayın sunucusundaki sürüm)
$targetPhp = getenv('TARGET_PHP') ?: '8.3.0';
for ($round = 1; $round <= 20; $round++) {
    // Seçili sürümlerin bildirdiği bütün kısıtları topla
    $cons = []; $replaced = [];
    foreach ($root as $p => $c) $cons[$p]['(kök)'] = $c;
    foreach ($meta as $p => $j) {
        foreach (array_merge($j['replace'] ?? [], $j['provide'] ?? []) as $n => $_) $replaced[strtolower($n)] = true;
        foreach ($j['require'] ?? [] as $n => $c) { $n = strtolower($n); if (!$virtual($n)) $cons[$n][$p] = $c; }
    }
    $changed = false;
    foreach ($cons as $p => $by) {
        if (isset($replaced[$p])) continue;
        $all = $tags($p); uksort($all, 'version_compare'); // normalleştirilmiş sürümler "a.b.c.d" biçiminde
        while (true) {
            $best = null;
            foreach (array_reverse($all, true) as $norm => $tag) {
                if (isset($rejected[$p][implode('.', array_slice(explode('.', $norm), 0, 2))])) continue;
                foreach ($by as $c) if (!Semver::satisfies($norm, $c)) continue 2;
                $best = [$norm, $tag]; break;
            }
            if (!$best) { fwrite(STDERR, "!! $p için kısıtları sağlayan sürüm yok: " . json_encode($by) . "\n"); exit(1); }
            if (($chosen[$p][1] ?? null) === $best[1]) break;
            $j = $fetch($p, $best[1]);
            // Hedef PHP sürümünü desteklemeyen sürüm çizgisini (ana.alt) tümüyle ele ve bir öncekini dene
            $php = $j['require']['php'] ?? '*';
            if (!Semver::satisfies($targetPhp, $php)) { $rejected[$p][implode('.', array_slice(explode('.', $best[0]), 0, 2))] = true; fwrite(STDERR, sprintf("%-44s %s  (php %s istiyor, atlandı)\n", $p, $best[1], $php)); continue; }
            $chosen[$p] = $best; $meta[$p] = $j; $changed = true; fwrite(STDERR, sprintf("%-44s %s\n", $p, $best[1]));
            break;
        }
    }
    // Artık kimsenin istemediği paketleri bırak
    foreach (array_keys($chosen) as $p) if (!isset($cons[$p]) || isset($replaced[$p])) { unset($chosen[$p], $meta[$p]); $changed = true; }
    if (!$changed) break;
}
ksort($chosen);
$res = [];
foreach ($chosen as $p => [$norm, $tag]) $res[$p] = ['tag' => $tag, 'version' => ltrim($tag, 'vV')];
file_put_contents("$out/resolved.json", json_encode($res, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n");
fwrite(STDERR, count($res) . " paket çözüldü ($round tur)\n");
