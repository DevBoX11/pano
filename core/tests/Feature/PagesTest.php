<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

final class PagesTest extends TestCase
{
    public function test_each_route_runs_its_session_layer_exactly_once(): void
    {
        $count = fn (string $uri) => count(array_filter(
            Route::getRoutes()->match(request()->create($uri))->gatherMiddleware(),
            fn ($m) => str_contains((string) $m, 'web'),
        ));
        $this->assertSame(1, $count('/asset'));
        $this->assertSame(1, $count('/api'));
        $this->assertSame(1, $count('/'));
    }

    public function test_login_page_for_visitors(): void
    {
        $page = $this->browser()->visit('/')->assertOk();
        $page->assertSee('<form', false)->assertDontSee('pano-boot', false);
        $this->assertMatchesRegularExpression("/script-src 'nonce-[A-Za-z0-9_-]{24}'/", $page->headers->get('Content-Security-Policy'));
        $this->browser()->visit('/?s='.str_repeat('a', 40))->assertOk()->assertSee('Bağlantı geçersiz');
    }

    public function test_assets_without_valid_signature_are_hidden(): void
    {
        $this->signedIn()->visit('/asset?f=js%2Fpanel.js&t=bozuk')->assertNotFound()->assertContent('');
        $this->browser()->visit('/asset?f=../config.php')->assertNotFound();
    }
}
