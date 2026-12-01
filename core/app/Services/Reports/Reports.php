<?php

declare(strict_types=1);

namespace App\Services\Reports;

use App\Exceptions\ApiException;
use App\Models\Report;
use App\Models\ReportVersion;
use App\Services\Projects\Quota;
use App\Support\Dates;
use App\Support\Text;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

/**
 * Günlük raporlar. Her gün için tek rapor vardır; aynı günün raporu yeniden gelirse eski PDF, başlığı ve konularıyla
 * birlikte sürüm olarak saklanır, rapor yenisini gösterir. Aynı PDF ikinci kez gelirse yeni sürüm açılmaz.
 */
final class Reports
{
    /** Bir raporda saklanan en fazla eski sürüm; daha eskiler dosyasıyla silinir */
    public const MAX_VERSIONS = 20;

    public const MAX_TOPICS = 30;

    public const MAX_ITEMS = 50;

    public function __construct(private readonly ReportFiles $files) {}

    /** YYYY-MM-DD biçiminde ve takvimde var olan bir gün. */
    public static function date(string $value, string $field = 'date'): string
    {
        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $m) !== 1 || ! checkdate((int) $m[2], (int) $m[3], (int) $m[1]) || (int) $m[1] < 2000) {
            throw ApiException::make(400, '"'.$field.'" YYYY-MM-DD biçiminde geçerli bir tarih olmalı.');
        }

        return $value;
    }

    /**
     * Konular: JSON dizi, her öğe {"name": "...", "items": ["...", ...]}.
     *
     * @return list<array{name: string, items: list<string>}>
     */
    public static function topics(string $raw): array
    {
        if (trim($raw) === '') {
            return [];
        }
        $data = json_decode($raw, true);
        if (! \is_array($data) || ! array_is_list($data)) {
            throw ApiException::make(400, '"topics" bir JSON dizi olmalı: [{"name":"Harita","items":["…"]}].');
        }
        if (\count($data) > self::MAX_TOPICS) {
            throw ApiException::make(400, 'En fazla '.self::MAX_TOPICS.' konu gönderilebilir.');
        }
        $out = [];
        foreach ($data as $i => $t) {
            $name = \is_array($t) && \is_string($t['name'] ?? null) ? Text::clean(Text::printable($t['name']), 60) : '';
            $items = \is_array($t) ? ($t['items'] ?? []) : null;
            if ($name === '' || ! \is_array($items) || ! array_is_list($items)) {
                throw ApiException::make(400, '"topics" içindeki '.($i + 1).'. konuda "name" (metin) ve "items" (metin dizisi) olmalı.');
            }
            if (\count($items) > self::MAX_ITEMS) {
                throw ApiException::make(400, '"'.$name.'" konusunda en fazla '.self::MAX_ITEMS.' madde olabilir.');
            }
            $clean = [];
            foreach ($items as $item) {
                if (! \is_string($item) && ! is_numeric($item)) {
                    throw ApiException::make(400, '"'.$name.'" konusundaki maddeler metin olmalı.');
                }
                if (($v = Text::clean(Text::printable((string) $item), 300)) !== '') {
                    $clean[] = $v;
                }
            }
            $out[] = ['name' => $name, 'items' => $clean];
        }

        return $out;
    }

    /**
     * Raporu ekler ya da aynı günün raporunu yeniler.
     *
     * @param  list<array{name: string, items: list<string>}>  $topics
     * @return array{report: Report, created: bool, replaced: bool}
     */
    public function add(?UploadedFile $upload, string $date, string $title, array $topics, ?int $keyId): array
    {
        $title = Text::clean(Text::printable($title), 200);
        if ($title === '') {
            throw ApiException::make(400, '"title" boş olamaz.');
        }
        $checked = $this->files->inspect($upload);
        \assert($upload !== null);
        app(Quota::class)->ensure((int) $upload->getSize());
        $topicsJson = (string) json_encode($topics, JSON_UNESCAPED_UNICODE);
        $existing = Report::query()->where('report_date', $date)->first();

        // Aynı PDF yeniden geldiyse yalnızca başlık ve konular güncellenir; sürüm açılmaz
        if ($existing !== null && hash_equals((string) $existing->sha256, $checked['sha256'])) {
            $existing->update(['title' => $title, 'topics' => $topicsJson, 'updated_at' => Dates::now()]);

            return ['report' => $existing, 'created' => false, 'replaced' => false];
        }

        $name = $this->files->store($upload);
        try {
            $report = DB::transaction(function () use ($existing, $date, $title, $topicsJson, $name, $checked, $keyId) {
                $row = ['title' => $title, 'topics' => $topicsJson, 'file' => $name, 'size' => $checked['size'], 'sha256' => $checked['sha256'], 'key_id' => $keyId, 'updated_at' => Dates::now()];
                if ($existing === null) {
                    return Report::query()->create($row + ['report_date' => $date, 'version' => 1, 'created_at' => Dates::now()]);
                }
                ReportVersion::query()->create([
                    'report_id' => $existing->id, 'version' => $existing->version, 'title' => $existing->title, 'topics' => $existing->topics,
                    'file' => $existing->file, 'size' => $existing->size, 'sha256' => $existing->sha256, 'key_id' => $existing->key_id,
                    'created_at' => $existing->updated_at,
                ]);
                $existing->update($row + ['version' => (int) $existing->version + 1]);

                return $existing;
            });
        } catch (UniqueConstraintViolationException) {
            $this->files->remove($name);
            throw ApiException::make(409, 'Aynı günün raporu şu anda başka bir istekle yükleniyor. Biraz sonra tekrar gönder.');
        } catch (\Throwable $e) {
            $this->files->remove($name);
            throw $e;
        }
        $this->prune((int) $report->id);

        return ['report' => $report, 'created' => $existing === null, 'replaced' => $existing !== null];
    }

    /** @return list<array<string, mixed>> En yeni gün başta */
    public function list(): array
    {
        $versions = ReportVersion::query()->orderByDesc('version')->get()->groupBy('report_id');

        return Report::query()->orderByDesc('report_date')->get()->map(fn (Report $r) => [
            'id' => (int) $r->id, 'date' => substr((string) $r->report_date, 0, 10), 'title' => $r->title,
            'topics' => json_decode((string) $r->topics, true) ?: [], 'size' => (int) $r->size, 'version' => (int) $r->version,
            'updated_at' => Dates::iso($r->updated_at),
            'versions' => ($versions[$r->id] ?? collect())->map(fn (ReportVersion $v) => [
                'id' => (int) $v->id, 'version' => (int) $v->version, 'title' => $v->title, 'size' => (int) $v->size, 'created_at' => Dates::iso($v->created_at),
            ])->values()->all(),
        ])->all();
    }

    /** İndirilecek dosya: güncel PDF ya da eski bir sürüm. @return array{path: string, name: string} */
    public function file(int $id, int $versionId = 0): array
    {
        $report = Report::query()->find($id) ?? throw ApiException::make(404, 'Rapor bulunamadı.');
        $file = (string) $report->file;
        $version = (int) $report->version;
        if ($versionId > 0) {
            $v = ReportVersion::query()->where('id', $versionId)->where('report_id', $id)->first() ?? throw ApiException::make(404, 'Sürüm bulunamadı.');
            $file = (string) $v->file;
            $version = (int) $v->version;
        }
        $path = $this->files->path($file) ?? throw ApiException::make(404, 'PDF dosyası bulunamadı.');
        $day = substr((string) $report->report_date, 0, 10);

        return ['path' => $path, 'name' => 'rapor-'.$day.($versionId > 0 || $version > 1 ? '-s'.$version : '').'.pdf'];
    }

    /** Raporu tüm sürümleri ve dosyalarıyla siler. @return string Silinen günün tarihi */
    public function delete(int $id): string
    {
        $report = Report::query()->find($id) ?? throw ApiException::make(404, 'Rapor bulunamadı.');
        $files = ReportVersion::query()->where('report_id', $id)->pluck('file')->all();
        $files[] = $report->file;
        DB::transaction(function () use ($report) {
            ReportVersion::query()->where('report_id', $report->id)->delete();
            $report->delete();
        });
        foreach ($files as $f) {
            $this->files->remove((string) $f);
        }

        return substr((string) $report->report_date, 0, 10);
    }

    private function prune(int $reportId): void
    {
        $old = ReportVersion::query()->where('report_id', $reportId)->orderByDesc('version')->skip(self::MAX_VERSIONS)->take(PHP_INT_MAX)->get();
        foreach ($old as $v) {
            $this->files->remove((string) $v->file);
            $v->delete();
        }
    }
}
