<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Support\ContentIds;
use PHPUnit\Framework\TestCase;

final class ContentIdsTest extends TestCase
{
    public function test_finds_removed_ids_at_any_depth(): void
    {
        $old = ['sections' => [['id' => 's1'], ['id' => 's2']], 'tables' => [['id' => 't1', 'rows' => [['id' => 'r1'], ['id' => 'r2']]]]];
        $new = ['sections' => [['id' => 's1'], ['id' => 's2']], 'tables' => [['id' => 't1', 'rows' => [['id' => 'r1']]]]];
        $this->assertSame(['r2'], ContentIds::missing($old, $new));
    }

    public function test_reorder_and_additions_are_not_deletions(): void
    {
        $old = ['cards' => [['id' => 'a'], ['id' => 'b']]];
        $new = ['cards' => [['id' => 'b'], ['id' => 'c'], ['id' => 'a', 'x' => 5]]];
        $this->assertSame([], ContentIds::missing($old, $new));
    }

    public function test_int_ids_and_objects_without_id(): void
    {
        $old = ['items' => [['id' => 7], ['text' => 'kimliksiz']], 'meta' => ['id' => 'tekil-nesne']];
        $new = ['items' => [['id' => '7']]];
        $this->assertSame([], ContentIds::missing($old, $new));
    }
}
