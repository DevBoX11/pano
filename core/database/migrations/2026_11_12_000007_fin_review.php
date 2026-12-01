<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * 4.14: Tekdüzen Hesap Planı'na göre düzeltmeler.
 * - Mağaza alacakları satıştan doğar: 136 (diğer çeşitli alacaklar) yerine 127 Diğer Ticari Alacaklar.
 * - 602 yalnızca sübvansiyon, vergi iadesi ve primler içindir: 602.01 "Hibe ve teşvikler" olur; 649 eklenir.
 * - Demirbaş ve hak alımı için 260 Haklar eklenir.
 * - Kayıtlara KDV türü (fiyata dahil / sorumlu sıfatıyla) ve bankadan gerçekten çıkan TL tutarı eklenir.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pano_fin_entries', function (Blueprint $t) {
            if (! Schema::hasColumn('pano_fin_entries', 'vat_mode')) {
                $t->string('vat_mode', 10)->default('included');
            }
            if (! Schema::hasColumn('pano_fin_entries', 'paid_try')) {
                $t->decimal('paid_try', 16, 2)->nullable(); // bankadan çıkan/giren gerçek TL; kur farkı 646/656'ya
            }
        });

        $add = [
            ['127', 'Diğer ticari alacaklar', 'asset', 'storefront', null],
            ['127.01', 'Mağaza alacakları', 'asset', 'storefront', 'App Store, Google Play, Steam: satıştan doğan, ödemesi bekleyen tutarlar'],
            ['260', 'Haklar', 'asset', 'book', 'Süresiz yazılım ve asset lisansları, marka, alan adı gibi haklar'],
            ['649', 'Diğer olağan gelir ve kârlar', 'income', 'coins', 'Başka hesaba girmeyen olağan gelirler'],
        ];
        foreach ($add as [$code, $name, $type, $icon, $note]) {
            if (! DB::table('pano_fin_accounts')->where('code', $code)->exists()) {
                DB::table('pano_fin_accounts')->insert(['code' => $code, 'name' => $name, 'type' => $type, 'icon' => $icon, 'note' => $note, 'active' => true, 'system' => true]);
            }
        }
        DB::table('pano_fin_accounts')->where('code', '602.01')->where('name', 'Sponsorluk ve hibe')
            ->update(['name' => 'Hibe ve teşvikler', 'note' => 'KOSGEB, TÜBİTAK gibi sermaye niteliği taşımayan destekler. Sponsorluk geliri bir hizmet satışıdır: 600/601']);
        DB::table('pano_fin_accounts')->where('code', '602')->whereNull('note')
            ->update(['note' => 'Sübvansiyonlar, vergi iadeleri ve primler']);

        // 136.01 hiç kullanılmadıysa kaldırılır; kullanıldıysa geçmiş kayıtlar bozulmasın diye kapatılır
        $used = DB::table('pano_fin_entries')->where('account_code', '136.01')->orWhere('pay_code', '136.01')->exists()
            || DB::table('pano_fin_lines')->where('account_code', '136.01')->exists();
        if ($used) {
            DB::table('pano_fin_accounts')->where('code', '136.01')->update(['active' => false, 'note' => 'Kapatıldı: mağaza alacakları için 127.01 kullanın']);
        } else {
            DB::table('pano_fin_accounts')->where('code', '136.01')->delete();
        }
    }

    public function down(): void {}
};
