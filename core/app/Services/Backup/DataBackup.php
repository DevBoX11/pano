<?php

declare(strict_types=1);

namespace App\Services\Backup;

use App\Models\Board;
use App\Models\Doc;
use App\Models\FinFile;
use App\Models\Image;
use App\Models\Report;
use App\Models\ReportVersion;
use App\Services\Boards\Boards;
use App\Services\Docs\Docs;
use App\Services\Finance\FileStore;
use App\Services\Images\ImageStore;
use App\Services\Projects\ProjectContext;
use App\Services\Reports\ReportFiles;
use App\Support\Dates;
use App\Support\Text;
use App\Support\Workspace;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use ZipArchive;

/**
 * Veri yedeği: bütün panolar, belgeler, görseller ve finans kayıtları (belgeleriyle) tek bir zip dosyasında.
 * Geri yüklemede var olan her pano ve belge önce sürüm geçmişine kaydedilir; hiçbir şey kalıcı olarak kaybolmaz.
 * Bildirimler (pano_activity) ve güvenlik kayıtları yedeğe girmez: geçici akıştır, geri yüklemede yeniden oluşmaz.
 */
final class DataBackup
{
    private const INDEX = 'moganbox-yedek.json';

    public function __construct(private readonly ImageStore $images, private readonly Boards $boards, private readonly Docs $docs, private readonly FileStore $finFiles, private readonly ReportFiles $reportFiles) {}

