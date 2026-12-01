<?php

declare(strict_types=1);

namespace App\Http\Actions;

use App\Enums\Access;
use App\Enums\Module;
use App\Enums\Role;

/**
 * Bir API işleminin tanımı: hangi denetleyici çalışır, kim çağırabilir, hangi yöntemle.
 * Tanımların hepsi routes/actions.php dosyasındadır.
 */
final class Action
{
    /**
     * @param  class-string  $controller
     * @param  Role|null  $role  Gereken sistem rolü; null ise giriş gerekmez
     * @param  Module|string|null  $module  Proje ucunun modülü; 'doc' ise istekteki belge numarasından çözülür
     * @param  Access|null  $level  Proje ucunun gerektirdiği seviye; null ise proje yetkisi denetlenmez
     */
    private function __construct(
        public readonly string $controller,
        public readonly string $method,
        public readonly ?Role $role,
        public readonly bool $postOnly = false,
        public readonly bool $reauth = false,
        public readonly bool $bearer = false,
        public readonly bool $global = false,
        public readonly Module|string|null $module = null,
        public readonly ?Access $level = null,
        /** @var array{description: string, props: array<string, array{0: string, 1: string}>}|null Yapay zekâ asistanına araç olarak açılır */
        public readonly ?array $tool = null,
        /** Asistana neden açılmadığı */
        public readonly ?string $noTool = null,
    ) {}

    /** Giriş yapmadan çağrılabilen işlem. @param array{0: class-string, 1: string} $target */
    public static function open(array $target): self
    {
        return new self($target[0], $target[1], null);
    }

    /** Giriş yapmış herkes (hesap işlemleri). Projeye ait işlemler Action::project ile tanımlanır. @param array{0: class-string, 1: string} $target */
    public static function viewer(array $target): self
    {
        return new self($target[0], $target[1], Role::User);
    }

    /** Yalnızca sistem yöneticisi. @param array{0: class-string, 1: string} $target */
    public static function admin(array $target): self
    {
        return new self($target[0], $target[1], Role::Admin);
    }

    /**
     * Projeye ait işlem: kişi etkin projenin sahibi ya da modülde en az $level yetkili üyesi olmalı.
     * Access::Owner yalnızca sahibe açıktır; modül o zaman önemsizdir (null olabilir).
     *
     * @param  array{0: class-string, 1: string}  $target
     * @param  Module|'doc'|null  $module
     */
    public static function project(array $target, Module|string|null $module, Access $level): self
    {
        return new self($target[0], $target[1], Role::User, module: $module, level: $level);
    }

    /**
     * Rapor aracının çağırdığı işlem: oturum, iki adımlı doğrulama ve köken denetimi yerine
     * "Authorization: Bearer mgr_…" başlığındaki rapor anahtarıyla. Denetleyiciye anahtar (ReportKey $reportKey) verilir.
     * Oturum açılmaz, çerez verilmez. Her zaman POST. Rapor anahtarı başka hiçbir işlemde geçmez (bkz. ApiDispatcher).
     *
     * @param  array{0: class-string, 1: string}  $target
     */
    public static function bearer(array $target): self
    {
        return new self($target[0], $target[1], null, true, false, true);
    }

    /** Veri değiştiren işlem: yalnızca POST ile çağrılabilir. */
    public function post(): self
    {
        return $this->with(postOnly: true);
    }

    /** Hassas işlem: şifre son 10 dakikada doğrulanmış olmalı (bkz. Reauth). */
    public function reauth(): self
    {
        return $this->with(reauth: true);
    }

    /**
     * Projeden bağımsız işlem: oturum, hesap, kullanıcılar, sistem, güncelleme, projeler.
     * Etkin proje kurulmaz; bu işlemler projeye ait modellere dokunamaz (dokunursa NoProjectContext).
     */
    public function global(): self
    {
        return $this->with(global: true);
    }

    /**
     * Yapay zekâ asistanına (MCP) araç olarak açar. Açıklama asistanın okuyacağı metindir.
     *
     * @param  array<string, array{0: string, 1: string}>  $props  girdi adı => [JSON türü, açıklama]
     */
    public function tool(string $description, array $props = []): self
    {
        return $this->with(tool: ['description' => $description, 'props' => $props]);
    }

    /** Asistana açılmayan proje ucu; neden yazılır (şifre ister, dosya indirir…). */
    public function noTool(string $why): self
    {
        return $this->with(noTool: $why);
    }

    /** @param array{description: string, props: array<string, array{0: string, 1: string}>}|null $tool */
    private function with(?bool $postOnly = null, ?bool $reauth = null, ?bool $global = null, ?array $tool = null, ?string $noTool = null): self
    {
        return new self(
            $this->controller, $this->method, $this->role, $postOnly ?? $this->postOnly,
            $reauth ?? $this->reauth, $this->bearer, $global ?? $this->global, $this->module, $this->level,
            $tool ?? $this->tool, $noTool ?? $this->noTool,
        );
    }
}
