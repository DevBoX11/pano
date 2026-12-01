<?php

declare(strict_types=1);

namespace App\Services\Projects;

use RuntimeException;

/** Projeye ait veriye, etkin proje belirlenmeden erişilmeye çalışıldı. Sorgu bilerek durdurulur (fail-closed). */
final class NoProjectContext extends RuntimeException
{
    public function __construct()
    {
        parent::__construct('Etkin proje belirlenmeden projeye ait veriye erişilemez.');
    }
}
