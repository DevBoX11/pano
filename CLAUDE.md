# Panel: çalışma haritası

Bu dosya Claude içindir: bir işe başlamadan önce burada ilgili satıra bak, **yalnızca o satırda adı geçen dosyaları aç**. Bütün depoyu tarama.
Yapıyı değiştiren her işten sonra (yeni modül, dosya, tablo, uç, komut) bu dosyayı aynı committe güncelle.
Arayüzdeki her değişiklikte `docs/ARAYUZ.md`'yi (ekranda ne nerede) aynı committe güncelle.

## Kurallar

- Panel, belgeler ve commit mesajları **Türkçe**, sade dille.
- Sırları (şifre, token, API anahtarı, rapor anahtarı) sohbette isteme, yazma, kabul etme. Sırlar panele, sunucuya ya da GitHub'a girilir.
- CSP'yi gevşetme. Ticari kod ya da varlık kopyalama. Engelli siteleri aşmaya çalışma.
- Arayüz işlerinde: mevcut işlevleri, API'yi ve arka ucu bozma; gereksiz bağımlılık ekleme; her aşamayı test et ve onay bekle.
- Büyük işler önce tasarım belgesiyle (`docs/superpowers/specs/`) onaylanır.
- **Arayüz ve tasarım işlerinde yüklü becerileri her adımda açıkça kullan**: hareket için `emil-design-eng`, `apple-design`, `motion`; görünüm ve denetim için `impeccable` (`reference/*.md`: critique, polish, animate, craft-floor; program onaylı) ve `ui-ux-pro-max` (arama). Ajanlara verilen görevlere hangi becerinin hangi dosyasının okunacağını yaz. Her başlık bittikten sonra beceriyle denetle ve sonucu kullanıcıya göster.

## Yığın

- Sunucu: Laravel 13, PHP 8.3, `core/`.
- Arayüz: React 18, TypeScript, Tailwind, `web/`. Derleme tek `ui.js` üretir.
- Tek giriş noktası `api.php?action=AD`. Eylem tablosu `core/routes/actions.php`; dağıtıcı `core/app/Http/Controllers/ApiDispatcher.php`.
- Kurulum: PHP 8.3 + MySQL/MariaDB olan herhangi bir sunucu (`docs/KURULUM.md`). `main`'e push → CI → imzalı sürüm yayını (aynı sürüm varsa yayın atlanır; `docs/YAYIN.md`).

## Modül → dosyalar

