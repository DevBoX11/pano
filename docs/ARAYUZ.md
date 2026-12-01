# Arayüz haritası: ne nerede

Panelin ekranındaki her parçanın hangi dosyada olduğu. **Her arayüz değişikliğinde bu dosya aynı committe güncellenir** (CLAUDE.md kuralı). Yollar `web/src/` altındadır. Tasarım kuralları: `docs/DESIGN.md`; hareket kuralları: `docs/MOTION.md`.

Son güncelleme: 2026-12-01 (açık kaynak: panel adı, baş harf logosu, Oyun testleri sayfası; Unity ve Journal kaldırıldı).

## Yeni tasarım bayrağı

- v4.29'dan beri yeni tasarım varsayılan. `?evo=0` eski görünüme döndürür ve tarayıcıda hatırlanır; `?evo=1` yeniden açar. Kod: `lib/motion.ts` `initEvo()`, `main.tsx`; giriş sayfasında şablonun başındaki betik, kurulumda sunucu.
- CSS'te `:root[data-evo]` seçicileri ve Tailwind `evo:` varyantı (`tailwind.config.js`). `?evo=0` iken eski görünüm birebir. E2E testleri varsayılan (yeni) görünümde koşar; sekmeler için `e2e/helpers.ts` `pickTab` (taşan sekmeler "Diğer" menüsünde).
- Testler: `web/e2e/evo.spec.ts`, `lib/motion.test.ts`.

## Pencere kabuğu (her sayfada)

| Parça | Dosya | Not |
|---|---|---|
| Kenar çubuğu (masaüstü) | `components/layout.tsx` `Sidebar`, `NavList`, `ProjectSwitcher`, `SidebarFoot`; marka `components/brand.tsx` `AppMark` (panel adının baş harfi) + `APP_NAME` (`lib/api.ts`) | evo: yüzen cam ada, renkli simge kutucukları |
| Menü öğeleri ve sırası | `components/layout.tsx` `NAV` (eski), `NAV_EVO` + `EVO_GROUPS` + `EVO_TONE` (yeni) | yeni sıra: Genel bakış · Üretim (Görevler, Oyun testleri, Tasarım belgesi, Pano) · İşletme · Ayarlar · Yönetim · Bilgi |
| Seçim hapı (kayan) | `components/ui/pill.tsx` + `lib/usePill.ts` | evo: sıçramasız yay |
| Simge kutucuğu renkleri | `components/icon-tile.tsx` `TONE_BG` | |
| Araç çubuğu (üst) | `components/layout.tsx` `Toolbar` | sayfa başlığı ve eylemleri `data-slot="title"` / `"actions"` yuvalarına gelir; evo: yüzen ada, başlıkta kenar çubuğuyla aynı renkli kutucuk, kapsül arama |
| Kabuk adaları ve boşlukları | `index.css` `.shell-island`, `App.tsx` (`evo:lg:gap-2 evo:lg:p-2`) | evo: üç ada eşit 8 px boşlukla hizalı |
| Sayfa başlığı | `components/layout.tsx` `PageHeader` | masaüstünde araç çubuğuna taşınır |
| Durum çubuğu (alt) | `components/layout.tsx` `StatusBar` (evo: yüzen ada; sayfa bir şey yazmazsa proje, kullanıcı, bağlantı; sürüm sağda); sayfalar `components/shell.tsx` `<Status>` ile yazar | kayıt noktası: `components/SaveDot.tsx` |
| Telefon: sekme çubuğu, menü çekmecesi, üst haplar | `components/layout.tsx` `TabBar`, `MobileNav`, mobil başlık | |
| Bildirimler (zil), tema, hesap menüsü | `components/layout.tsx` `Notifications`, `ThemeMenu`, `AccountMenu` | |
| Arama paleti (Ctrl+K) | `App.tsx` `CommandPalette` (`cmdk`) | |
| Sayfa geçişi | `App.tsx` (`AnimatePresence`) | evo: eski sayfa beklenmeden gider, yeni sayfa 120 ms solarak gelir (kayma, ölçek yok) |
| Yükleme çizgisi | `components/layout.tsx` `TopLoader` (araç çubuğunun alt kenarı), `lib/netload.ts` (istek izleme; `api.ts` ve `router.ts` besler), `index.css` `.top-loader` | evo: yalnız sayfa değişiminden sonra başlayan istek 150 ms'yi aşarsa görünür; arka plan istekleri göstermez |
| Bildirim balonları | `main.tsx` `Toaster` (Sonner) | |

## Ortak bileşenler

