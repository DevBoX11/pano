<?php

declare(strict_types=1);

namespace App\Support;

/**
 * Pano ve belge içeriğindeki öğe kimlikleri: listelerin içindeki nesnelerin "id" değerleri, her derinlikte.
 * Kaydedilen içerikte önceki içerikteki bir kimlik yoksa o öğe silinmiştir (kart, görev, bölüm, tablo satırı…).
 */
final class ContentIds
{
    /**
     * Eskide olup yenide olmayan kimlikler. Sıra değişimi ve yeni öğe silme sayılmaz.
     *
     * @return list<string>
     */
    public static function missing(array $old, array $new): array
    {
        return array_values(array_diff(array_keys(self::collect($old)), array_keys(self::collect($new))));
    }

    /** @return array<string, true> */
    private static function collect(array $node, bool $inList = false, array $ids = []): array
    {
        if ($inList && isset($node['id']) && (\is_string($node['id']) || \is_int($node['id']))) {
            $ids[(string) $node['id']] = true;
        }
        $list = array_is_list($node);
        foreach ($node as $child) {
            if (\is_array($child)) {
                $ids = self::collect($child, $list, $ids);
            }
        }

        return $ids;
    }
}
