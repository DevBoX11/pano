<?php

declare(strict_types=1);

namespace App\Services\AiAccess;

/**
 * İstek kapsamlı: bu isteği bir yapay zekâ asistanı mı yapıyor? Kayıt ve bildirimlerde "Ayşe · Claude ile" yazılır.
 */
final class AiCaller
{
    private ?string $client = null;

    public function set(?string $client): void
    {
        $this->client = $client;
    }

    public function client(): ?string
    {
        return $this->client;
    }

    /** Kişi adına asistan eki: "Ayşe" → "Ayşe · Claude ile" */
    public function label(string $person): string
    {
        return $this->client === null ? $person : $person.' · '.$this->client.' ile';
    }
}