| Bileşen | Dosya |
|---|---|
| Düğme (`onAction` + `done` + `onFail`: önemli işlemde meşgul → yeşil tik onayı / hata sarsılması; evo: basınca .97) | `components/ui/button.tsx`; CSS `index.css` `.btn-act*`. Bağlı yerler: şifre değiştirme ve e-posta (Hesabım), SMTP kaydet/deneme (Sistem), yapay zekâ anahtarları, Finans kayıt/onay/onay kaldırma, ekibe üye ekleme, rapor anahtarı oluşturma |
| Menü, popover, ipucu (evo: `mat-overlay`, `evo-menu-*`, `evo-tip-*`) | `components/ui/menu.tsx` |
| Pencere ve yan panel (evo: `evo-modal-*`, `evo-scrim-*`, `evo-drawer-*`) | `components/ui/dialog.tsx`; animasyonlar `tailwind.config.js` |
| Onay penceresi | `components/confirm.tsx` |
| Kart (evo: başlık 15 px + açıklama altında), rozet (evo: birincil ton hafif), not, ilerleme, iskelet, bölümlü seçici (`Segmented`), boş durum (`Empty`: `steps`, `action`; evo: ortada) | `components/ui/misc.tsx` |
| Görünüm sekmeleri (`ViewTabs`; `extra` sayaç, `compact`: etkin + 2 sekme adıyla, kalanlar "Diğer" menüsünde), yan liste (`RailGroup`, `RailItem`) | `components/workspace.tsx` |
| Sekme denetimi ortak görünümü (cam zemin, yaylı beyaz başparmak; Segmented + ViewTabs) | `components/ui/segment.ts` |
| Süzgeç çipi, seçili öğe tonu, arama kutusu (ortak sınıflar) | `components/ui/filter.ts` (`chip`, `selected`, `SEARCH`) |
| Açık/kapalı anahtarı | `components/ui/switch.tsx` (Hesabım → Güvenlik uyarıları) |
| Simge geçişi (evo'da Phosphor) | `components/ui/evo-icon.tsx` |
| Başlıktaki "Yenile" (evo'da yalnız simge) | `components/ui/refresh.tsx` (Kayıtlar, Sistem) |
| Ayar akordeonu (evo: grup başlığı belirgin, dipnot kartın içinde; `SettingsRow` `action` satırdaki eylem, `alert` uyarı tonu, nötr simge kutusu) | `components/ui/settings.tsx` |
| Yardım penceresi (7 konu + arama: Görevler, Tasarım belgesi, Ekip ve yetkiler, Yedek, Kısayollar, Rapor aracı, Claude/ChatGPT) | `components/HelpDialog.tsx` (`useHelp`, `HelpLink` "Nasıl?", `HELP_TOPICS`); hesap menüsünde "Yardım", Ctrl+K'da "Yardım: …", `SettingsGroup` `help` |
| Grafikler | `components/charts.tsx` (Recharts; evo kuralları `docs/DESIGN.md` "Grafikler", grafik tonları `index.css` `--chart-*`) |
| Gösterge şeridi | `MetricStrip` / `Metric` (Kullanıcılar); Finans'ta ayrı kopya `Kpi` |

## Sayfalar

| Sayfa (rota) | Dosya | Sayfa içi menüler |
|---|---|---|
| Genel bakış (`genel`) | `views/OverviewView.tsx` (evo: `EvoHero` durum satırı + sıradaki işler, `WeekSummary` "Bu hafta" tek satır özet, `WeekCard` "Son olaylar", belge grafiği ortası tamam/toplam bölüm; az veride hız kartı yerine kilometre taşları) | başlık yok (kendi karşılama kartı); kart başlığında "Tümü →" bağlantıları |
| Görevler (`gorevler`) | `views/TasksView.tsx`, `tasks/*` (evo: `EvoFilterBar` tek "Süz" menüsü, öncelik rozeti, `WeekStatus` durum çubuğunda) | görünüm sekmeleri `ViewTabs` "Görev görünümü" (Bugün, Tahta, Liste, Takvim, Zaman çizelgesi, Kapsam, İlerleme; evo'da geniş ekranda araç çubuğunda, simge kipinde), kilometre taşı çipleri, filtre çubuğu `tasks/parts.tsx`, zaman çizelgesi Gün/Hafta/Ay `tasks/Timeline.tsx` |
| Tasarım belgesi (`belge`) | `views/DocView.tsx` (`MdPre`), `gdd/*` (`RichEditor` `EVO_CODE`), diyagram `components/Mermaid.tsx` (önbellek, 8 s zaman aşımı, "Kodu göster") | bölüm sekmeleri (`ViewTabs`), bölüm listesi (yan), düzenleyici araç çubuğu, Ekonomi tablo sekmeleri `gdd/Economy.tsx` |
| Pano (`pano`) | `board/BoardScreen.tsx` (evo: `EvoTopBar` yazılı Ara/Süz/Paylaş + ⋯; `EvoShelf` Seç/Kalem · Ekle ▾ · Geri al/Yinele · Düzenle/Sil), `board/tools.tsx` | başlık yok; yol, sağ üst simge çubuğu, alt araç rafı, yakınlaştırma, hizalama/kalem çubukları |
| Oyun testleri (`testler`) | `tasks/PlaytestsView.tsx`, `tasks/Playtests.tsx` (veri görev belgesinde `tests`) | oturum listesi, "Yeni oturum", oturum ayrıntısı (notlar, puan, "Görsel ekle" bilgisayardan yükler, notları hata/göreve dönüştür) |
| Raporlar (`raporlar`) | `reports/ReportsView.tsx` | sekmeler (Günlük raporlar, Onaylı değişiklikler) |
| Finans (`finans`) | `finance/FinanceView.tsx`, `finance/*`; evo banka görünümü `finance/bank.tsx` (`CashHero`, `AccountCards`, `Statement`, `InstructionsRail`, `InstructionsPanel`, `FilterBar`, `SummaryStrip`) ve `FinanceView` içindeki `AccountantPack` | eski: sekmeler (Kayıtlar, Hesap planı, Özet ve mizan), gösterge şeridi `Kpi`, tablo araç çubuğu, filtre rayı / filtre paneli. evo: sekmeler Genel (toplam nakit + hesap kartları + son 30 gün ekstresi + talimatlar sütunu + TCMB kuru), Hareketler (süzgeç çubuğu, özet şeridi, günlere gruplu iki satırlı ekstre, tek hesapta bakiye, toplu seçim, sağda ayrıntı paneli), Talimatlar (ödeme bekleyen · onay bekleyen · belgesi eksik; adımlar Talimat → Ödendi → Onay), Hesap planı, Raporlar (Muhasebeci paketi + grafikler + mizan); araç çubuğu Tahsilat, Aktarım, Ödeme talimatı |
| Proje ayarları (`proje`) | `views/ProjectView.tsx` (evo: başlıkta proje adı ve özet, tek kişilik ekipte yetki tablosu gizli, alan `fmtUsage` biçiminde) | ayar akordeonu (Proje, Ekip, Veri, Yapay zekâ, Program erişimi) |
| Hesabım ve güvenlik (`hesap`) | `views/AccountView.tsx` | başlık yok (profil başlığı); ayar akordeonu |
| Kullanıcılar (`kullanicilar`) | `views/UsersView.tsx` | "Kullanıcı ekle", rol şeridi, kart içi arama |
| Projeler (`projeler`) | `views/ProjectsView.tsx` (`fmtUsage`: alan biçimi "2,00 GB") | "Proje aç", satır menüsü |
| Sistem ve güncelleme (`sistem`) | `views/SystemView.tsx` | "Yenile", ayar akordeonu (Panel → Panel adı `AppNameForm`; Güncelleme; Güvenlik ve e-posta; Veri ve sunucu) |
| Kayıtlar (`kayitlar`) | `views/LogsView.tsx` (evo: `LogTable` sıkı günlük tablosu, tekrarlar ×n) | PDF, Yenile (`RefreshButton`); filtre (Tümü, Giriş, Değişiklik, Uyarı) + kapsül arama |
| Yol haritası (`yol-haritasi`) | `views/RoadmapView.tsx` (evo: geçmiş sürümler katlanır satırlar), `src/roadmap.json` | filtre (Tümü, Planlanan, Tamamlanan), PDF |
| Giriş, kurulum, şifre | sunucu tarafı: `core/resources/views/login.blade.php`, `css/login.css`, `js/login.js` (hâller: giriş, ilk hesap, iki adımlı kod, şifremi unuttum, yeni şifre, geçiş anahtarı); kurulum `install.blade.php` + `css/install.css`; görseller `src/assets/login` | evo: sağda boydan boya cam sayfa (telefonda alttan sayfa), sol altta fotoğraf altyazısı, altta adres ve (yalnız https'te) "Bağlantı şifreli"; bayrak şablonun başındaki betikle (panelle aynı kayıt). Kurulum sayfası aynı cam sayfa; geri dönüş `?evo=0` sunucuda okunur |

## Tasarım sistemi dosyaları

| Ne | Dosya |
|---|---|
| Renkler, cam (`.lg`), yeni malzemeler (`mat-chrome`, `mat-overlay`), erişilebilirlik yedekleri | `index.css` |
| Hareket token'ları (süre, eğri, yay), bayrak | `lib/motion.ts` (+ `index.css` `:root[data-evo]`) |
| Tailwind animasyonları ve `evo:` varyantı | `tailwind.config.js` |
