<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * 4.28: Yapay zekâ bağlantısı (OAuth 2.1 + MCP).
 * İstemciler (Claude, ChatGPT…), kişinin verdiği izinler (proje + modül yetkileri) ve belirteçler.
 * Belirteç ve kodların yalnızca SHA-256 özeti saklanır.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('pano_oauth_clients')) {
            Schema::create('pano_oauth_clients', function (Blueprint $t) {
                $t->id();
                $t->string('client_id', 191)->unique();
                $t->string('name', 120);
                $t->text('redirect_uris');
                $t->string('kind', 8); // dcr | cimd
                $t->dateTime('created_at');
                $t->dateTime('fetched_at')->nullable();
            });
        }
        if (! Schema::hasTable('pano_ai_grants')) {
            Schema::create('pano_ai_grants', function (Blueprint $t) {
                $t->id();
                $t->unsignedBigInteger('project_id')->index();
                $t->unsignedBigInteger('user_id')->index();
                $t->string('client_id', 191);
                $t->string('client_name', 120);
                $t->text('perms');
                $t->boolean('owner_actions')->default(false);
                $t->dateTime('created_at');
                $t->dateTime('last_used_at')->nullable();
                $t->dateTime('revoked_at')->nullable();
            });
        }
        if (! Schema::hasTable('pano_oauth_codes')) {
            Schema::create('pano_oauth_codes', function (Blueprint $t) {
                $t->id();
                $t->char('hash', 64)->unique();
                $t->unsignedBigInteger('grant_id');
                $t->string('challenge', 128);
                $t->string('redirect_uri', 500);
                $t->string('resource', 500)->nullable();
                $t->dateTime('expires_at');
                $t->dateTime('used_at')->nullable();
            });
        }
        if (! Schema::hasTable('pano_oauth_tokens')) {
            Schema::create('pano_oauth_tokens', function (Blueprint $t) {
                $t->id();
                $t->char('hash', 64)->unique();
                $t->unsignedBigInteger('grant_id')->index();
                $t->string('kind', 8); // access | refresh
                $t->char('family', 32)->index();
                $t->dateTime('expires_at');
                $t->dateTime('used_at')->nullable();
                $t->dateTime('revoked_at')->nullable();
            });
        }
    }

    public function down(): void
    {
        foreach (['pano_oauth_tokens', 'pano_oauth_codes', 'pano_ai_grants', 'pano_oauth_clients'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
