<?php

/*
 * Panelin dört giriş noktası. Tarayıcı bunlara index.php, api.php, asset.php ve install.php olarak ulaşır;
 * kökteki küçük dosyalar isteği buradaki yollara çevirir (bkz. public/index.php).
 */

use App\Http\Controllers\ApiDispatcher;
use App\Http\Controllers\AssetController;
use App\Http\Controllers\InstallController;
use App\Http\Controllers\McpController;
use App\Http\Controllers\OAuthController;
use App\Http\Controllers\ShellController;
use Illuminate\Support\Facades\Route;

// Panel sayfası (giriş yapılmamışsa giriş ekranı)
Route::get('/', ShellController::class)->middleware(['headers:page', 'gzip', 'web']);

// API: api.php?action=…  (işlemler routes/actions.php dosyasında)
Route::match(['GET', 'POST'], '/api', ApiDispatcher::class)->middleware(['headers:api', 'installed', 'origin', 'web']);

// Panel kodu: asset.php?f=…  (oturum yalnızca okunur)
Route::get('/asset', AssetController::class)->middleware(['gzip', 'web.read']);

// Kurulum sihirbazı
Route::match(['GET', 'POST'], '/install', InstallController::class)->middleware(['headers:install', 'web']);

// Yapay zekâ bağlantısı: OAuth yetkilendirme sunucusu (izin ekranı oturum kullanır; belirteç uçları sunucudan sunucuya)
Route::match(['GET', 'POST'], '/oauth', OAuthController::class)->middleware(['headers:page', 'installed', 'web']);

// Yapay zekâ bağlantısı: MCP sunucusu (oturum yok; kimlik OAuth erişim belirteci)
Route::match(['GET', 'POST'], '/mcp', McpController::class)->middleware(['headers:api', 'installed']);
