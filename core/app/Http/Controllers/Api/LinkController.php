<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\User;
use App\Services\Links\LinkPreview;
use App\Support\Throttle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Bağlantı kartları için önizleme (başlık, kapak görseli, site adı). */
final class LinkController extends Controller
{
    public function preview(Request $request, LinkPreview $preview, User $user): JsonResponse
    {
        Throttle::hit('unfurl:'.$user->id, 30, 60, 'Çok fazla bağlantı önizlemesi istendi. Bir dakika sonra tekrar dene.');
        $url = trim(Input::json($request)->str('url'));
        if (! $preview->reachable($url)) {
            $this->fail(400, 'Bu adrese ulaşılamıyor.');
        }

        return $this->ok($preview->for($url));
    }
}
