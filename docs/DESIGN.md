# Panel: tasarım referansı

Kaynak: yüklü beceriler — `apple-design` (malzeme, derinlik, erişilebilirlik), `impeccable` (ürün ekranı kuralları, yapay görünüm yasakları), `emil-design-eng` (işçilik), `ui-ux-pro-max` (kullanılabilirlik). Hareket: `docs/MOTION.md`. v4.29'dan beri yeni hâl varsayılan (`<html data-evo>`); `?evo=0` eski görünüme döndürür (geri dönüş yolu, bir sürüm sonra kalkar: `plans/2026-11-26-liquid-glass-yayilim.md`).

## Değiştirilemezler

- Sayfa yerleşimleri ve grid; kenar çubuğu genişliği ve menü sırası; kartların konumu ve boyutu.
- Renk kimliği (`index.css` renk token'ları, `data-accent` paletleri, `.ambient`).
- Yazı tipi, boyutları (11.5 / 12.5 / 13 / 15 px) ve harf aralığı; bilgi yoğunluğu.
- İşlevler, sunucu, API, yetki; duyarlı davranış; açık/koyu tema.

## Malzeme

| Sınıf | Nerede | Kural |
|---|---|---|
| `mat-chrome` | kenar çubuğu | yapısal bölge: daha ağır ve koyu cam, içeriği ayırır |
| `mat-overlay` | menü, popover, pencere, palet | açık camın üstüne açık cam binmez: kalın, neredeyse opak |
| (kartlar) | içerik | cam değil; bugünkü opak yüzey kalır |

- Cam yalnız işlevsel (üstte yüzen katman); süs için değil.
- Mobilde bulanıklık yarıya iner; imleç ışığı kapanır.
- `prefers-reduced-transparency`: opak yüzey, bulanıklık yok. `prefers-contrast: more`: neredeyse opak cam ve belirgin çerçeve.

## Yapay görünüm yasakları (impeccable)

Gradyan yazı; süs camı; kutunun bir yanına renkli çizgi; sert kayık gölge; 12–16 px'ten büyük kart köşesi; emoji simge; kart içinde kart; başlık üstü küçük etiket; sürekli dekoratif hareket; gereksiz pencere (modal).

## Ürün ekranı (impeccable: operate)

Tanıdıklık bir özelliktir: standart denetimler, tutarlı düğme biçimi, her bileşende varsayılan / üzerine gelme / odak / basılı / devre dışı / yükleniyor / hata durumları. Vurgu rengi yalnız asıl eylem, seçim ve durum göstergesinde.

## Grafikler (başlık 7, uygulandı)

Kaynak becerileri:
- `dataviz`: işaret ölçüleri, renk doğrulama, tablo karşılığı.
- `ui-ux-pro-max`: halka en çok 6 dilim; çizgi grafikte 4'ten az nokta varsa sayı kartı.
- `impeccable`: veri değişince akarak dön.

Dosya `web/src/components/charts.tsx`; bütün sayfalar buradan çizer.

| Konu | Kural |
|---|---|
| Izgara ve eksen | Tek piksel, düz, `foreground / .07`; kesik çizgi yok |
| Çizgi | 2 px, yuvarlak uç; son değerde 2 px yüzey halkalı 8 px nokta |
| Alan dolgusu | Seri renginin ~%14'ünden saydama, sis gibi |
| Sütun | En çok 24 px; veri ucu 4 px yuvarlak, taban kare; yan yana sütunlar arasında 2 px |
| Yığın sütun | Dilimler arasında 2 px gerçek boşluk (çizgi değil); ipucu sırası görseldeki gibi yukarıdan aşağı |
| Halka | İnce (iç yarıçap %76), dilimler arasında boşluk, 4 px köşe; ortadaki büyük sayı orantılı rakamla |
| Gösterge | İz, dolgunun kendi renginin %16'sı |
| İpucu | `lg mat-overlay` camı; önce değer (13 px, kalın), sonra ad; çizgide kısa çizgi anahtarı, sütunda kare |
| Tablo karşılığı | Her çizgi ve sütun grafiğinin ekran okuyucuya görünür, ekranda görünmez tablosu (`DataTable`) |
| Hareket | İlk çizim animasyonsuz (sık açılan ekran); veri değişince 240 ms `--ease-out` ile akar; hareketi azaltınca yok; ipucu animasyonsuz |
| Gösterge (legend) | Çizgi grafikte kısa çizgi anahtarı (`<Legend line>`), sütun ve halkada kare |

Renkler `C` nesnesinden gelir; yeni tasarımda grafik için doğrulanmış tonlar kullanılır (`--chart-*`, `index.css`). Doğrulama `dataviz/scripts/validate_palette.js` ile yapıldı. Bulunan sorunlar ve çözümleri:

| Grafik | Sorun | Yeni renkler |
|---|---|---|
| Gelir / gider | Yeşil-pembe kırmızı-yeşil renk körlüğünde ayırt edilmiyordu (ΔE 2) | Gelir camgöbeği, gider pembe |
| Görev dağılımı | Sarı-yeşil karışıyordu (ΔE 3) | Yapılacak gri, yapılıyor mavi, bitti yeşil |
| Belge durumu | Sarı-yeşil ve mavi-mor karışıyordu | Boş gri, taslak mavi, incelemede camgöbeği, tamam yeşil |
| Gider dağılımı | Komşu dilimler karışıyordu | Sıra: pembe, mavi, turuncu, mor, camgöbeği, sarı, gri "Diğer" |
| Koyu tema | Yeşil, camgöbeği, turuncu ve sarı açıklık bandının dışındaydı | `--chart-*` ile koyulaştırıldı |
| Açık tema | Yeşil beyaz yüzeyde 3:1 kontrastın altındaydı | `--chart-success` %42 |

Gri "Diğer" dilimi bilerek gridir; ölçümün dışındadır. Boş halka (veri yok) daha da silik (`foreground / .06`), gri veri diliminden ayrışır.

## Giriş sayfası (başlık 8, uygulandı)

Karar: impeccable `concept-seed` (mod: operate; ağ kapalı olduğu için kısıtlı zar) üç yerleşim çıkardı. Kullanıcı "A: kenara yaslanan cam sayfa"yı seçti. Ürün tanımı `PRODUCT.md`. Dosyalar `core/resources/views/login.blade.php`, `css/login.css` (sondaki `:root[data-evo]` bloğu), `js/login.js`.

| Konu | Kural |
|---|---|
| Yerleşim | Göl fotoğrafı tam ekran; giriş sağda boydan boya cam sayfa: 452 px, kenarlardan 12 px, 16 px köşe. Karartma yok (apple-design §12: paralel panel) |
| Sayfa düzeni | Marka üstte, içerik dikeyde ortada, güvenlik satırı altta |
| Cam | `rgba(250,250,252,.88)` + `blur(40px) saturate(140%)`; koyu temada `rgba(30,30,32,.8)` ve fotoğraf akşama karartılır |
| Alanlar ve düğmeler | 40 px yükseklik, 10 px köşe; asıl düğme panelin mavisi (`hsl(211 100% 45%)`, iki temada da beyaz yazıyla 4,5:1), basınca `.97` |
| Yazı | Başlık Fredoka 28 px (-0,01em), açıklama 13 px, etiket 12,5 px; soluk metin açıkta `#6a6a6f`, koyuda `#98989d` (4,5:1) |
| Alt satır | Panelin adresi; kilit ve "Bağlantı şifreli" yalnız `https:` iken (doğru olmayan iddia yazılmaz) |
| Hareket | Tek an: sayfa 320 ms `cubic-bezier(.23,1,.32,1)` ile 16 px sağdan ve `.985` ölçekten gelir; `backdrop-filter` olan öğede `filter: blur` canlandırılmaz (Safari). Hâl değişimleri (giriş ↔ şifremi unuttum) animasyonsuz |
| Telefon (< 900 px) | Alttan açılan sayfa (üst köşeler 16 px, güvenli alan payı), fotoğraf sayfanın üstündeki alana sığar; alanlar 44 px ve 16 px yazı (iPhone yakınlaştırmasın) |
| Erişilebilirlik | Hareketi azalt: yalnız 200 ms solma, basma ölçeği yok. Saydamlığı azalt: opak sayfa. Kontrast artır: tam opak ve siyah/beyaz çerçeve. Seçim ve imleç rengi paletten |

Kurulum sayfası (`install.blade.php`, `css/install.css`) aynı dilde: sağda cam sayfa (560 px; telefonda üstten 18 dvh boşlukla alttan sayfa), içerideki kartlar ince çizgiyle ayrılan bölümler (kart içinde kart yok), sunucu kontrolü işaretleri çizilmiş SVG (Unicode simge yok). CSP bu sayfada satır içi betiğe izin vermediği için bayrak sunucuda okunur: `?evo=0` değilse `<html data-evo>`.

## Finans: kurumsal banka görünümü (başlık 9, uygulandı)

Tasarım `docs/superpowers/specs/2026-11-26-finans-banka-design.md`; impeccable `concept-seed` ile 7 yerleşim, kullanıcı "Komuta merkezi"ni seçti. Kod `web/src/finance/bank.tsx`, hesaplar `finance/model.ts` (`groupByDay`, `runningBalances`, `cashTrend`, `steps`, `instructionGroups`, `movement`). Sunucu değişmedi.

| Konu | Kural |
|---|---|
| İmza | Tek koyu yüzey: lacivert "Toplam nakit" kartı (`#0b1f3a`, koyu temada `#10284a`), 30 günlük nakit çizgisi `#5ac8fa` |
| Renk | Gelir yeşil (`success-fg`), gider nötr (kırmızı değil: gider hata değildir), aktarım soluk; durum yalnız nokta + metinle |
| Para | Gerçek eksi (−), sağa hizalı `tabular-nums`; büyük tek sayılarda orantılı rakam (dataviz) |
| Ekstre | Gerçek tablo, gün = satır grubu (`th scope=rowgroup`, yapışkan); iki satır: açıklama / hesap · ödeme hesabı · kişi · döviz; sağda tutar / bakiye ya da durum |
| Adımlar | Talimat → Ödendi → Onay (onay kaydı kilitler, bu yüzden en sonda; kullanıcı kararı) |
| Talimat eylemleri | Önemli işlem: `Button onAction` (başlık 4 onay animasyonu); satır 1,1 sn sonra liste yenilenince çıkar |
| Süzgeç | Görevler ile aynı çip dili (`components/ui/filter.ts`); menüler `MenuRadioItem`; seçililer × ile kalkan hap |
| Telefon | Hesap kartları yana kayar; ekstrede seçim kutusu gizli; süzgeç çubuğu yana kayar |
| Hareket | Sekme geçişi ve süzgeçte animasyon yok (sık kullanılan ekran); hesap kartına basınca `.98` |
| İstisna | Raporlar'daki "Aylık gelir ve gider" grafiğinde gider pembe kalır: grafik serileri kimlik rengidir ve renk körlüğü ölçümünden geçmiş çift (camgöbeği/pembe, başlık 7); ekstredeki "gider nötr" kuralı tutar metni içindir |
| Belge ve onay | Belgesi olmayan kayıtta "Onayla" yerine "Önce belge ekle": onay kaydı kilitler, kilitli kayda belge eklenemez |
| Vurgu | Satır eylemleri ikincil düğme; mavi yalnız araç çubuğundaki "Ödeme talimatı" |