| Modül | Sunucu | Arayüz | Test |
|---|---|---|---|
| Giriş, oturum, 2FA, geçiş anahtarı | `Api/SessionController`, `Api/AccountController`, `Services/Auth/*` (PanoGuard, Reauth, Totp, WebAuthn, LoginThrottle, HumanCheck) | `views/AccountView.tsx`, `components/ReauthPrompt.tsx` | `AuthTest`, `AccountTest`, `HumanCheckTest` |
| Kullanıcılar | `Api/UserController`, `Models/User`, `Services/Mail/Notices` (davet bağlantısı) | `views/UsersView.tsx` | `UserProfileTest` |
| Pano (kartlar) | `Api/BoardController`, `Services/Boards/Boards.php`, `Models/Board`, `BoardVersion` | `board/*` (store.ts, model.ts, Canvas.tsx, cards.tsx) | `BoardTest`, `board/model.test.ts` |
| Görevler, kilometre taşı, oyun testleri | Belge 2 "Görev tahtası" (`pano_docs`, `kind='tasks'`; oyun testleri `tests` alanında); `Services/Docs/Docs.php` | `views/TasksView.tsx`, `tasks/*` (Timeline = Frappe Gantt; `PlaytestsView` = Oyun testleri sayfası), `lib/tasks.ts` | `lib/tasks.test.ts`, `board/templates.test.ts` |
| GDD / Belge, rakip araştırması | `Api/DocController`, `Services/Docs/Docs.php` (arayüz belge 1 = `kind='gdd'`, 2 = `kind='tasks'`; `realId()` projedekine çevirir), `Models/Doc` | `views/DocView.tsx`, `gdd/*` (CompPage = araştırma), `lib/gdd.ts` | `lib/gdd.test.ts` |
| Yapay zekâ araştırması | `Api/AiController`, `Services/Ai/*` (Researcher, WebSearch = Tavily, Prompts); anahtarlar `ProjectSettings` | `views/AiSettings.tsx`, `gdd/CompPage.tsx`, `gdd/research.ts` | `AiTest` |
| Paylaşım bağlantısı | `Api/ShareController`, `Services/Shares` | `ShareApp.tsx` | `ShareTest` |
| Görseller | `Api/ImageController` (`image`: üyenin projesi ya da paylaşımın projesi + `pano_images` satırı), `Services/Images/ImageStore` → `uploads/` | `board/images.ts` | `BoardTest` |
| Finans | `Api/FinanceController`, `Services/Finance/*` (Ledger, ChartOfAccounts, Rates = TCMB, FileStore → `finance/`) | `finance/*` (FinanceView, EntriesTable, EntryInspector, model.ts; evo banka görünümü `bank.tsx`) | `FinanceTest`, `finance/model.test.ts`, `e2e/evo.spec.ts` |
| Raporlar (PDF, onaylı değişiklik) | `Api/ReportController`, `Services/Reports/*` (ReportKeys = Bearer anahtar, Reports, Approvals, ReportFiles → `reports/`) | `reports/ReportsView.tsx`, `views/ReportKeys.tsx` | `ReportTest`, `e2e/reports.spec.ts`; API belgesi `docs/rapor-api.md` |
| Panel adı | `Support/AppName` (`Meta` `app_name`; kurulum `InstallController`, değiştirme `SystemController::rename` = `app_name_save`; görünümlere `AppServiceProvider` View composer `appName`) | `lib/api.ts` `APP_NAME`, `components/brand.tsx` `AppMark`, `views/SystemView.tsx` `AppNameForm` | `AppNameTest` |
| E-posta (SMTP) | `Api/MailController`, `Services/Mail/Mailer.php` | `views/SystemView.tsx` | `MailTest` |
| Yedek, kota, kayıtlar | `Api/BackupController`, `Services/Backup/DataBackup.php` (proje yedeği: etkin projenin tabloları + dosyaları; geri yüklemede **kimlikler yeniden verilir** `insertRows()` + eşleme; yeni modülü buraya ekle), `Services/Backup/FullBackup.php` (`full_backup`: her proje ayrı zip), `Services/Projects/Quota.php` (yüklemeden önce `ensure()`; `project_usage`), `AuditLog::latest(n, project)` (`logs` = sistem olayları, `project_logs` = proje) | `views/ProjectView.tsx` (Alan, Proje yedeği = `DataBackupCard`, Kayıtlar), `views/SystemView.tsx` (Tam yedek) | `ProjectBackupTest`, `QuotaTest`, `FullBackupAndLogsTest`, `FinanceTest`, `e2e/data.spec.ts` |
| Güncelleme | `Api/UpdateController`, `Services/Update/*` (ReleasePackage, Updater, GitHubReleases) | `views/SystemView.tsx` | `UpdateSignatureTest`, `SystemTest` |
| Sistem, güvenlik, kayıtlar | `Api/SystemController`, `Services/System/*`, `Services/Audit/AuditLog.php` | `views/SystemView.tsx`, `views/LogsView.tsx` | `SystemTest`, `SecurityTest` |
| Projeler (çok kullanıcılı) | `Services/Projects/*` (ProjectContext, ProjectSettings, ProjectBackfill, **ProjectAccess**, **Perms**, **Projects** = sistem yönetimi), `Api/ProjectController`, `Models/Project`, `ProjectMember` (`role` owner\|member, `perms` JSON), `Models/Concerns/BelongsToProject` + `ProjectBuilder`; geçişler `…000010_projects.php`, `…000011_project_access.php` | `views/ProjectsView.tsx` (Sistem → Projeler), `views/NoProject.tsx`, `lib/access.ts` (`can`, `visible`, `routeModule`) | `ProjectMigrationTest`, `ProjectScopeTest`, `ProjectContextTest`, `ProjectIsolationTest`, `ProjectAccessTest`, `ModuleAccessTest`, `DeleteGuardTest`, `ProfileProjectTest`, `ProjectAdminTest`, `lib/access.test.ts`, `e2e/projects.spec.ts` |
| Proje ayarları, ekip, bildirimler | `Api/MemberController` + `Services/Projects/Members`, `Api/NotificationController` + `Services/Activity/Activity` (`record`, `feed`, `seen`; tablo `pano_activity`, 10 dk birleştirme, 90 gün), `project_switch` (`AccountController`), `project_rename` | `views/ProjectView.tsx` (ad, üyeler × modül yetkisi, yapay zekâ, rapor anahtarları), `components/layout.tsx` (`ProjectSwitcher`, zil), `lib/notify.ts`, `lib/useActivity.ts` | `MembersTest`, `ActivityTest`, `ActivityHooksTest`, `ProjectSwitchTest`, `lib/notify.test.ts`, `e2e/team.spec.ts` |
| Yapay zekâ bağlantısı (MCP + OAuth) | `OAuthController` (`oauth.php`: meta, register, authorize + `views/oauth.blade.php`, token, revoke), `McpController` (`mcp.php`, JSON-RPC), `Services/AiAccess/*` (Clients, Redirects, Grants = etkin yetki min(kişi, izin), Tokens, Toolbox = araçlar `->tool()`'dan, Edits = küçük düzenlemeler, AiCaller = "· Claude ile"), `Api/AiEditController`, `Api/AiGrantController`, `Models/AiGrant`; `.htaccess` `.well-known` yönlendirmesi `build.py`'de; belge `docs/mcp.md` | `views/AiConnections.tsx` (Hesabım, Proje ayarları) | `OAuthTest`, `McpTest`, `AiEditTest`, `AiGrantsTest`, `e2e/ai.spec.ts` |
| Genel bakış, yol haritası | — | `views/OverviewView.tsx`, `views/RoadmapView.tsx`, `src/roadmap.json` | `PagesTest` |

## Ortak parçalar

- **Proje ayrımı (v4.27, en önemli kural)**: projeye ait her model `BelongsToProject` kullanır; her sorgu etkin projeyle sınırlanır, bağlam yoksa `NoProjectContext` atar (sessizce boş dönmez). Etkin proje `ApiDispatcher` tarafından kurulur: oturumda üyelik (`session project_id`), rapor anahtarı ya da paylaşım (`Shares::find`). Projeden bağımsız uçlar `routes/actions.php`'de `->global()`. Sınırı kaldırmak yalnızca sistem kodunda: `->allProjects()`. Ham `DB::table()` ile projeye ait tabloya erişme; zorunluysa `where('project_id', ...)` ekle. Ayarlar: sisteme ait olan `Meta`, projeye ait olan `ProjectSettings`.

- **Uç türleri** (`core/app/Http/Actions/Action.php`): `open`, `viewer` (giriş yapmış herkes), `admin` (sistem yöneticisi), `project(hedef, Module, Access)` (proje ucu: modül yetkisi; `Access::Owner` = yalnız sahip; `'doc'` modülü belge numarasından), `bearer` (rapor anahtarı, `mgr_`). Ekler: `->post()`, `->reauth()`, `->global()`. `ActionTable` tabloyu okur.
- **Yetki (v4.27)**: sistem rolü `pano_users.role` = `admin`\|`user` (`Enums/Role`). Proje yetkisi `ProjectAccess`: sahip her şeyi yapar; üyenin modül seviyeleri `none<view<edit<delete` (`Enums/Module`, `Enums/Access`, `Perms`). Kaydetme içindeki silme `Support/ContentIds` ile engellenir (`Boards::save`/`Docs::save` `$mayDelete`). Dondurulmuş projede yazma 423. Arayüzde `useApp()`: `readOnly`, `canDelete`, `isAdmin` (= bu modülde sahip), `isSystem`; ana pano kimliği `board/store.ts` `ROOT_BOARD` (1 değil!).
- **Katmanlar** (`core/app/Http/Middleware`): `VerifyRequestOrigin` (POST'ta `X-Pano` başlığı + köken; bearer uçlar hariç), `StartPanoSession` (bearer uçlarda oturum yok), `SecurityHeaders`.
- **Yardımcılar** (`core/app/Support`): `Input` (`app/Http/Input.php`: `json`, `form`, `query`), `Text::clean`, `Dates`, `Throttle` (`hit`, `check`, `count`), `Workspace::deny` (kapalı klasör + `.htaccess`), `PanoConfig::root`.
- **Ayarlar**: `Models/Meta` (`pano_meta`); sırlar `Services/Crypto/Sealer` ile şifreli.
- **Kayıt**: `AuditLog::record(event, userId, detail)` (güvenlik/denetim). Olay adlarının Türkçe karşılığı `web/src/lib/labels.ts`. **Bildirim** (zil): `app(Activity::class)->record(modül, fiil, hedefTürü, hedefId, hedefAdı, $user)`; cümlesi `web/src/lib/notify.ts`.
- **Hata**: `ApiException::make(kod, 'mesaj')` → `{"ok":false,"error":"…"}`. Başarı: `$this->ok([...])`.
- **Arayüz API'si**: `web/src/lib/api.ts` (`api(action, {json, query})`, yeniden doğrulamayı kendisi sorar). Uygulama durumu `lib/app.tsx` (`useApp`: `isAdmin`, `go`).
- **Arayüz bileşenleri**: `components/ui/*` (Button, Input, NativeSelect, Field, DatePicker, Menu, Dialog, Card, Note, Empty, Badge, Segmented, Skeleton, Switch, Pill), `components/HelpDialog.tsx` (uygulama içi yardım), `components/layout.tsx` (Page, PageHeader, **NAV menüsü**), `components/confirm.tsx` (`useConfirm`).
- **Yönlendirme**: `web/src/lib/router.ts` (rota adları) + `App.tsx` (görünüm seçimi) + `components/layout.tsx` (NAV).
- **Arayüz becerisi**: `.claude/skills/ui-ux-pro-max/` (dış kaynak `nextlevelbuilder/ui-ux-pro-max-skill`, sürüm `skills-lock.json`'da; yerel CSV araması, ağ yok). Önerileri öneri sayılır; Liquid Glass ve bu dosyadaki kurallar önce gelir. Güncelleme: `npx skills update -p`.
- **Ürün tanımı**: `PRODUCT.md` (impeccable init; kullanıcı, amaç, kısıtlar). Görsel kararlar `docs/DESIGN.md`.
- **Arayüz becerisi 2**: `.claude/skills/impeccable/` (dış kaynak `pbakaus/impeccable`). Dikkat: `scripts/impeccable` başlatıcısı ilk çalışmada GitHub sürümlerinden **ikili program indirip çalıştırır**; `hooks on` ayar dosyasına kanca yazar. İkisini de kullanıcı onayı olmadan çalıştırma; onaysızken yalnızca `SKILL.md` ve `reference/*.md` okunur.
- **Hareket ve cila becerileri** (dış kaynak `emilkowalski/skills`, yalnızca metin): `animate`, `review-animations`, `improve-animations`, `remove-animations`, `find-animation-opportunities`, `animation-performance`, `animation-vocabulary`, `choreograph`, `gestures`, `apple-design`, `emil-design-eng`, `break-ui`, `prototype`, `pick-ui-library`, `ask-sonner`, `mobile-native`, `learn-taste`, `ask-emil`. Kurulmayanlar: `animate-expo`, `write-swift` (yığın dışı). Yeni bağımlılık öneren beceriler de CLAUDE.md kuralına uyar (gereksiz bağımlılık ekleme).
- **Geliştirme paketleri** (yalnız `require-dev`, canlı pakete girmez): `laravel/boost` (Laravel'in yapay zekâ MCP aracı: belgeler, rotalar, şema; kendi `CLAUDE.md`'sini yazmasın: `boost:install` çalıştırılırsa yalnız MCP seçilir), `brianium/paratest` (paralel testler; her işlem `tests/bootstrap.php` ile ayrı geçici panel kökü), `nunomaduro/collision` (okunur test hataları). Bulut oturumunda dev paketler kurulamıyor (`phpstan` yalnız zip, zip indirmesi kapalı); boost burada çalışmaz.
- **Motion becerisi**: `.claude/skills/motion/` + `.claude/agents/motion-reviewer.md` (resmî `motion-ai` 14.2.0 paketinden elle kopyalandı). Arayüz animasyonu `motion` paketiyle (sabit sürüm, içe aktarma `motion/react`; `framer-motion` kaldırıldı). MCP: `.mcp.json` → yalnız ücretsiz `motion` sunucusu (Motion+ / `motion-plus` ücretli, kullanılmaz). `npx motionscore` onaysız çalıştırılmaz.
- **Materyal ve hareket (Liquid Glass evrimi)**: kurallar `docs/DESIGN.md` (cam sınıfları `mat-*`, değiştirilemezler) ve `docs/MOTION.md` (süre/eğri/yay token'ları, `lib/motion.ts`); v4.29'dan beri yeni hâl varsayılan; `?evo=0` eski görünüme döndürür (bir sürüm sonra temizlikle kalkar).
- **Tasarım dili**: Liquid Glass. Renk token'ları `web/src/index.css`: `--primary-fill`, `--*-fg` metin renkleri; tip ölçeği 11.5 / 12.5 / 13 / 15 px.

## Tarifler

- **Yeni API ucu**: denetleyiciye yöntem → `routes/actions.php`'ye satır (proje ucuysa `Action::project(..., Module, Access)` **ve** `->tool('açıklama', [girdiler])` ya da `->noTool('neden')` — yoksa `McpTest` düşer; değilse `viewer`/`admin` + `->global()`; yazıyorsa `->post()`) → `tests/Feature/*Test.php` → proje ucuysa `ProjectIsolationTest::requests()` tablosuna satır (yoksa test düşer) → gerekiyorsa `labels.ts`'ye kayıt olayı.
- **Yeni tablo**: `core/database/migrations/YYYY_MM_DD_00000N_ad.php` (`config/pano.php` `schema` +1; `hasTable` denetimli; projeye aitse NOT NULL `project_id` + dizin) + `Models/` (projeye aitse `use BelongsToProject;`) + yedeğe ekle (`DataBackup`) + `tests/TestCase.php` dosya klasörü temizliği.
- **Yeni sayfa**: `router.ts` rota adı → `App.tsx` dalı → `layout.tsx` NAV öğesi → `web/src/<modül>/` görünüm → `e2e/` testi (a11y dahil).
- **Dosya saklayan özellik**: `Workspace::deny(klasör)`, rastgele dosya adı, satır üzerinden erişim; `ReleasePackage::PROTECTED`'e klasörü ekle (şu an uploads, backups, storage, finance, reports); yüklemeden önce `app(Quota::class)->ensure($bytes)`; `Projects::usage()` toplamına ekle.

## Komutlar

```bash
# PHP testleri (core/)
cd core && php vendor/bin/paratest               # tümü, paralel (CI); tek test: vendor/bin/phpunit --filter AdTest
# Arayüz (web/)
cd web && npx tsc --noEmit -p . && npx eslint src e2e && npx prettier --check src e2e && npx vitest run
# Derleme (kök)
PANO_VENDOR_FROM=/var/www/p4/core/vendor python3 build.py
# Yerel kurulum ve sunucu (:8114)
service mariadb start; apachectl start
rsync -a --delete --exclude config.php --exclude storage --exclude uploads --exclude finance --exclude reports --exclude backups dist/panel/ /var/www/p4/ && chown -R www-data:www-data /var/www/p4
# Uçtan uca (web/): yerel panel :8114'te; hesap yoksa testler varsayılan hesabı kendisi açar
npx playwright test
```

- Pint ve PHPStan yerelde yok (Packagist kapalı). CI çalıştırır; en sık hatalar: `use` sırası, kodda tam sınıf adı (`\App\...` yerine `use`), `return` öncesi boş satır, Larastan için model alanlarına `getAttribute()`/`toBase()` ya da `@property`. **Göndermeden önce** arayüzde `npm run knip` ve `npm run lint` çalıştır (yerelde var).
- **`/var/www/p4` yoksa yerel panel**: `apt-get install -y mariadb-server` → `pano` veritabanı/kullanıcısı (şifre CI'daki `pano-e2e`) → `cd core && COMPOSER_ALLOW_SUPERUSER=1 composer install --prefer-source --no-dev` (GitHub zip indirmesi kapalı) → `vendor`'ı `.git`, `bin` ve `build.py` `ALLOWED` dışı dosyalar olmadan bir kopyaya al → `PANO_VENDOR_FROM=<kopya> python3 build.py` → `dist/panel`'de `config.php` (CI'daki `php -r` satırı) → `php -S 127.0.0.1:8114 -t .`. E2E varsayılan hesabı kendisi açar.
- Site takibi (`uptime.yml`) depo değişkeni `PANEL_HOST` tanımlıysa çalışır; canlı sürüm günlükteki "Durum: … sürüm X" satırında.
- Bulut oturumlarında `gh` GraphQL kapalı olabilir: `gh api repos/<sahip>/<depo>/...` (REST) kullan.

## Sürüm yayını

1. `core/config/pano.php` → `'version'`.
2. `build.py` → `CHANGES` sözlüğünün başına sürüm maddeleri (Türkçe, kullanıcı diliyle).
3. `src/roadmap.json` → yeni `current` girdi en üste (yama sürümünde mevcut girdinin `v`'si değişir, madde eklenir); planlanan `v4.N` girdileri bir kaydırılır; `json.dump(indent=1, ensure_ascii=False)`.
4. Testler → commit (son satırlar: `Co-Authored-By` ve `Claude-Session`) → `git push origin main` → CI'ı izle (`gh run watch <id>`).

## Açık işler

- **Liquid Glass temizliği**: yeni görünüm varsayılan; eski görünüm dalları ve `?evo=0` kaldırılacak, `evo:` varyantları düz sınıfa dönecek. Küçük bulgular: `TaskDialog` `shadow-none` kartları, durum çubuğu gradyanı, ilerleme ucu, anlık ipucu.
- Büyük işler önce `docs/superpowers/specs/` altında tasarım belgesiyle onaylanır; plan `docs/superpowers/plans/`.
