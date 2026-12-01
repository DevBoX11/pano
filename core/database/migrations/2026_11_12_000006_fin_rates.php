<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** 4.12: TCMB kurları kalıcı saklanır; bir bülten bir kez indirilir. */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('pano_fin_rates')) {
            Schema::create('pano_fin_rates', function (Blueprint $t) {
                $t->id();
                $t->date('date');                 // TCMB bülten tarihi
                $t->string('currency', 3);
                $t->decimal('forex_buying', 16, 6);
                $t->decimal('forex_selling', 16, 6);
                $t->decimal('banknote_buying', 16, 6)->nullable();
                $t->decimal('banknote_selling', 16, 6)->nullable();
                $t->string('bulletin', 20)->nullable(); // bülten numarası (2026/158)
                $t->dateTime('fetched_at')->nullable();
                $t->unique(['date', 'currency']);
            });
        }
    }

    public function down(): void {}
};
