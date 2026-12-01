<?php

declare(strict_types=1);

namespace App\Services\Projects;

use App\Exceptions\ApiException;
use App\Models\Project;
use App\Models\User;
use App\Services\Auth\InviteLinks;
use App\Services\Auth\PasswordPolicy;
use App\Services\Auth\Passwords;
use App\Services\Finance\FileStore;
use App\Services\Images\ImageStore;
use App\Services\Mail\Mailer;
use App\Services\Reports\ReportFiles;
use App\Support\Dates;
use App\Support\Text;
use Illuminate\Support\Facades\DB;

/**
 * Sistem yöneticisinin proje işleri: oluşturma, ad ve kota, dondurma, silme.
 * Projelerin içine bakmaz; listede yalnızca sayılar vardır (spec 4: yönetici projelerin içeriğini açmaz).
 */
final class Projects
{
    public const GB = 1073741824;

    public function __construct(
        private readonly ImageStore $images,
        private readonly FileStore $finFiles,
        private readonly ReportFiles $reportFiles,
        private readonly Mailer $mailer,
        private readonly Passwords $passwords,
        private readonly PasswordPolicy $policy,
        private readonly InviteLinks $invites,
    ) {}

    /** @return list<array<string, mixed>> */
    public function list(): array
    {
        $owners = DB::table('pano_project_members as m')->join('pano_users as u', 'u.id', '=', 'm.user_id')
            ->where('m.role', 'owner')->orderBy('u.username')->get(['m.project_id', 'u.username'])->groupBy('project_id');
        $members = DB::table('pano_project_members')->selectRaw('project_id, count(*) as n')->groupBy('project_id')->pluck('n', 'project_id');

        return Project::query()->orderBy('id')->get()->map(fn (Project $p) => [
            'id' => (int) $p->id, 'name' => (string) $p->name,
            'owners' => ($owners[$p->id] ?? collect())->pluck('username')->values()->all(),
            'members' => (int) ($members[$p->id] ?? 0),
            'quota_bytes' => (int) $p->quota_bytes, 'used_bytes' => $this->usage((int) $p->id),
            'frozen' => $p->disabled_at !== null, 'created_at' => Dates::iso($p->created_at),
        ])->all();
    }

    /** Projenin dosyalarının toplam boyutu: görseller, finans belgeleri, rapor PDF'leri ve eski sürümleri. */
    public function usage(int $id): int
    {
        return (int) DB::table('pano_images')->where('project_id', $id)->sum('size_bytes')
            + (int) DB::table('pano_fin_files')->where('project_id', $id)->sum('size')
            + (int) DB::table('pano_reports')->where('project_id', $id)->sum('size')
            + (int) DB::table('pano_report_versions')->where('project_id', $id)->sum('size');
    }

    public static function cleanName(string $name): string
    {
        $name = trim($name);
        if ($name === '' || mb_strlen($name) > 80) {
            throw ApiException::make(400, 'Proje adı 1-80 karakter olmalı.');
        }

        return Text::limit($name, 80);
    }

    /**
     * Sahip: kullanıcı adı ya da e-postası olan mevcut hesap; yoksa ve geçerli e-postaysa yeni hesap açılır, davet gider.
     *
     * @return array{0: User, 1: bool} Sahip ve yeni mi
     */
    public function ownerFor(string $who, User $by, string $noMail = 'Yeni hesaba davet göndermek için önce Sistem sayfasından e-posta gönderimini ayarla.'): array
    {
        $who = trim($who);
        $existing = User::query()->where('username', $who)->orWhere('email', mb_strtolower($who))->first();
        if ($existing !== null) {
            return [$existing, false];
        }
        if (! filter_var($who, FILTER_VALIDATE_EMAIL)) {
            throw ApiException::make(404, 'Bu kullanıcı bulunamadı. Mevcut bir kullanıcı adı ya da yeni sahibin e-posta adresini yaz.');
        }
        if (! $this->mailer->ready()) {
            throw ApiException::make(400, $noMail);
        }
        $email = mb_strtolower($who);
        $user = User::query()->create([
            'username' => $this->freeUsername($email), 'email' => $email, 'role' => 'user',
            'password_hash' => $this->passwords->hash(bin2hex(random_bytes(32))), 'created_at' => Dates::now(),
        ]);

        return [$user, true];
    }

