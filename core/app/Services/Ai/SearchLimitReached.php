<?php

declare(strict_types=1);

namespace App\Services\Ai;

use RuntimeException;

/** Tavily'nin aylık arama hakkı bitti: araştırma aramasız (modelin kendi bilgisiyle) sürer. */
final class SearchLimitReached extends RuntimeException {}
