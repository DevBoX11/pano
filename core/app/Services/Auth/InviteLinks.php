<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Models\User;
use App\Services\Audit\AuditLog;
use App\Services\Mail\Notices;
use App\Support\Dates;

/** Şifre belirleme bağlantısı: 3 gün geçerli, yalnızca özeti saklanır, e-postayla gider. */
final class InviteLinks
{
    public function __construct(private readonly AuditLog $audit, private readonly Notices $notices) {}

    public function send(User $target, User $by, bool $isNew): void
    {
        $token = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $target->forceFill(['reset_hash' => hash('sha256', $token), 'reset_expires' => Dates::in(3 * 86400)])->save();
        $this->audit->record('user_link', (int) $target->id, 'gönderen: '.$by->username);
        $this->notices->invite($target, $token, $isNew, $by->full_name ?: $by->username);
    }
}
