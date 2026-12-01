<?php

/*
 * Moganbox Pano — ön denetleyici.
 *
 * Bu dosya panelin kök klasöründe durur (index.php, api.php ve asset.php aynı yere girer); uygulamanın kendisi
 * web'den erişilemeyen core/ klasöründedir. api.php ve asset.php yalnızca giriş noktasını belirtip bu dosyayı çağırır;
 * böylece eski adresler (api.php?action=…, asset.php?f=…) sunucuda yönlendirme kuralı gerekmeden çalışmaya devam eder.
 */

use Illuminate\Foundation\Application;
use Illuminate\Http\Request;

define('LARAVEL_START', microtime(true));
define('PANO_ROOT', __DIR__);

if (PHP_VERSION_ID < 80300) {
    http_response_code(503);
    header('Content-Type: text/plain; charset=utf-8');
    exit('Moganbox Pano bu sürümde PHP 8.3 ya da üstünü istiyor (sunucuda '.PHP_VERSION.' var). hPanel > PHP Yapılandırması bölümünden PHP 8.3 seç.');
}

// Giriş noktasını Laravel'in yönlendiricisinin göreceği bir yola çevir: api.php → /api, asset.php → /asset
$entry = defined('PANO_ENTRY') ? PANO_ENTRY : '';
$base = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/index.php')), '/');
$query = (string) ($_SERVER['QUERY_STRING'] ?? '');
$_SERVER['SCRIPT_NAME'] = $_SERVER['PHP_SELF'] = $base.'/index.php';
$_SERVER['SCRIPT_FILENAME'] = __DIR__.'/index.php';
$_SERVER['REQUEST_URI'] = $base.'/'.$entry.($query !== '' ? '?'.$query : '');
unset($_SERVER['PATH_INFO'], $_SERVER['ORIG_PATH_INFO']);

require __DIR__.'/core/vendor/autoload.php';

/** @var Application $app */
$app = require_once __DIR__.'/core/bootstrap/app.php';

$app->handleRequest(Request::capture());
