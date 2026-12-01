# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Küçük bir oyun stüdyosunun sahibi ve ekibi (birkaç kişi). Her gün panele girip görev, tasarım belgesi, pano, oyun testi, finans ve rapor işlerini yürütürler. Bilgisayar ve telefon eşit sıklıkta kullanılır. Ara sıra davet bağlantısıyla gelen yeni ekip üyesi ya da paylaşım bağlantısı açan bir kişi de giriş ekranını görür.

## Product Purpose
Stüdyonun tek iç paneli (adını kuran kişi belirler): oyun tasarım belgesi, görev tahtası ve kilometre taşları, pano kartları, oyun testleri, finans defteri, raporlar ve yapay zekâ (MCP) erişimi tek yerde. Başarı: ekip işini bölünmeden, güvenle ve hızlıca yapar.

## Positioning
Stüdyonun kendi sunucusunda (paylaşımlı barındırma ya da VPS) çalışan, açık kaynak (MIT), çok kullanıcılı ve proje ayrımlı bir panel; hazır bir SaaS değil. Güvenlik katmanları (iki adımlı doğrulama, geçiş anahtarı, robot doğrulaması, yeniden doğrulama) ürünün parçası.

## Operating Context
Günlük iş aracı; oturum açma günde bir-birkaç kez. Giriş ekranının hâlleri: giriş, ilk hesap kurulumu, iki adımlı kod, şifremi unuttum, yeni şifre (e-postadaki bağlantıyla), geçiş anahtarıyla giriş, geçersiz paylaşım bağlantısı. Kurulum sayfası (`install.php`) sunucuya ilk yüklemede bir kez görülür.

## Capabilities and Constraints
- Sunucu: Laravel 13, PHP 8.3; giriş sayfası sunucuda üretilir (`core/resources/views/login.blade.php`, `css/login.css`, `js/login.js`), React uygulamasından bağımsızdır.
- CSP sıkıdır: satır içi betik ve stil yalnız nonce ile; dış kaynak yok. CSP gevşetilmez.
- Yeni bağımlılık eklenmez; ücretli varlık ve ticari kod kopyalanmaz.
- Arayüz dili Türkçe, sade.
- Yazı tipleri değişmez: Figtree (metin), Fredoka (marka ve başlıklar), sunucu kendi barındırır.

## Brand Commitments
- Ad: kurulumda belirlenir (`app_name`); logo adın baş harfiyle turuncu kutucuk (`#FA5D35`).
- Tasarım dili: Apple ruhunda Liquid Glass; radikal ama özüne sadık.
- Giriş sayfasındaki göl fotoğrafı (`src/assets/login/gol.webp`) değiştirilebilir.

## Evidence on Hand
Gerçek ürün metinleri `login.js` `TEXT` sözlüğünde. Müşteri, referans, sayı ya da iddia yok; uydurulmaz.

## Product Principles
1. Güven sessizdir: güvenlik adımları açık ve sakin anlatılır, korkutmaz.
2. Hız: günlük giriş birkaç saniye sürer; hiçbir süs beklemeye yol açmaz.
3. Tek dil: giriş ekranı panelin devamı gibi görünür; içerideki tasarım sistemiyle aynı malzeme ve hareket.
4. Telefonda da eksiksiz: telefon bilgisayar kadar önemlidir.

## Accessibility & Inclusion
WCAG AA kontrast, klavye ile tam kullanım, ekran okuyucu duyuruları (hata ve durum), hareketi ve saydamlığı azaltma tercihlerine uyum.