    /** Yedek zip dosyasını oluşturur ve yolunu döner (çağıran, gönderdikten sonra siler). */
    public function build(): string
    {
        $this->requireZip();
        $this->images->ensureDirectory();
        $path = $this->images->directory().'/_yedek-'.bin2hex(random_bytes(6)).'.zip';
        $zip = new ZipArchive;
        if ($zip->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new RuntimeException('Yedek dosyası oluşturulamadı.');
        }
        $boards = Board::query()->orderBy('id')->get(['id', 'name', 'rev', 'data', 'card_count'])
            ->map(fn (Board $b) => ['id' => (int) $b->id, 'name' => $b->name, 'rev' => (int) $b->rev, 'data' => $b->data, 'card_count' => (int) $b->card_count])->all();
        $docs = Doc::query()->orderBy('id')->get(['id', 'kind', 'title', 'rev', 'data'])
            ->map(fn (Doc $d) => ['id' => (int) $d->id, 'kind' => $d->getAttribute('kind'), 'title' => $d->title, 'rev' => (int) $d->rev, 'data' => $d->data])->all();
        // toBase: kapsam (proje) uygulanır, satırlar düz nesne olarak gelir
        $images = Image::query()->orderBy('id')->toBase()->get(['file_name', 'mime', 'size_bytes', 'created_at'])
            ->map(fn ($i) => ['file_name' => (string) $i->file_name, 'mime' => (string) $i->mime, 'size_bytes' => (int) $i->size_bytes, 'created_at' => (string) $i->created_at])->all();
        $zip->addFromString(self::INDEX, (string) json_encode([
            'app' => 'moganbox-pano', 'kind' => 'data-backup', 'version' => config('pano.version'), 'created' => gmdate('c'),
            'project' => $this->project(), 'boards' => $boards, 'docs' => $docs, 'images' => $images, 'finance' => $this->financeData(),
            'reports' => $this->tableData(self::REPORT_COLUMNS),
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        // Yalnızca bu projenin satırlarının gösterdiği dosyalar
        $reportFiles = [...Report::query()->pluck('file')->all(), ...ReportVersion::query()->pluck('file')->all()];
        foreach (array_intersect($this->reportFiles->files(), $reportFiles) as $file) {
            $zip->addFile($this->reportFiles->directory().'/'.$file, 'reports/'.$file);
        }
        foreach (array_intersect($this->finFiles->files(), FinFile::query()->pluck('name')->all()) as $file) {
            $zip->addFile($this->finFiles->directory().'/'.$file, 'finance/'.$file);
        }
        foreach (array_intersect($this->images->files(), array_column($images, 'file_name')) as $file) {
            $zip->addFile($this->images->directory().'/'.$file, 'images/'.$file);
        }
        $zip->close();

        return $path;
    }

    /**
     * Yedeği geri yükler.
     *
     * @return array{boards: int, docs: int, images: int, finance: int} Geri yüklenen kayıt sayıları
     */
    public function restore(string $file, int $userId): array
    {
        $this->requireZip();
        $zip = new ZipArchive;
        if ($zip->open($file) !== true) {
            throw new RuntimeException('Zip dosyası açılamadı.');
        }
        try {
            $meta = json_decode((string) $zip->getFromName(self::INDEX), true);
            if (! \is_array($meta) || ($meta['app'] ?? '') !== 'moganbox-pano' || ($meta['kind'] ?? '') !== 'data-backup' || ! \is_array($meta['boards'] ?? null)) {
                throw new RuntimeException('Bu bir panel veri yedeği değil. Panelin Hesap bölümünden indirilen yedek zip dosyasını seç.');
            }
            [$boards, $docs] = DB::transaction(fn () => [
                $this->restoreBoards($meta['boards'], $userId),
                $this->restoreDocs((array) ($meta['docs'] ?? []), $userId),
            ]);

            $finance = \is_array($meta['finance'] ?? null) ? DB::transaction(fn () => $this->restoreFinance($meta['finance'])) : 0;
            if ($finance > 0) {
                $this->restoreFinanceFiles($zip);
            }

            if (\is_array($meta['reports'] ?? null) && DB::transaction(fn () => $this->restoreTables(self::REPORT_COLUMNS, $meta['reports'])) > 0) {
                $this->restoreReportFiles($zip);
            }

            return ['boards' => $boards, 'docs' => $docs, 'images' => $this->restoreImages($zip, (array) ($meta['images'] ?? [])), 'finance' => $finance];
        } finally {
            $zip->close();
        }
    }

    /** @param array<int, mixed> $items */
    private function restoreBoards(array $items, int $userId): int
    {
        foreach (Board::query()->whereNotNull('data')->get() as $current) {
            $this->boards->snapshot((int) $current->id, (int) $current->rev, (string) $current->data, (int) $current->card_count, $userId, 'Yedekten geri yüklemeden önce');
        }
        $map = [];
        foreach ($items as $item) {
            $id = (int) ($item['id'] ?? 0);
            $data = (string) ($item['data'] ?? '');
            if ($id < 1 || ($data !== '' && ! \is_array(json_decode($data, true)))) {
                continue;
            }
            $fields = [
                'name' => Text::limit((string) ($item['name'] ?? 'Pano'), 120), 'data' => $data !== '' ? $data : null,
                'card_count' => (int) ($item['card_count'] ?? 0), 'updated_by' => $userId, 'updated_at' => Dates::now(),
            ];
            // Bu projede aynı kimlikli pano varsa güncellenir; yoksa yeni kimlikle eklenir (başka projenin panosu ezilmez)
            $board = Board::query()->find($id);
            if ($board !== null) {
                $board->forceFill($fields + ['rev' => $board->rev + 1])->save();
                $map[$id] = $id;
            } else {
                $map[$id] = (int) Board::query()->insertGetId($fields + ['rev' => 1]);
            }
        }
        // Alt pano kartları eski kimlikleri gösterir: yenileriyle değiştirilir
        if (array_filter($map, fn ($new, $old) => $new !== $old, ARRAY_FILTER_USE_BOTH) !== []) {
            foreach (Board::query()->whereIn('id', array_values($map))->get() as $board) {
                $data = $board->decoded();
                if (! \is_array($data) || ! \is_array($data['cards'] ?? null)) {
                    continue;
                }
                $changed = false;
                foreach ($data['cards'] as &$card) {
                    if (\is_array($card) && isset($card['boardId']) && is_numeric($card['boardId']) && isset($map[(int) $card['boardId']])) {
                        $card['boardId'] = $map[(int) $card['boardId']];
                        $changed = true;
                    }
                }
                unset($card);
                if ($changed) {
                    $board->forceFill(['data' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)])->save();
                }
            }
        }

        return \count($map);
    }

    /** @param array<int, mixed> $items */
    private function restoreDocs(array $items, int $userId): int
    {
        $count = 0;
        foreach ($items as $item) {
            $id = (int) ($item['id'] ?? 0);
            $data = (string) ($item['data'] ?? '');
            if ($id < 1 || $data === '' || ! \is_array(json_decode($data, true))) {
                continue;
            }
            $fields = ['title' => Text::limit((string) ($item['title'] ?? 'Belge'), 160), 'data' => $data, 'updated_by' => $userId, 'updated_at' => Dates::now()];
            // Eski yedeklerde belge görevi yok: 1 GDD, 2 görev tahtası
            $kind = \in_array($item['kind'] ?? null, ['gdd', 'tasks'], true) ? $item['kind'] : ([1 => 'gdd', 2 => 'tasks'][$id] ?? null);
            $doc = Doc::query()->find($id) ?? ($kind !== null ? Doc::query()->where('kind', $kind)->first() : null);
            $id = $doc !== null ? (int) $doc->id : $id;
            if ($doc !== null) {
                if ($doc->data !== null) {
                    $this->docs->snapshot($id, (int) $doc->rev, (string) $doc->data, $userId, 'Yedekten geri yüklemeden önce');
                }
                $doc->forceFill($fields + ['rev' => $doc->rev + 1])->save();
            } else {
                Doc::query()->insert($fields + ['kind' => $kind, 'rev' => 1]); // yeni kimlik: başka projenin belgesi ezilmez
            }
            $count++;
        }

        return $count;
    }

    /** @return array<string, list<array<string, mixed>>> */
    private function financeData(): array
    {
        $out = [];
        foreach (self::FIN_TABLES as $key => $table) {
            $out[$key] = $this->table($table)->orderBy('id')->get()->map(fn ($r) => (array) $r)->all();
        }

        return $out;
    }

    private const FIN_TABLES = ['accounts' => 'pano_fin_accounts', 'entries' => 'pano_fin_entries', 'lines' => 'pano_fin_lines', 'files' => 'pano_fin_files'];

    /**
     * Finans kayıtlarını geri yükler. Muhasebe kaydı birleştirilemez: panelde hiç finans kaydı yoksa yedektekiler aynen yazılır,
     * varsa hiçbirine dokunulmaz (0 döner). Yedekte olup panelde olmayan hesaplar her durumda eklenir.
     *
     * @param  array<string, mixed>  $data
     */
    private function restoreFinance(array $data): int
    {
        $known = $this->table('pano_fin_accounts')->pluck('code')->all();
        foreach ((array) ($data['accounts'] ?? []) as $a) {
            if (\is_array($a) && isset($a['code']) && ! \in_array($a['code'], $known, true)) {
                unset($a['id']);
                DB::table('pano_fin_accounts')->insert(array_intersect_key($a, array_flip(['code', 'name', 'type', 'icon', 'note', 'active', 'system'])) + ['project_id' => $this->project()]);
            }
        }
        if ($this->table('pano_fin_entries')->exists()) {
            return 0;
        }
        $columns = [
            'entries' => ['id', 'date', 'kind', 'account_code', 'pay_code', 'amount', 'currency', 'rate', 'amount_try', 'vat_rate', 'vat_mode', 'paid_try', 'description', 'party', 'project', 'tags', 'status', 'stamped_by', 'stamped_at', 'created_by', 'updated_by', 'created_at', 'updated_at'],
            'lines' => ['id', 'entry_id', 'account_code', 'debit', 'credit'],
            'files' => ['id', 'entry_id', 'name', 'original', 'mime', 'size', 'created_by', 'created_at'],
        ];
        $entries = $this->insertRows(self::FIN_TABLES['entries'], (array) ($data['entries'] ?? []), $columns['entries']);
        $this->insertRows(self::FIN_TABLES['lines'], (array) ($data['lines'] ?? []), $columns['lines'], ['entry_id' => $entries]);
        $this->insertRows(self::FIN_TABLES['files'], (array) ($data['files'] ?? []), $columns['files'], ['entry_id' => $entries]);

        return \count((array) ($data['entries'] ?? []));
    }

    private const REPORT_COLUMNS = [
        'pano_reports' => ['id', 'report_date', 'title', 'topics', 'file', 'size', 'sha256', 'version', 'key_id', 'created_at', 'updated_at'],
        'pano_report_versions' => ['id', 'report_id', 'version', 'title', 'topics', 'file', 'size', 'sha256', 'key_id', 'created_at'],
        'pano_approvals' => ['id', 'approval_date', 'topic', 'summary', 'commit', 'idem_key', 'key_id', 'created_at'],
    ];

    /**
     * Raporlar ve onaylı değişiklikler. Rapor anahtarları yedeğe girmez: geri yüklemeden sonra yeni anahtar oluşturulur.
     *
     * @param  array<string, list<string>>  $columns
     * @return array<string, list<array<string, mixed>>>
     */
    private function tableData(array $columns): array
    {
        $out = [];
        foreach ($columns as $table => $cols) {
            $out[$table] = $this->table($table)->orderBy('id')->get($cols)->map(fn ($r) => (array) $r)->all();
        }

        return $out;
    }

    /**
     * Tabloları yalnızca boşsa geri yükler (birleştirme yapılmaz).
     *
     * @param  array<string, list<string>>  $columns
     * @param  array<string, mixed>  $data
     * @return int Yazılan satır sayısı
     */
    private function restoreTables(array $columns, array $data): int
    {
        $count = 0;
        $maps = [];
        foreach ($columns as $table => $cols) {
            if ($this->table($table)->exists()) {
                continue;
            }
            // Rapor sürümleri rapora bağlıdır: raporların yeni kimlikleriyle eşlenir
            $links = $table === 'pano_report_versions' ? ['report_id' => $maps['pano_reports'] ?? []] : [];
            $maps[$table] = $this->insertRows($table, (array) ($data[$table] ?? []), $cols, $links);
            $count += \count($maps[$table]);
        }

        return $count;
    }

    private function restoreReportFiles(ZipArchive $zip): void
    {
        if (! Workspace::deny($this->reportFiles->directory(), 0755)) {
            return;
        }
        for ($i = 0; $i < $zip->numFiles; $i++) {
            if (preg_match('#^reports/([a-f0-9]{24}\.pdf)$#', (string) $zip->getNameIndex($i), $m) && ! is_file($target = $this->reportFiles->directory().'/'.$m[1])) {
                $bytes = $zip->getFromIndex($i);
                if ($bytes !== false) {
                    @file_put_contents($target, $bytes);
                }
            }
        }
    }

    private function restoreFinanceFiles(ZipArchive $zip): void
    {
        if (! Workspace::deny($this->finFiles->directory(), 0755)) {
            return;
        }
        for ($i = 0; $i < $zip->numFiles; $i++) {
            if (preg_match('#^finance/([a-f0-9]{24}\.(pdf|jpg|png|webp))$#', (string) $zip->getNameIndex($i), $m) && ! is_file($target = $this->finFiles->directory().'/'.$m[1])) {
                $bytes = $zip->getFromIndex($i);
                if ($bytes !== false) {
                    @file_put_contents($target, $bytes);
                }
            }
        }
    }

    /**
     * Yedekteki görsellerden sunucuda olmayanları yazar ve bu projeye kaydeder.
     * Başka bir projeye kayıtlı görsel bu projeye alınmaz.
     *
     * @param  array<int, mixed>  $rows  Yedekteki görsel kayıtları (eski yedeklerde yok)
     */
    private function restoreImages(ZipArchive $zip, array $rows = []): int
    {
        $info = [];
        foreach ($rows as $r) {
            if (\is_array($r) && \is_string($r['file_name'] ?? null)) {
                $info[$r['file_name']] = $r;
            }
        }
        $this->images->ensureDirectory();
        $count = 0;
        for ($i = 0; $i < $zip->numFiles; $i++) {
            if (! preg_match('#^images/([a-f0-9]{24}\.(webp|jpg|png|gif))$#', (string) $zip->getNameIndex($i), $m)) {
                continue;
            }
            $target = $this->images->directory().'/'.$m[1];
            if (Image::query()->allProjects()->where('file_name', $m[1])->exists() && ! Image::query()->where('file_name', $m[1])->exists()) {
                continue; // başka projenin görseli
            }
            if (! is_file($target)) {
                $data = $zip->getFromIndex($i);
                if ($data === false || @file_put_contents($target, $data) === false) {
                    continue;
                }
                $count++;
            }
            if (! Image::query()->where('file_name', $m[1])->exists()) {
                $r = $info[$m[1]] ?? [];
                Image::query()->insert([
                    'file_name' => $m[1], 'mime' => (string) ($r['mime'] ?? $this->images->mime($m[1])),
                    'size_bytes' => (int) ($r['size_bytes'] ?? filesize($target)), 'created_at' => (string) ($r['created_at'] ?? Dates::now()),
                ]);
            }
        }

        return $count;
    }

    private function project(): int
    {
        return app(ProjectContext::class)->id();
    }

    /** Ham tablo sorgusu, etkin projeyle sınırlı. */
    private function table(string $table): Builder
    {
        return DB::table($table)->where('project_id', $this->project());
    }

    /**
     * Yedek satırı: yalnızca bilinen sütunlar, proje etkin proje (eski yedeklerde project_id yoktur).
     *
     * @param  array<string, mixed>  $row
     * @param  list<string>  $cols
     * @return array<string, mixed>
     */
    /** Satırın bu projeye ait kopyası; eski kimlik atılır (yeni kimlik verilir). */
    private function own(array $row, array $cols): array
    {
        return ['project_id' => $this->project()] + array_intersect_key($row, array_flip(array_diff($cols, ['project_id', 'id'])));
    }

    /**
     * Satırları yeni kimliklerle ekler. $links: bağlı sütun => (eski kimlik => yeni kimlik); eşlemede olmayan bağlı satır atlanır.
     *
     * @param  array<int, mixed>  $rows
     * @param  list<string>  $cols
     * @param  array<string, array<int, int>>  $links
     * @return array<int, int> eski kimlik => yeni kimlik
     */
    private function insertRows(string $table, array $rows, array $cols, array $links = []): array
    {
        $map = [];
        foreach ($rows as $r) {
            if (! \is_array($r)) {
                continue;
            }
            $row = $this->own($r, $cols);
            foreach ($links as $col => $ids) {
                if (! isset($row[$col], $ids[(int) $row[$col]])) {
                    continue 2;
                }
                $row[$col] = $ids[(int) $row[$col]];
            }
            $map[(int) ($r['id'] ?? 0)] = (int) DB::table($table)->insertGetId($row);
        }

        return $map;
    }

    private function requireZip(): void
    {
        if (! class_exists(ZipArchive::class)) {
            throw new RuntimeException('Sunucuda zip eklentisi kapalı.');
        }
    }
}
