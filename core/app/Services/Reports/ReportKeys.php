<?php

declare(strict_types=1);

namespace App\Services\Reports;

use App\Exceptions\ApiException;
use App\Models\ReportKey;
use App\Services\Audit\AuditLog;
use App\Support\Base64Url;
use App\Support\Dates;
use App\Support\Text;
use App\Support\Throttle;
use Illuminate\Http\Request;

/**
 * Rapor anahtarları: rapor yazan programın panele rapor ve onaylı değişiklik göndermesi için.
 *
 * Yönetici anahtar oluşturur; anahtar yalnızca o tek yanıtta düz metin olarak gösterilir, veritabanında SHA-256 özeti durur.
 * Anahtar "Authorization: Bearer mgr_…" başlığıyla gelir ve yalnızca report_add ve approval_add işlemlerinde geçer.
 */
final class ReportKeys
{
    public const PREFIX = 'mgr_';

    /** Bir anahtarla dakikada en fazla istek */
    public const PER_MINUTE = 30;

    /** Bir adresten 10 dakikada en fazla hatalı anahtar denemesi */
    public const FAILS = 10;

    public const MAX_ACTIVE = 20;

    public function __construct(private readonly AuditLog $audit) {}

    /** İstekteki "Authorization: Bearer …" değeri; başlık yoksa null. */
    public static function bearer(Request $request): ?string
    {
        $header = trim((string) $request->headers->get('Authorization', ''));
        if (preg_match('/^Bearer\s+(\S+)$/i', $header, $m) === 1) {
            return $m[1];
        }

        return null;
    }

    /** @return array{key: string, item: array<string, mixed>} Anahtar yalnızca burada görünür */
    public function create(string $name, int $userId): array
    {
        $name = Text::clean(Text::printable($name), 80);
        if ($name === '') {
            throw ApiException::make(400, 'Anahtara bir ad ver (ör. "Günlük rapor aracı").');
        }
        if (ReportKey::query()->whereNull('revoked_at')->count() >= self::MAX_ACTIVE) {
            throw ApiException::make(400, 'En fazla '.self::MAX_ACTIVE.' etkin anahtar olabilir. Kullanmadıklarını iptal et.');
        }
        $key = self::PREFIX.Base64Url::encode(random_bytes(32));
        $row = ReportKey::query()->create([
            'name' => $name, 'key_hash' => hash('sha256', $key), 'hint' => substr($key, -4),
            'created_by' => $userId, 'created_at' => Dates::now(),
        ]);
        $this->audit->record('report_key_create', $userId, $name.' · …'.$row->hint);

        return ['key' => $key, 'item' => $this->json($row)];
    }

    public function revoke(int $id, int $userId): void
    {
        $row = ReportKey::query()->where('id', $id)->whereNull('revoked_at')->first()
            ?? throw ApiException::make(404, 'Anahtar bulunamadı.');
        $row->update(['revoked_at' => Dates::now()]);
        $this->audit->record('report_key_revoke', $userId, $row->name.' · …'.$row->hint);
    }

    /** @return list<array<string, mixed>> Etkin anahtarlar; anahtarın kendisi hiçbir zaman dönmez */
    public function list(): array
    {
        return ReportKey::query()->whereNull('revoked_at')->orderByDesc('id')->get()
            ->map(fn (ReportKey $k) => $this->json($k))->all();
    }

    /**
     * İstekteki anahtarın kaydı. Yoksa, biçimi bozuksa ya da iptal edildiyse 401.
     * Hatalı denemeler adres başına, geçerli istekler anahtar başına sınırlanır.
     */
    public function authenticate(?string $key): ReportKey
    {
        $ip = substr((string) request()->ip(), 0, 45);
        $failKey = 'report-key-fail:'.$ip;
        Throttle::check($failKey, self::FAILS, 'Çok fazla hatalı anahtar denemesi. 10 dakika sonra tekrar dene.');
        $row = $key !== null && str_starts_with($key, self::PREFIX) && \strlen($key) < 100
            ? ReportKey::query()->allProjects()->where('key_hash', hash('sha256', $key))->whereNull('revoked_at')->first() : null;
        if ($row === null) {
            Throttle::count($failKey, 600);
            $this->audit->record('report_key_fail', null, $key === null ? 'Anahtar yok' : 'Geçersiz anahtar');

            throw ApiException::make(401, $key === null ? 'Rapor anahtarı gerekli: "Authorization: Bearer mgr_…" başlığını ekle.' : 'Rapor anahtarı geçersiz ya da iptal edilmiş.');
        }
        Throttle::hit('report-key:'.$row->id, self::PER_MINUTE, 60, 'Bu anahtarla çok sık istek gönderildi. Bir dakika sonra tekrar dene.');
        if ($row->last_used_at === null || Dates::timestamp($row->last_used_at) < time() - 60) {
            $row->update(['last_used_at' => Dates::now(), 'last_ip' => $ip]);
        }

        return $row;
    }

    /** @return array<string, mixed> */
    private function json(ReportKey $k): array
    {
        return [
            'id' => (int) $k->id, 'name' => $k->name, 'hint' => $k->hint,
            'created_at' => Dates::iso($k->created_at), 'last_used_at' => Dates::iso($k->last_used_at), 'last_ip' => $k->last_ip,
        ];
    }
}
