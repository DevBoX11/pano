<?php

declare(strict_types=1);

namespace App\Services\Projects;

use App\Enums\Module;
use App\Exceptions\ApiException;
use App\Models\ProjectMember;
use App\Models\User;
use App\Services\Auth\InviteLinks;
use App\Support\Dates;

/** Etkin projenin ekibi: sahip üye ekler, modül yetkisi verir, sahiplik verir ya da alır, çıkarır. */
final class Members
{
    public function __construct(private readonly ProjectContext $context, private readonly Projects $projects, private readonly InviteLinks $invites) {}

    /** @return list<array<string, mixed>> */
    public function list(): array
    {
        return ProjectMember::query()->where('pano_project_members.project_id', $this->context->id())
            ->join('pano_users as u', 'u.id', '=', 'pano_project_members.user_id')
            ->orderByRaw("pano_project_members.role = 'owner' desc")->orderBy('u.username')
            ->toBase()
            ->get(['u.id', 'u.username', 'u.full_name', 'u.email', 'u.last_login_at', 'pano_project_members.role', 'pano_project_members.perms'])
            ->map(fn ($m) => [
                'user_id' => (int) $m->id, 'username' => $m->username, 'full_name' => $m->full_name, 'email' => $m->email,
                'owner' => $m->role === 'owner', 'perms' => $m->role === 'owner' ? Perms::all() : Perms::normalize($m->perms),
                'last_login_at' => Dates::iso($m->last_login_at),
            ])->all();
    }

    /** @return list<array{key: string, label: string}> */
    public static function modules(): array
    {
        return array_map(fn (Module $m) => ['key' => $m->value, 'label' => $m->label()], Module::cases());
    }

    /** Mevcut hesabı ya da (e-postaysa) yeni hesabı projeye üye olarak ekler. */
    public function add(string $who, User $by): User
    {
        [$user, $isNew] = $this->projects->ownerFor($who, $by, 'Yeni hesaba davet göndermek için sistem yöneticisi e-posta gönderimini ayarlamalı.');
        if ($this->find((int) $user->id) !== null) {
            throw ApiException::make(409, 'Bu kişi zaten projede.');
        }
        ProjectMember::query()->create([
            'project_id' => $this->context->id(), 'user_id' => $user->id, 'role' => 'member',
            'perms' => json_encode(Perms::NEW_MEMBER), 'created_at' => Dates::now(),
        ]);
        if ($isNew) {
            $this->invites->send($user, $by, true);
        }

        return $user;
    }

    /** @param array<string, mixed>|null $perms */
    public function update(int $userId, ?array $perms, ?bool $owner): ProjectMember
    {
        $m = $this->find($userId) ?? throw ApiException::make(404, 'Bu kişi projede değil.');
        if ($owner === false && $m->role === 'owner' && $this->ownerCount() <= 1) {
            throw ApiException::make(409, 'Projede en az bir sahip kalmalı.');
        }
        if ($owner !== null) {
            $m->role = $owner ? 'owner' : 'member';
            if (! $owner && $m->perms === null) {
                $m->perms = json_encode(Perms::all()); // sahiplikten çıkan kişi bugüne dek yaptığını yapmayı sürdürür
            }
        }
        if ($perms !== null) {
            $m->perms = json_encode(Perms::normalize($perms));
        }
        $m->save();

        return $m;
    }

    public function remove(int $userId): void
    {
        $m = $this->find($userId) ?? throw ApiException::make(404, 'Bu kişi projede değil.');
        if ($m->role === 'owner' && $this->ownerCount() <= 1) {
            throw ApiException::make(409, 'Projede en az bir sahip kalmalı.');
        }
        ProjectMember::query()->where('project_id', $this->context->id())->where('user_id', $userId)->delete();
    }

    private function find(int $userId): ?ProjectMember
    {
        return ProjectMember::query()->where('project_id', $this->context->id())->where('user_id', $userId)->first();
    }

    private function ownerCount(): int
    {
        return ProjectMember::query()->where('project_id', $this->context->id())->where('role', 'owner')->count();
    }
}
