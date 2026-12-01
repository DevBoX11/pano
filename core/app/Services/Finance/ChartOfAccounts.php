<?php

declare(strict_types=1);

namespace App\Services\Finance;

/**
 * Başlangıç hesap planı: Tekdüzen Hesap Planı'nın bir oyun stüdyosuna yetecek kadarı.
 * Kodlar standarttır (100 Kasa, 102 Bankalar, 770 Genel yönetim giderleri…); alt hesaplar (770.01) stüdyoya özeldir.
 * Bunlar başlangıç önerisidir; hesaplar panelden yeniden adlandırılabilir, kapatılabilir, yenileri eklenebilir.
 */
final class ChartOfAccounts
{
    public const TYPES = ['asset', 'liability', 'equity', 'income', 'expense'];

    /** Ödeme ve tahsilat yapılabilen hesap türleri (kasa, banka, kredi kartı…). */
    public const MONEY_TYPES = ['asset', 'liability'];

    /** Bekleyen (henüz ödenmemiş) kayıtların karşı hesapları. */
    public const PAYABLE = '320';

    public const RECEIVABLE = '120';

    public const VAT_IN = '191';

    public const VAT_OUT = '391';

    public const TAX_PAYABLE = '360';

    public const FX_GAIN = '646';

    public const FX_LOSS = '656';

    /** Gider kaydında seçilebilen duran varlık grupları: 25 Maddi (255 Demirbaşlar), 26 Maddi olmayan (260 Haklar). */
    public const CAPEX_PREFIXES = ['25', '26'];

    public static function isCapex(string $code, string $type): bool
    {
        return $type === 'asset' && \in_array(substr($code, 0, 2), self::CAPEX_PREFIXES, true);
    }

    /** @var list<array{0: string, 1: string, 2: string, 3: string, 4?: string}> [kod, ad, tür, simge, not] */
    public const DEFAULTS = [
        ['100', 'Kasa', 'asset', 'cash'],
        ['102', 'Bankalar', 'asset', 'bank'],
        ['102.01', 'Ana banka hesabı', 'asset', 'bank'],
        ['108', 'Diğer hazır değerler', 'asset', 'wallet', 'PayPal, Wise, Payoneer gibi ödeme hesapları'],
        ['120', 'Alıcılar', 'asset', 'handshake', 'Tahsil edilmemiş gelirler'],
        ['127', 'Diğer ticari alacaklar', 'asset', 'storefront'],
        ['127.01', 'Mağaza alacakları', 'asset', 'storefront', 'App Store, Google Play, Steam: satıştan doğan, ödemesi bekleyen tutarlar'],
        ['136', 'Diğer çeşitli alacaklar', 'asset', 'storefront', 'Ticari olmayan alacaklar (verilen borçlar, depozitolar…)'],
        ['191', 'İndirilecek KDV', 'asset', 'receipt'],
        ['255', 'Demirbaşlar', 'asset', 'desktop', 'Bilgisayar, tablet, test cihazları'],
        ['260', 'Haklar', 'asset', 'book', 'Süresiz yazılım ve asset lisansları, marka, alan adı gibi haklar'],
        ['300', 'Banka kredileri', 'liability', 'bank'],
        ['309', 'Diğer mali borçlar', 'liability', 'card'],
        ['309.01', 'Kredi kartı', 'liability', 'card'],
        ['320', 'Satıcılar', 'liability', 'truck', 'Ödenmemiş giderler'],
        ['335', 'Personele borçlar', 'liability', 'users'],
        ['360', 'Ödenecek vergi ve fonlar', 'liability', 'scales'],
        ['391', 'Hesaplanan KDV', 'liability', 'receipt'],
        ['500', 'Sermaye', 'equity', 'piggy'],
        ['600', 'Yurt içi satışlar', 'income', 'cart'],
        ['601', 'Yurt dışı satışlar', 'income', 'globe'],
        ['601.01', 'Oyun satışları', 'income', 'gamepad', 'Steam, App Store, Google Play satışları'],
        ['601.02', 'Oyun içi satın almalar', 'income', 'gem', 'Uygulama içi satın alma (IAP)'],
        ['601.03', 'Reklam gelirleri', 'income', 'megaphone'],
        ['602', 'Diğer gelirler', 'income', 'coins', 'Sübvansiyonlar, vergi iadeleri ve primler'],
        ['602.01', 'Hibe ve teşvikler', 'income', 'gift', 'KOSGEB, TÜBİTAK gibi sermaye niteliği taşımayan destekler. Sponsorluk geliri bir hizmet satışıdır: 600/601'],
        ['646', 'Kambiyo kârları', 'income', 'exchange'],
        ['649', 'Diğer olağan gelir ve kârlar', 'income', 'coins', 'Başka hesaba girmeyen olağan gelirler'],
        ['656', 'Kambiyo zararları', 'expense', 'exchange'],
        ['750', 'Araştırma ve geliştirme giderleri', 'expense', 'flask', 'Oyunun geliştirilmesi için yapılan harcamalar'],
        ['750.01', 'Yapay zekâ hizmetleri', 'expense', 'sparkle', 'ChatGPT, Claude, Midjourney gibi abonelik ve API harcamaları'],
        ['750.02', 'Asset ve lisanslar', 'expense', 'cube', 'Unity Asset Store, ses, font, model lisansları'],
        ['750.03', 'Dış hizmet ve freelance', 'expense', 'user', 'Çizer, müzisyen, seslendirme'],
        ['750.04', 'Yazılım ve abonelikler', 'expense', 'code', 'Unity, Adobe, GitHub gibi araçlar'],
        ['760', 'Pazarlama, satış ve dağıtım giderleri', 'expense', 'megaphone'],
        ['760.01', 'Reklam ve tanıtım', 'expense', 'megaphone'],
        ['760.02', 'Mağaza komisyonları', 'expense', 'storefront', 'Mağazaların satıştan aldığı pay'],
        ['770', 'Genel yönetim giderleri', 'expense', 'buildings'],
        ['770.01', 'Sunucu ve barındırma', 'expense', 'server', 'Hostinger, alan adı, bulut'],
        ['770.02', 'Banka ve ödeme masrafları', 'expense', 'bank'],
        ['770.03', 'Muhasebe ve hukuk', 'expense', 'scales'],
        ['770.04', 'Küçük ekipman', 'expense', 'desktop'],
    ];

    /** Hesap kodu biçimi: üç hane, isteğe bağlı nokta ile ayrılmış alt düzeyler (770, 770.01, 770.01.001). */
    public static function validCode(string $code): bool
    {
        return preg_match('/^\d{3}(\.\d{2,3}){0,2}$/', $code) === 1;
    }

    /** Üst hesap kodu: 770.01 → 770; ana hesapta null. */
    public static function parent(string $code): ?string
    {
        $i = strrpos($code, '.');

        return $i === false ? null : substr($code, 0, $i);
    }
}
