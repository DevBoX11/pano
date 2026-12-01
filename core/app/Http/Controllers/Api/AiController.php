<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\User;
use App\Services\Activity\Activity;
use App\Services\Ai\Researcher;
use App\Services\Audit\AuditLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;

/** Yapay zekâ ayarları (yönetici) ve benzer oyun araştırma adımları (editör). */
final class AiController extends Controller
{
    public function __construct(private readonly Researcher $ai, private readonly AuditLog $audit) {}

    public function settings(): JsonResponse
    {
        return $this->ok($this->ai->settings());
    }

    public function saveSettings(Request $request, User $user): JsonResponse
    {
        $in = Input::json($request);
        $key = $in->has('key') ? $in->str('key') : null;
        $webKey = $in->has('web_key') ? $in->str('web_key') : null;
        $this->ai->save($key, $in->str('model'), $in->int('limit', 150), $webKey);
        if ($key !== null && $key !== '') {
            $this->audit->record($key === '-' ? 'ai_key_removed' : 'ai_key_set', (int) $user->id, 'Gemini');
        }
        if ($webKey !== null && $webKey !== '') {
            $this->audit->record($webKey === '-' ? 'ai_key_removed' : 'ai_key_set', (int) $user->id, 'Tavily');
        }

        return $this->ok($this->ai->settings());
    }

    public function models(): JsonResponse
    {
        return $this->ok(['models' => $this->ai->models()]);
    }

    public function step(Request $request, User $user): JsonResponse
    {
        // Aynı anda tek araştırma: bir kullanıcı dakikada en fazla 12 adım
        $k = 'ai-step:'.$user->id;
        if (RateLimiter::tooManyAttempts($k, 12)) {
            return $this->fail(429, 'Çok hızlı. Bir dakika bekle.');
        }
        RateLimiter::hit($k, 60);
        $in = Input::json($request);
        $result = $this->ai->step($in->str('step'), $in->str('game'), $in->arr('known') ?? [], $in->arr('studio') ?? []);
        app(Activity::class)->record('ai', 'researched', 'game', null, $in->str('game'), $user);

        return $this->ok($result);
    }
}
