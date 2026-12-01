<?php

declare(strict_types=1);

use Rector\Config\RectorConfig;
use RectorLaravel\Set\LaravelSetProvider;

/*
 * Rector: kodu yeni PHP ve Laravel sürümlerine kendiliğinden uyarlar.
 * Yeni bir Laravel sürümüne geçerken:  vendor/bin/rector --dry-run  (önce ne değişeceğini gösterir), sonra  vendor/bin/rector
 * GitHub'da her gönderimde yalnızca rapor olarak çalışır; yayını durdurmaz.
 */
return RectorConfig::configure()
    ->withPaths([__DIR__.'/app', __DIR__.'/routes', __DIR__.'/config', __DIR__.'/database', __DIR__.'/tests'])
    ->withPhpSets(php83: true)
    ->withSetProviders(LaravelSetProvider::class)
    ->withComposerBased(laravel: true);
