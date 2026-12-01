<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\Access;
use App\Enums\Module;
use App\Exceptions\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Input;
use App\Models\Image;
use App\Models\User;
use App\Services\Audit\AuditLog;
use App\Services\Images\ImageStore;
use App\Services\Projects\ProjectAccess;
use App\Services\Projects\ProjectContext;
use App\Services\Shares\Shares;
use App\Support\Throttle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Panodaki görseller. */
final class ImageController extends Controller
{
    public function __construct(private readonly ImageStore $images, private readonly ProjectContext $context) {}

    /** Görseli gönderir: giriş yapmış kullanıcıya ya da geçerli bir paylaşım bağlantısıyla gelene. */
    public function show(Request $request, Shares $shares): BinaryFileResponse
    {
        $in = Input::query($request);
        $name = $in->str('f');
        $user = Auth::user();
        if ($user instanceof User) {
            // Giriş yapan kişi yalnızca etkin projesinin görsellerini görür
            $project = ProjectContext::forUser($user, is_numeric($p = $request->session()->get('project_id')) ? (int) $p : null)
                ?? throw new ApiException(404, ['ok' => false]);
            $this->context->set($project);
            // Görseller panoda, tasarım belgesinde ve görevlerde kullanılır: en az birini görmesi gerekir
            $sees = array_filter([Module::Board, Module::Gdd, Module::Tasks], fn (Module $m) => ProjectAccess::can($user, $m, Access::View));
            if ($sees === []) {
                throw new ApiException(404, ['ok' => false]);
            }
        } else {
            // Paylaşım bağlantısıyla gelen ziyaretçi yalnızca paylaşılan panolardaki görselleri görebilir (find, paylaşımın projesini etkin yapar)
            $share = $shares->find($in->str('s'));
            if ($share === null || ! $shares->showsImage($share, $name)) {
                throw new ApiException($share === null ? 401 : 404, ['ok' => false]);
            }
        }
        if (! Image::query()->where('file_name', $name)->exists()) {
            throw new ApiException(404, ['ok' => false]);
        }
        $path = $this->images->path($name) ?? throw new ApiException(404, ['ok' => false]);

        // Dosya adı rastgeledir ve içerik hiç değişmez: tarayıcı kalıcı olarak saklayabilir
        $response = response()->file($path, ['Content-Type' => $this->images->mime($name)]);
        $response->setPrivate();
        $response->setMaxAge(31536000);
        $response->setImmutable();

        return $response;
    }

    public function store(Request $request, User $user, AuditLog $audit): JsonResponse
    {
        Throttle::hit('upload:'.$user->id, 60, 600, 'Çok fazla görsel yüklendi. Birkaç dakika sonra tekrar dene.');
        $name = $this->images->store($request->file('file'), (int) $user->id);
        $audit->record('upload', (int) $user->id, $name);

        return $this->ok(['url' => 'api.php?action=image&f='.$name]);
    }
}
