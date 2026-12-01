<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Activity\Activity;
use Illuminate\Http\JsonResponse;

/** Zildeki proje bildirimleri. */
final class NotificationController extends Controller
{
    public function __construct(private readonly Activity $activity) {}

    public function index(User $user): JsonResponse
    {
        return $this->ok($this->activity->feed($user));
    }

    public function seen(User $user): JsonResponse
    {
        $this->activity->seen($user);

        return $this->ok();
    }
}
