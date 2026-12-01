<?php

declare(strict_types=1);

namespace App\Services\Projects;

use App\Exceptions\ApiException;
use App\Models\Project;

/** Proje alanı (spec 7.4): görseller, finans belgeleri ve rapor PDF'leri (eski sürümler dahil) toplamı kotayı aşamaz. */
final class Quota
{
    public function __construct(private readonly ProjectContext $context, private readonly Projects $projects) {}

    /** @return array{quota_bytes: int, used_bytes: int} */
    public function status(): array
    {
        $id = $this->context->id();

        return ['quota_bytes' => (int) Project::query()->whereKey($id)->value('quota_bytes'), 'used_bytes' => $this->projects->usage($id)];
    }

    /** Yüklemeden önce: yeni dosya sığmıyorsa 413. */
    public function ensure(int $incoming): void
    {
        ['quota_bytes' => $quota, 'used_bytes' => $used] = $this->status();
        if ($used + $incoming > $quota) {
            $gb = round($quota / Projects::GB, 1);
            throw ApiException::make(413, 'Projenin alanı doldu ('.$gb.' GB). Eski raporları ya da belgeleri sil, ya da sistem yöneticisinden alan iste.');
        }
    }
}
