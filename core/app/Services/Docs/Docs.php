<?php

declare(strict_types=1);

namespace App\Services\Docs;

use App\Exceptions\ApiException;
use App\Models\Doc;
use App\Models\DocVersion;
use App\Support\ContentIds;
use App\Support\Dates;
use App\Support\Text;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

/**
 * Belgeler: oyun tasarım belgesi (1) ve görev tahtası (2). Panolarla aynı kayıt düzeni:
 * veri tek JSON metni, her kayıtta "rev" artar, çakışmada güncel veri geri döner.
 */
final class Docs
{
    private const AUTO_SNAPSHOT_EVERY = 10 * 60;

    private const DEFAULT_TITLE = 'Oyun tasarım belgesi';

    /** Arayüzün belge numarası → projedeki belgenin görevi ve ilk başlığı */
    public const KINDS = [1 => ['gdd', self::DEFAULT_TITLE], 2 => ['tasks', 'Görev tahtası']];

    /**
     * Arayüzün belge numarasını (1 = GDD, 2 = Görev tahtası) etkin projedeki belgenin gerçek numarasına çevirir.
     * Belge yoksa oluşturur; $create false ise null döner.
     */
    public function realId(int $doc, bool $create = true): ?int
    {
        [$kind, $title] = self::KINDS[$doc] ?? throw ApiException::make(404, 'Belge bulunamadı.');
        $id = Doc::query()->where('kind', $kind)->value('id');
        if ($id !== null || ! $create) {
            return $id !== null ? (int) $id : null;
        }
        try {
            return (int) Doc::query()->create(['kind' => $kind, 'title' => $title, 'rev' => 0, 'updated_at' => Dates::now()])->id;
        } catch (UniqueConstraintViolationException) {
            return (int) Doc::query()->where('kind', $kind)->value('id'); // aynı anda iki istek oluşturdu
        }
    }

    public function payload(int $logical): ?array
    {
        $doc = Doc::query()->find($this->realId($logical));

        return $doc === null ? null : [
            'ok' => true, 'doc' => $logical, 'title' => $doc->title, 'rev' => (int) $doc->rev, 'data' => $doc->decoded(),
        ];
    }

    public function revision(int $logical): int
    {
        $id = $this->realId($logical, false);

        return $id === null ? 0 : (int) Doc::query()->whereKey($id)->value('rev');
    }

    /**
     * @param  array<string, mixed>  $data
     * @return int Yeni sürüm numarası
     */
    public function save(int $logical, int $knownRev, array $data, int $userId, bool $mayDelete = true): int
    {
        $id = (int) $this->realId($logical);
        $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $title = Text::clean(\is_scalar($data['title'] ?? null) ? (string) $data['title'] : self::DEFAULT_TITLE, 160, self::DEFAULT_TITLE);

        $rev = DB::transaction(function () use ($id, $knownRev, $json, $title, $userId, $data, $mayDelete): int {
            $doc = Doc::query()->lockForUpdate()->find($id);
            if ($doc === null) {
                throw ApiException::make(404, 'Belge bulunamadı.');
            }
            if ($knownRev !== (int) $doc->rev) {
                throw new ApiException(409, ['ok' => false, 'rev' => (int) $doc->rev, 'data' => $doc->decoded()]);
            }
            if (! $mayDelete && ContentIds::missing((array) $doc->decoded(), $data) !== []) {
                throw ApiException::make(403, 'Bu modülde silme yetkin yok.');
            }
            $doc->forceFill(['rev' => $doc->rev + 1, 'data' => $json, 'title' => $title, 'updated_by' => $userId, 'updated_at' => Dates::now()])->save();

            return (int) $doc->rev;
        });

        $recent = DocVersion::query()->where('doc_id', $id)->where('created_at', '>', Dates::ago(self::AUTO_SNAPSHOT_EVERY))->exists();
        if (! $recent) {
            $this->snapshot($id, $rev, (string) $json, $userId, 'Otomatik');
        }

        return $rev;
    }

    public function snapshot(int $docId, int $rev, string $json, ?int $userId, string $note): void
    {
        DocVersion::query()->insert([
            'doc_id' => $docId, 'rev' => $rev, 'data' => $json, 'note' => Text::limit($note, 120),
            'created_by' => $userId, 'created_at' => Dates::now(),
        ]);
        $cut = DocVersion::query()->where('doc_id', $docId)->orderByDesc('id')->skip((int) config('pano.history.versions'))->limit(1)->value('id');
        if ($cut) {
            DocVersion::query()->where('doc_id', $docId)->where('id', '<=', $cut)->delete();
        }
    }

    /** Belgenin şu anki halini elle sürüm geçmişine kaydeder. Kaydedilecek veri yoksa false. */
    public function snapshotCurrent(int $logical, int $userId, string $note): bool
    {
        $id = (int) $this->realId($logical);
        $doc = Doc::query()->find($id);
        if ($doc === null || $doc->data === null) {
            return false;
        }
        $this->snapshot($id, (int) $doc->rev, (string) $doc->data, $userId, $note);

        return true;
    }

    /** @return list<array<string, mixed>> */
    public function versions(int $logical): array
    {
        $docId = (int) $this->realId($logical);

        return DocVersion::query()->from('pano_doc_versions as v')
            ->leftJoin('pano_users as u', 'u.id', '=', 'v.created_by')
            ->where('v.doc_id', $docId)->orderByDesc('v.id')->limit((int) config('pano.history.versions'))
            ->selectRaw('v.id, v.rev, v.note, v.created_at, u.username, LENGTH(v.data) AS size')->get()
            ->map(fn ($v) => [
                'id' => (int) $v->id, 'rev' => (int) $v->rev, 'note' => $v->note, 'created_at' => Dates::iso($v->created_at),
                'username' => $v->username, 'size' => (int) $v->size,
            ])->all();
    }

    /** @return array{rev: int, data: mixed, created_at: string} */
    public function restore(int $logical, int $versionId, int $userId): array
    {
        $docId = (int) $this->realId($logical);
        $version = DocVersion::query()->where('id', $versionId)->where('doc_id', $docId)->first();
        if ($version === null) {
            throw ApiException::make(404, 'Sürüm bulunamadı.');
        }

        $rev = DB::transaction(function () use ($docId, $version, $userId): int {
            $doc = Doc::query()->lockForUpdate()->find($docId);
            if ($doc === null) {
                throw ApiException::make(404, 'Belge bulunamadı.');
            }
            if ($doc->data !== null) {
                $this->snapshot($docId, (int) $doc->rev, (string) $doc->data, $userId, 'Geri dönmeden önceki hali');
            }
            $doc->forceFill(['rev' => $doc->rev + 1, 'data' => $version->data, 'updated_by' => $userId, 'updated_at' => Dates::now()])->save();

            return (int) $doc->rev;
        });

        return ['rev' => $rev, 'data' => json_decode((string) $version->data, true), 'created_at' => (string) $version->created_at];
    }
}
