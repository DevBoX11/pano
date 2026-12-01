<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Models\LoginSession;
use App\Models\User;
use App\Support\Dates;
use App\Support\Text;

/**
 * Sunucu taraflı oturum kayıtları.
 *
 * Her girişte rastgele bir oturum anahtarı üretilir; anahtar yalnızca sunucudaki oturum verisinde durur,
 * veritabanına özeti (SHA-256) yazılır. Böylece oturumlar listelenebilir, tek tek ya da topluca kapatılabilir
 * ve şifre değişince diğer cihazlar düşer. Kaydı silinen oturum, çerezi geçerli olsa bile bir sonraki istekte kapanır.
 */
final class SessionRegistry
{
    /** Son görülme zamanı en fazla bu sıklıkta güncellenir (her istekte veritabanına yazmamak için). */
    private const TOUCH_AFTER = 120;

    /** Bu tarayıcının oturum kaydının kimliği; giriş yapılmamışsa null. */
    public function currentId(): ?string
    {
        $key = session('sk');

        return (\is_string($key) && \strlen($key) === 64 && ctype_xdigit($key)) ? hash('sha256', (string) hex2bin($key)) : null;
    }

    /** Yeni oturum açar. Oturum kimliği yenilenir, önceki oturum verisi silinir. */
    public function begin(User $user, string $method): void
    {
        session()->invalidate();
        $key = random_bytes(32);
        $now = Dates::now();
        LoginSession::query()->insert([
            'id' => hash('sha256', $key),
            'user_id' => $user->id,
            'method' => $method,
            'ip' => $this->ip(),
            'ua' => $this->userAgent(),
            'created_at' => $now,
            'last_seen' => $now,
        ]);
        session(['uid' => (int) $user->id, 'name' => $user->username, 'sk' => bin2hex($key), 'reauth_at' => now()->getTimestamp()]);
        if (random_int(1, 25) === 1) {
            $this->prune();
        }
    }

    /**
     * Oturum hâlâ geçerliyse kullanıcı numarasını döner.
     * Kapatılmış, süresi dolmuş ya da eski sürümden kalma oturumlar düşürülür.
     */
    public function validate(): ?int
    {
        $uid = (int) session('uid', 0);
        if ($uid < 1) {
            return null;
        }
        $id = $this->currentId();
        $row = $id !== null ? LoginSession::query()->find($id) : null;
        $valid = false;
        if ($row !== null) {
            $now = time();
            $idle = $now - Dates::timestamp($row->last_seen);
            $age = $now - Dates::timestamp($row->created_at);
            $valid = (int) $row->user_id === $uid && $idle < (int) config('pano.session.idle') && $age < (int) config('pano.session.max');
            if (! $valid) {
                $row->delete();
            } elseif ($idle > self::TOUCH_AFTER) {
                $row->forceFill(['last_seen' => Dates::now(), 'ip' => $this->ip(), 'ua' => $this->userAgent()])->save();
            }
        }
        if (! $valid) {
            session()->flush();

            return null;
        }

        return $uid;
    }

    /** Bu tarayıcının oturumunu kapatır. */
    public function end(): void
    {
        if (($id = $this->currentId()) !== null) {
            LoginSession::query()->whereKey($id)->delete();
        }
        session()->invalidate();
    }

    /** Bir kullanıcının oturumlarını kapatır. $keepCurrent: bu cihaz açık kalsın. Kapatılan oturum sayısını döner. */
    public function revokeUser(int $userId, bool $keepCurrent = false): int
    {
        $query = LoginSession::query()->where('user_id', $userId);
        if ($keepCurrent && ($current = $this->currentId()) !== null) {
            $query->where('id', '<>', $current);
        }

        return (int) $query->delete();
    }

    /** Listedeki kısa kimliğiyle (ilk 16 karakter) tek bir oturumu kapatır; bu cihazın oturumu kapatılamaz. */
    public function revokeByPrefix(int $userId, string $prefix): int
    {
        return (int) LoginSession::query()->where('user_id', $userId)
            ->where('id', 'like', $prefix.'%')->where('id', '<>', (string) $this->currentId())->delete();
    }

    /** @return list<array<string, mixed>> Kullanıcının açık oturumları, en son kullanılan başta */
    public function list(int $userId): array
    {
        $current = $this->currentId();

        return LoginSession::query()->where('user_id', $userId)->orderByDesc('last_seen')->get()
            ->map(fn (LoginSession $row) => [
                'id' => substr((string) $row->id, 0, 16),
                'current' => $row->id === $current,
                'method' => $row->method,
                'ip' => Device::maskIp((string) $row->ip),
                'device' => Device::name((string) $row->ua),
                'created_at' => (string) $row->created_at,
                'last_seen' => (string) $row->last_seen,
            ])->all();
    }

    /** Süresi dolmuş oturum kayıtlarını siler. */
    public function prune(): void
    {
        LoginSession::query()
            ->where('last_seen', '<', Dates::ago((int) config('pano.session.idle')))
            ->orWhere('created_at', '<', Dates::ago((int) config('pano.session.max')))
            ->delete();
    }

    private function ip(): string
    {
        return substr((string) request()->ip(), 0, 45);
    }

    private function userAgent(): string
    {
        return Text::limit(Text::printable((string) request()->userAgent()), 255);
    }
}
