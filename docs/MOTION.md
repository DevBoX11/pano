# Panel: hareket referansı

Kaynak: yüklü beceriler — `emil-design-eng` (süre, eğri, ne zaman animasyon), `apple-design` (yaylar, basıldığı an tepki, erişilebilirlik), `impeccable` (ürün ekranında hareket yalnız durumu anlatır). Tek kaynak `web/src/index.css` (`:root[data-evo]`) ve `web/src/lib/motion.ts`; eşitliği `lib/motion.test.ts` denetler. v4.29'dan beri yeni hâl varsayılan; `?evo=0` eski görünüm.

## Önce sor: animasyon olmalı mı?

| Ne sıklıkla görülür | Karar |
|---|---|
| Günde yüzlerce (klavye kısayolu, Ctrl+K paleti) | Animasyon yok |
| Günde onlarca (üzerine gelme, sekme/sayfa geçişi) | Çok kısa ya da yok |
| Ara sıra (menü, pencere, bildirim) | Standart |
| Nadir (önemli onay, ilk kullanım) | Küçük bir sevinç olabilir |

## Token'lar

| CSS | JS | Değer | Kullanım |
|---|---|---|---|
| `--dur-press` | `DUR.press` | 120 ms | düğmeye basma (`scale(.97)`, basıldığı an) |
| `--dur-tip` | `DUR.tip` | 140 ms | ipucu; ilkinden sonrakiler animasyonsuz |
| `--dur-menu-in` / `--dur-menu-out` | `DUR.menuIn` / `menuOut` | 180 / 140 ms | açılır menü, popover (tetikleyiciden) |
| `--dur-modal-in` / `--dur-modal-out` | `DUR.modalIn` / `modalOut` | 240 / 180 ms | pencere (ortadan, karartmalı) |
| `--dur-page` | `DUR.page` | 120 ms | sayfa: yalnız giriş solması, çıkış beklenmez |
| `--ease-out` | `EASE.out` | `cubic-bezier(.23,1,.32,1)` | giriş ve çıkış |
| `--ease-in-out` | `EASE.inOut` | `cubic-bezier(.77,0,.175,1)` | ekranda yer değiştirme |
| `--ease-drawer` | `EASE.drawer` | `cubic-bezier(.32,.72,0,1)` | çekmece, sayfa paneli |

Yaylar: `SPRING.ui` sıçramasız (0,35 s; varsayılan); `SPRING.momentum` hafif sıçramalı, yalnız fırlatma ve sürükle-bırakta. `tr(ad, reduce)` hareketi azaltılmışsa `{ duration: 0 }`.

## Katmanlar (başlık 5, uygulandı)

| Katman | Açılış | Kapanış |
|---|---|---|
| Menü, popover (`evo-menu-in/out`) | 180 ms, tetikleyiciden, ölçek .96 + 4 px bulanıktan net | 140 ms, ölçek .98 + solma |
| İpucu (`evo-tip-in/out`) | 140 ms ölçek .97 + solma; art arda açılan (`instant-open`) animasyonsuz | 100 ms solma |
| Pencere (`evo-modal-in/out`, `evo-scrim-in/out`) | 240 ms; karartma + 2 px arka plan bulanıklığı | içerik 140 ms, karartma 180 ms (içerik önce gider) |
| Yan panel (`evo-drawer-in/out`) | 240 ms, sağdan 24 px, çekmece eğrisi | 140 ms, sağa |
| Arama paleti | yok (klavyeyle sık açılır) | yok |

## Sayfa geçişi ve yükleme çizgisi (başlık 6, uygulandı)

| Parça | Davranış |
|---|---|
| Sayfa | Eski sayfa hemen gider (çıkış 0); yeni sayfa `DUR.page` (120 ms) yalnız solmayla gelir. Günde onlarca kez görüldüğü için kayma ve ölçek yok. |
| Yükleme çizgisi | Araç çubuğunun altında 2 px. Yalnız sayfa değişiminden sonraki 2 sn içinde başlayan ve 150 ms'yi aşan istekte görünür (hızlı geçişte hiç görünmez). Yüklenirken 2,4 s (`--dur-trickle`) `ease-out` ile %85'e yavaşça ilerler; bitince (100 ms bekleyip, zincir isteklerde geri küçülmeden) 120 ms'de tamamlanır, ardından 140 ms solar. Ekran okuyucuya "Sayfa yükleniyor" duyurulur. |
| Hareketi azalt | Çizgi ilerlemez, yalnız görünüp kaybolur. |

## Kurallar

1. Süre ve eğri token'dan; yeni sayı yazma. ease-in kullanma.
2. Yalnız `transform` ve `opacity` (renk için `background-color`/`color`).
3. Çıkış girişten kısa. Yayla yapılan hareket yarıda kesilebilir; CSS anahtar kareleri yalnız ara sıra açılan katmanlarda.
4. Üzerine gelme efektleri `@media (hover: hover)` arkasında.
5. Hareketi azalt: kayma ve ölçek yok, en çok 120 ms çapraz solma.
6. Bildirimler Sonner'ın kendi zamanlamasıyla kalır.