    /** E-postanın baş kısmından, kurala uyan ve boşta olan bir kullanıcı adı. */
    private function freeUsername(string $email): string
    {
        $base = preg_replace('/[^\p{L}\p{N}._-]/u', '', explode('@', $email)[0]) ?? '';
        $base = mb_substr(str_pad($base, 3, '0'), 0, 28);
        $name = $base;
        for ($i = 2; User::query()->where('username', $name)->exists() || ! $this->policy->validUsername($name); $i++) {
            $name = $base.$i;
        }

        return $name;
    }

    public function create(string $name, User $owner, User $by, bool $invite): int
    {
        $id = DB::transaction(function () use ($name, $owner, $by): int {
            $id = (int) DB::table('pano_projects')->insertGetId([
                'name' => self::cleanName($name), 'quota_bytes' => ProjectBackfill::DEFAULT_QUOTA, 'created_by' => $by->id, 'created_at' => Dates::now(),
            ]);
            DB::table('pano_project_members')->insert(['project_id' => $id, 'user_id' => $owner->id, 'role' => 'owner', 'created_at' => Dates::now()]);

            return $id;
        });
        if ($invite) {
            $this->invites->send($owner, $by, true);
        }

        return $id;
    }

    /** Projeye sahip ekler (mevcut üyeyse sahip yapılır). Tek sahibi ayrılan projeyi kurtarmak için. */
    public function addOwner(int $id, User $owner): void
    {
        $this->find($id);
        $exists = DB::table('pano_project_members')->where(['project_id' => $id, 'user_id' => $owner->id])->exists();
        $exists
            ? DB::table('pano_project_members')->where(['project_id' => $id, 'user_id' => $owner->id])->update(['role' => 'owner'])
            : DB::table('pano_project_members')->insert(['project_id' => $id, 'user_id' => $owner->id, 'role' => 'owner', 'created_at' => Dates::now()]);
    }

    public function update(int $id, ?string $name, ?int $quotaGb): void
    {
        $project = $this->find($id);
        if ($name !== null) {
            $project->name = self::cleanName($name);
        }
        if ($quotaGb !== null) {
            if ($quotaGb < 1 || $quotaGb > 100) {
                throw ApiException::make(400, 'Kota 1-100 GB arasında olmalı.');
            }
            $project->quota_bytes = $quotaGb * self::GB;
        }
        $project->save();
    }

    public function freeze(int $id, bool $frozen): void
    {
        $project = $this->find($id);
        $project->disabled_at = $frozen ? ($project->disabled_at ?? Dates::now()) : null;
        $project->save();
    }

    /** Projeyi bütün verisi ve dosyalarıyla siler. İlk proje silinemez. Dosyalar veritabanı işi bittikten sonra silinir. */
    public function delete(int $id): string
    {
        if ($id === 1) {
            throw ApiException::make(409, 'İlk proje silinemez.');
        }
        $project = $this->find($id);
        $images = DB::table('pano_images')->where('project_id', $id)->pluck('file_name')->all();
        $finance = DB::table('pano_fin_files')->where('project_id', $id)->pluck('name')->all();
        $reports = array_merge(
            DB::table('pano_reports')->where('project_id', $id)->pluck('file')->all(),
            DB::table('pano_report_versions')->where('project_id', $id)->pluck('file')->all(),
        );
        DB::transaction(function () use ($id) {
            // pano_activity sonradan geldi (v4.27 geçişi TABLES üzerinden yürür, o anda yoktur)
            foreach ([...ProjectBackfill::TABLES, 'pano_activity', 'pano_project_members', 'pano_project_settings'] as $table) {
                DB::table($table)->where('project_id', $id)->delete();
            }
            DB::table('pano_projects')->where('id', $id)->delete();
        });
        foreach ($images as $f) {
            if (($p = $this->images->path((string) $f)) !== null) {
                @unlink($p);
            }
        }
        foreach ($finance as $f) {
            if (preg_match('/^[\w.-]+$/', (string) $f)) {
                @unlink($this->finFiles->directory().'/'.$f);
            }
        }
        foreach ($reports as $f) {
            $this->reportFiles->remove((string) $f);
        }

        return (string) $project->name;
    }

    private function find(int $id): Project
    {
        return Project::query()->find($id) ?? throw ApiException::make(404, 'Proje bulunamadı.');
    }
}
