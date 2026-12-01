<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Başlangıç şeması.
 *
 * 3.x sürümlerinden yükseltilen kurulumlarda bu tablolar zaten vardır (şema 7); o durumda hiçbirine dokunulmaz.
 * Yeni kurulumda hepsi burada oluşturulur. Tablo ve sütun adları 3.x ile aynıdır, veri taşımak gerekmez.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->create('pano_users', function (Blueprint $t) {
            $t->increments('id');
            $t->string('username', 64)->unique('uq_username');
            $t->string('password_hash', 255);
            $t->dateTime('created_at')->useCurrent();
            $t->dateTime('last_login_at')->nullable();
            $t->string('role', 16)->default('admin');
            $t->string('totp_secret', 255)->nullable();
            $t->text('totp_recovery')->nullable();
            $t->bigInteger('totp_last')->nullable();
            $t->char('wa_handle', 43)->charset('ascii')->nullable();
        });

        $this->create('pano_boards', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name', 120)->default('Ana pano');
            $t->unsignedInteger('rev')->default(0);
            $t->longText('data')->nullable();
            $t->unsignedInteger('card_count')->default(0);
            $t->unsignedInteger('updated_by')->nullable();
            $t->dateTime('updated_at')->useCurrent()->useCurrentOnUpdate();
        });

        $this->create('pano_board_versions', function (Blueprint $t) {
            $t->bigIncrements('id');
            $t->unsignedInteger('board_id');
            $t->unsignedInteger('rev')->default(0);
            $t->longText('data');
            $t->unsignedInteger('card_count')->default(0);
            $t->string('note', 120)->default('');
            $t->unsignedInteger('created_by')->nullable();
            $t->dateTime('created_at')->useCurrent();
            $t->index(['board_id', 'id'], $this->index('pano_board_versions', 'ix_board'));
        });

        $this->create('pano_docs', function (Blueprint $t) {
            $t->increments('id');
            $t->string('title', 160)->default('Oyun tasarım belgesi');
            $t->unsignedInteger('rev')->default(0);
            $t->longText('data')->nullable();
            $t->unsignedInteger('updated_by')->nullable();
            $t->dateTime('updated_at')->useCurrent()->useCurrentOnUpdate();
        });

        $this->create('pano_doc_versions', function (Blueprint $t) {
            $t->bigIncrements('id');
            $t->unsignedInteger('doc_id');
            $t->unsignedInteger('rev')->default(0);
            $t->longText('data');
            $t->string('note', 120)->default('');
            $t->unsignedInteger('created_by')->nullable();
            $t->dateTime('created_at')->useCurrent();
            $t->index(['doc_id', 'id'], 'ix_doc');
        });

        $this->create('pano_images', function (Blueprint $t) {
            $t->increments('id');
            $t->string('file_name', 64)->unique('uq_file');
            $t->string('mime', 32);
            $t->unsignedInteger('size_bytes');
            $t->unsignedInteger('uploaded_by')->nullable();
            $t->dateTime('created_at')->useCurrent();
        });

        $this->create('pano_logs', function (Blueprint $t) {
            $t->bigIncrements('id');
            $t->dateTime('created_at')->useCurrent();
            $t->unsignedInteger('user_id')->nullable();
            $t->string('event', 32);
            $t->string('ip', 45)->default('');
            $t->string('user_agent', 255)->default('');
            $t->string('detail', 255)->default('');
            $t->index(['event', 'ip', 'created_at'], 'ix_event_ip_time');
            $t->index('created_at', 'ix_time');
        });

        $this->create('pano_meta', function (Blueprint $t) {
            $t->string('k', 64)->primary();
            $t->mediumText('v');
        });

        $this->create('pano_shares', function (Blueprint $t) {
            $t->increments('id');
            $t->char('token', 40)->unique('uq_token');
            $t->unsignedInteger('board_id');
            $t->unsignedInteger('created_by')->nullable();
            $t->dateTime('created_at')->useCurrent();
            $t->dateTime('expires_at')->nullable();
            $t->boolean('revoked')->default(false);
            $t->unsignedInteger('views')->default(0);
            $t->dateTime('last_view_at')->nullable();
            $t->index('board_id', $this->index('pano_shares', 'ix_board'));
        });

        $this->create('pano_sessions', function (Blueprint $t) {
            $t->char('id', 64)->primary();
            $t->unsignedInteger('user_id');
            $t->string('method', 16)->default('password');
            $t->string('ip', 45)->default('');
            $t->string('ua', 255)->default('');
            $t->dateTime('created_at');
            $t->dateTime('last_seen');
            $t->index('user_id', $this->index('pano_sessions', 'ix_user'));
        });

        $this->create('pano_passkeys', function (Blueprint $t) {
            $t->increments('id');
            $t->unsignedInteger('user_id');
            // Kimlik büyük-küçük harfe duyarlıdır; MySQL'de bunun için ikili karşılaştırma gerekir
            $credential = $t->string('cred_id', 255)->unique('uq_cred');
            if ($this->mysql()) {
                $credential->charset('ascii')->collation('ascii_bin');
            }
            $t->text('pubkey');
            $t->integer('alg');
            $t->unsignedBigInteger('sign_count')->default(0);
            $t->string('name', 80);
            $t->dateTime('created_at');
            $t->dateTime('last_used_at')->nullable();
            $t->index('user_id', $this->index('pano_passkeys', 'ix_user'));
        });

        // Çok eski (3.5 öncesi) bir kurulumdan geliniyorsa kullanıcı tablosunun sonradan eklenen sütunları eksik olabilir
        foreach ([
            'role' => fn (Blueprint $t) => $t->string('role', 16)->default('admin'),
            'totp_secret' => fn (Blueprint $t) => $t->string('totp_secret', 255)->nullable(),
            'totp_recovery' => fn (Blueprint $t) => $t->text('totp_recovery')->nullable(),
            'totp_last' => fn (Blueprint $t) => $t->bigInteger('totp_last')->nullable(),
            'wa_handle' => fn (Blueprint $t) => $t->char('wa_handle', 43)->charset('ascii')->nullable(),
        ] as $column => $add) {
            if (! Schema::hasColumn('pano_users', $column)) {
                Schema::table('pano_users', $add);
            }
        }

        // Her kurulumda bulunması gereken kayıtlar
        DB::table('pano_boards')->insertOrIgnore(['id' => 1, 'name' => 'Ana pano', 'rev' => 0]);
        DB::table('pano_docs')->insertOrIgnore(['id' => 1, 'title' => 'Oyun tasarım belgesi', 'rev' => 0]);
        DB::table('pano_docs')->insertOrIgnore(['id' => 2, 'title' => 'Görev tahtası', 'rev' => 0]);
    }

    public function down(): void
    {
        // Geri alınmaz: bu tablolar panelin bütün verisidir.
    }

    /**
     * MySQL'de dizin adları 3.x ile aynıdır (yeni ve yükseltilmiş kurulumların şeması birebir aynı olsun).
     * Dizin adlarının veritabanı genelinde tekil olması gereken sürücülerde (SQLite, testler) tablo adı öne eklenir.
     */
    private function index(string $table, string $name): string
    {
        return $this->mysql() ? $name : $table.'_'.$name;
    }

    private function mysql(): bool
    {
        return \in_array(DB::getDriverName(), ['mysql', 'mariadb'], true);
    }

    private function create(string $table, Closure $definition): void
    {
        if (! Schema::hasTable($table)) {
            Schema::create($table, $definition);
        }
    }
};
