<?php

declare(strict_types=1);

namespace App\Enums;

/** Proje modülleri: üyenin yetkisi modül modül verilir. */
enum Module: string
{
    case Board = 'board';
    case Tasks = 'tasks';
    case Gdd = 'gdd';
    case Finance = 'finance';
    case Reports = 'reports';
    case Shares = 'shares';
    case Ai = 'ai';

    public function label(): string
    {
        return match ($this) {
            self::Board => 'Pano',
            self::Tasks => 'Görevler',
            self::Gdd => 'Tasarım belgesi',
            self::Finance => 'Finans',
            self::Reports => 'Raporlar',
            self::Shares => 'Paylaşım',
            self::Ai => 'Yapay zekâ',
        };
    }
}
