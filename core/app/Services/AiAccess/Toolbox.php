<?php

declare(strict_types=1);

namespace App\Services\AiAccess;

use App\Enums\Access;
use App\Enums\Module;
use App\Exceptions\ApiException;
use App\Http\Actions\Action;
use App\Http\Actions\ActionTable;
use App\Models\AiGrant;
use App\Models\Project;
use App\Models\User;
use App\Services\Projects\ProjectContext;
use Illuminate\Contracts\Container\Container;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Throwable;

/**
 * Paneldeki proje işlemleri, yapay zekâ asistanına araç olarak (MCP).
 * Araç listesi routes/actions.php'deki ->tool() satırlarından üretilir: yeni menü eklenince kendiliğinden gelir.
 * Her çağrı panelin kendi denetleyicisinden, aynı yetki, dondurma, silme koruması ve kota denetimleriyle geçer.
 */
final class Toolbox
{
    public const MAX_TEXT = 200_000;

    public function __construct(private readonly Container $container) {}

    /** @return list<array<string, mixed>> */
    public function tools(AiGrant $grant, User $user): array
    {
        $out = [];
        foreach (ActionTable::all() as $name => $action) {
            if ($action->tool === null || ! $this->visible($grant, $user, $action)) {
                continue;
            }
            $props = [];
            foreach ($action->tool['props'] as $key => [$type, $desc]) {
                $props[$key] = ['type' => $type, 'description' => $desc];
            }
            $out[] = [
                'name' => $name,
                'description' => $action->tool['description'],
                'inputSchema' => ['type' => 'object', 'properties' => (object) $props, 'additionalProperties' => true],
                'annotations' => [
                    'readOnlyHint' => ! $action->postOnly,
                    'destructiveHint' => $action->level === Access::Delete,
                    'openWorldHint' => false,
                ],
            ];
        }

        return $out;
    }

    /**
     * Aracı çalıştırır. Bilinmeyen ya da asistana kapalı araçta null (JSON-RPC hatası); yetki ve iş hataları sonuçta isError.
     *
     * @return array{content: list<array{type: string, text: string}>, isError: bool}|null
     */
    public function call(AiGrant $grant, User $user, string $name, array $args): ?array
    {
        $action = ActionTable::find($name);
        if ($action === null || $action->tool === null) {
            return null;
        }
        $module = $this->module($action, $args);
        if (! Grants::allows($grant, $user, $module, $action->level ?? Access::Owner)) {
            return self::error(match ($action->level) {
                Access::Owner => 'Bu işlemi yalnızca proje sahibi yapabilir (ya da izin sahip işlerine kapalı).',
                Access::Delete => 'Bu modülde silme yetkin yok.',
                default => 'Bu işlem için yetkin yok.',
            });
        }
        $project = (int) $grant->project_id;
        if ($action->level !== null && $action->level->atLeast(Access::Edit) && Project::query()->whereKey($project)->whereNotNull('disabled_at')->exists()) {
            return self::error('Bu proje donduruldu; yalnızca okunabilir.');
        }

        $context = $this->container->make(ProjectContext::class);
        $caller = $this->container->make(AiCaller::class);
        $previous = $this->container->make('request');
        $request = $action->postOnly
            ? Request::create('/api?action='.$name, 'POST', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'], (string) json_encode((object) $args))
            : Request::create('/api?action='.$name, 'GET', $args);
        if ($previous->hasSession()) {
            $request->setLaravelSession($previous->session());
        }
        try {
            $context->clear();
            $context->set($project);
            $caller->set($grant->client_name);
            $this->container->instance('request', $request);
            $response = $this->container->call([$this->container->make($action->controller), $action->method], ['user' => $user]);
            $data = $response instanceof JsonResponse ? $response->getData(true) : ['ok' => true];
            unset($data['ok']);
            $text = (string) json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if (\strlen($text) > self::MAX_TEXT) {
                $text = mb_strcut($text, 0, self::MAX_TEXT).' …(kısaltıldı)';
            }

            return ['content' => [['type' => 'text', 'text' => $text]], 'isError' => false];
        } catch (ApiException $e) {
            return self::error((string) ($e->body['error'] ?? 'İşlem yapılamadı.'));
        } catch (Throwable $e) {
            report($e);

            return self::error('Beklenmeyen bir hata oldu; işlem yapılmadı.');
        } finally {
            $caller->set(null);
            $this->container->instance('request', $previous);
        }
    }

    private function visible(AiGrant $grant, User $user, Action $action): bool
    {
        if ($action->module === 'doc') {
            return Grants::allows($grant, $user, Module::Gdd, $action->level ?? Access::Owner)
                || Grants::allows($grant, $user, Module::Tasks, $action->level ?? Access::Owner);
        }

        return Grants::allows($grant, $user, $action->module instanceof Module ? $action->module : null, $action->level ?? Access::Owner);
    }

    /** Belge araçlarında modül belge numarasından: 2 görevler, diğerleri tasarım belgesi. */
    private function module(Action $action, array $args): ?Module
    {
        if ($action->module === 'doc') {
            return (int) ($args['doc'] ?? 1) === 2 ? Module::Tasks : Module::Gdd;
        }

        return $action->module instanceof Module ? $action->module : null;
    }

    /** @return array{content: list<array{type: string, text: string}>, isError: bool} */
    private static function error(string $message): array
    {
        return ['content' => [['type' => 'text', 'text' => $message]], 'isError' => true];
    }
}
