<?php

declare(strict_types=1);

namespace Tests;

use Illuminate\Testing\TestResponse;

/**
 * Testlerde gerçek bir tarayıcı gibi davranır: sunucunun verdiği çerezleri saklar ve sonraki isteklerde geri gönderir.
 * İki Browser nesnesi iki ayrı cihaz demektir.
 */
final class Browser
{
    /** @var array<string, string> */
    private array $cookies = [];

    /** @var array<string, string> */
    public array $headers = ['X-Pano' => '1'];

    public function __construct(private readonly TestCase $test) {}

    /** GET api.php?action=… */
    public function get(string $action, array $query = []): TestResponse
    {
        return $this->send('GET', '/api?'.http_build_query(['action' => $action] + $query));
    }

    /** POST api.php?action=… (JSON gövdeyle) */
    public function post(string $action, array $json = [], array $query = []): TestResponse
    {
        return $this->send('POST', '/api?'.http_build_query(['action' => $action] + $query), content: (string) json_encode($json), headers: ['Content-Type' => 'application/json']);
    }

    /** POST api.php?action=… (form alanları ve dosyalarla) */
    public function upload(string $action, array $fields = [], array $files = []): TestResponse
    {
        return $this->send('POST', '/api?action='.$action, $fields, $files);
    }

    /** Herhangi bir sayfa: '/', '/asset?…', '/install' */
    /** Ham istek (OAuth ve MCP uçları için): yöntem, adres, form alanları ya da gövde, başlıklar. */
    public function raw(string $method, string $uri, array $parameters = [], ?string $content = null, array $headers = []): TestResponse
    {
        return $this->send($method, $uri, $parameters, [], $content, $headers);
    }

    public function visit(string $uri, array $headers = []): TestResponse
    {
        return $this->send('GET', $uri, headers: $headers);
    }

    public function cookie(string $name): ?string
    {
        return $this->cookies[$name] ?? null;
    }

    private function send(string $method, string $uri, array $parameters = [], array $files = [], ?string $content = null, array $headers = []): TestResponse
    {
        // Sunucu tarafında bir önceki istekten kalan oturum belleği bu isteğe taşınmasın
        app('session')->driver()->flush();
        $server = [];
        foreach ($this->headers + $headers as $name => $value) {
            $server[$name === 'Content-Type' ? 'CONTENT_TYPE' : 'HTTP_'.strtoupper(str_replace('-', '_', $name))] = $value;
        }
        $response = $this->test->call($method, $uri, $parameters, $this->cookies, $files, $server, $content);
        foreach ($response->headers->getCookies() as $cookie) {
            $this->cookies[$cookie->getName()] = (string) $cookie->getValue();
        }

        return $response;
    }
}
