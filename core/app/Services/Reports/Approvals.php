<?php

declare(strict_types=1);

namespace App\Services\Reports;

use App\Exceptions\ApiException;
use App\Models\Approval;
use App\Support\Dates;
use App\Support\Text;
use Illuminate\Database\UniqueConstraintViolationException;

/**
 * Onaylı değişiklikler: tarih, konu, kısa açıklama ve commit. Programın gönderdiği "key" tekildir;
 * aynı "key" ikinci kez gelirse yeni kayıt açılmaz, ilk kaydın numarası döner.
 */
final class Approvals
{
    public const LIST_LIMIT = 500;

    /**
     * @param  array<array-key, mixed>  $in
     * @return array{id: int, duplicate: bool, topic: string, date: string}
     */
    public function add(array $in, ?int $keyId): array
    {
        $date = Reports::date(\is_string($in['date'] ?? null) ? $in['date'] : '');
        $topic = \is_string($in['topic'] ?? null) ? Text::clean(Text::printable($in['topic']), 60) : '';
        $summary = \is_string($in['summary'] ?? null) ? Text::clean(Text::printable($in['summary']), 500) : '';
        $commit = \is_string($in['commit'] ?? null) ? strtolower(trim($in['commit'])) : '';
        $key = \is_string($in['key'] ?? null) ? trim($in['key']) : '';
        if ($topic === '') {
            throw ApiException::make(400, '"topic" boş olamaz.');
        }
        if ($summary === '') {
            throw ApiException::make(400, '"summary" boş olamaz.');
        }
        if ($commit !== '' && preg_match('/^[0-9a-f]{7,40}$/', $commit) !== 1) {
            throw ApiException::make(400, '"commit" 7–40 karakterlik bir git commit özeti olmalı (yalnızca 0-9 ve a-f).');
        }
        if (preg_match('/^[A-Za-z0-9._:\-]{1,100}$/', $key) !== 1) {
            throw ApiException::make(400, '"key" gerekli: 1–100 karakter; harf, rakam, nokta, alt çizgi, iki nokta ve tire.');
        }
        if (($found = Approval::query()->where('idem_key', $key)->first()) !== null) {
            return ['id' => (int) $found->id, 'duplicate' => true, 'topic' => (string) $found->topic, 'date' => substr((string) $found->approval_date, 0, 10)];
        }
        try {
            $row = Approval::query()->create([
                'approval_date' => $date, 'topic' => $topic, 'summary' => $summary, 'commit' => $commit !== '' ? $commit : null,
                'idem_key' => $key, 'key_id' => $keyId, 'created_at' => Dates::now(),
            ]);
        } catch (UniqueConstraintViolationException) {
            // Aynı "key" aynı anda iki kez geldi: ilk kayıt geçerli
            $found = Approval::query()->where('idem_key', $key)->firstOrFail();

            return ['id' => (int) $found->id, 'duplicate' => true, 'topic' => (string) $found->topic, 'date' => substr((string) $found->approval_date, 0, 10)];
        }

        return ['id' => (int) $row->id, 'duplicate' => false, 'topic' => $topic, 'date' => $date];
    }

    /**
     * @return array{items: list<array<string, mixed>>, topics: list<string>, total: int, limited: bool}
     */
    public function list(string $from = '', string $to = '', string $topic = ''): array
    {
        $q = Approval::query();
        if ($from !== '') {
            $q->where('approval_date', '>=', Reports::date($from, 'from'));
        }
        if ($to !== '') {
            $q->where('approval_date', '<=', Reports::date($to, 'to'));
        }
        if ($topic !== '') {
            $q->where('topic', $topic);
        }
        $total = (clone $q)->count();
        $items = $q->orderByDesc('approval_date')->orderByDesc('id')->limit(self::LIST_LIMIT)->get()->map(fn (Approval $a) => [
            'id' => (int) $a->id, 'date' => substr((string) $a->approval_date, 0, 10), 'topic' => $a->topic, 'summary' => $a->summary,
            'commit' => $a->commit, 'created_at' => Dates::iso($a->created_at),
        ])->all();

        return [
            'items' => $items,
            'topics' => Approval::query()->distinct()->orderBy('topic')->pluck('topic')->map(fn ($t) => (string) $t)->all(),
            'total' => $total,
            'limited' => $total > self::LIST_LIMIT,
        ];
    }

    public function delete(int $id): Approval
    {
        $row = Approval::query()->find($id) ?? throw ApiException::make(404, 'Kayıt bulunamadı.');
        $row->delete();

        return $row;
    }
}
