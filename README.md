# Oyun stüdyosu paneli

> **English summary.** A self-hosted, multi-user studio panel for small game teams: task board and milestones, game design document, idea board, playtests, double-entry finance, PDF reports, and an MCP endpoint so Claude or ChatGPT can work inside your projects with your permissions. Laravel 13 (PHP 8.3) + React 18. Runs on ordinary shared hosting (PHP + MySQL/MariaDB). The interface is in Turkish. MIT licensed.

Küçük oyun ekipleri için kendi sunucunda çalışan, çok kullanıcılı bir stüdyo paneli. Panelin adını kurulumda sen belirlersin.

## Neler var

- **Görevler**: tahta, liste, takvim, zaman çizelgesi, kilometre taşları, kapsam ve ilerleme; odak zamanlayıcısı.
- **Oyun tasarım belgesi (GDD)**: bölümler, tasarım sütunları, özellik kartları, karar kaydı, ekonomi tabloları ve simülasyonu, benzer oyun araştırması (Gemini + Tavily, isteğe bağlı).
- **Pano**: görsel fikir panosu, şablonlar, renk paleti dışa aktarma, salt okunur paylaşım bağlantısı.
- **Oyun testleri**: test oturumları, oyuncu notları, notlardan tek tıkla hata ve görev.
- **Finans**: çift taraflı kayıt, hesap planı, TCMB kuru, belge ekleri, mizan, muhasebeci paketi (Excel + PDF).
- **Raporlar**: kendi aracından anahtarla gelen günlük PDF raporlar ve onaylı değişiklikler (`docs/rapor-api.md`).
- **Projeler ve ekip**: her projenin verisi ayrı; modül modül yetki; bildirimler; proje yedeği, tam yedek ve alan kotası.
- **Güvenlik**: iki adımlı doğrulama, geçiş anahtarı (passkey), robot doğrulaması, hassas işlemde yeniden şifre, sıkı CSP, imzalı güncellemeler.
- **Yapay zekâ bağlantısı**: Claude ve ChatGPT, MCP + OAuth ile senin yetkinle ve seçtiğin projede çalışır (`docs/mcp.md`).

## Hızlı kurulum

Gereken: PHP 8.3+ (`pdo_mysql`; önerilen `zip`, `sodium`), MySQL ya da MariaDB.

1. [Yayınlar](../../releases) sayfasından son `moganbox-panel-vX.Y.Z.zip` dosyasını indir.
2. Sunucuda bir veritabanı ve kullanıcısı oluştur.
3. Zip'i sitenin kök klasörüne yükleyip aç; `panel` klasörü oluşur.
4. Tarayıcıda `https://alanadin/panel/install.php` adresini aç; veritabanı bilgilerini, ilk hesabını, **panel adını** ve **ilk proje adını** yaz.
5. Kurulum bitince sihirbaz kendini siler. Giriş yap.

Ayrıntılı anlatım (paylaşımlı barındırma, VPS, Nginx, e-posta, güncelleme): [`docs/KURULUM.md`](docs/KURULUM.md).

## Geliştirme

```bash
cd core && composer install && php vendor/bin/paratest   # sunucu testleri
cd web && npm ci && npm test                              # arayüz birim testleri
python3 build.py                                          # dist/panel ve sürüm zip'i
```

Yerel panel, uçtan uca testler ve kod düzeni: [`docs/GELISTIRME.md`](docs/GELISTIRME.md). Kendi sürümlerini imzalayıp yayınlamak: [`docs/YAYIN.md`](docs/YAYIN.md). Katkı: [`CONTRIBUTING.md`](CONTRIBUTING.md). Güvenlik açığı bildirmek: [`SECURITY.md`](SECURITY.md).

## Yapı

```
core/      Laravel uygulaması: app/ (denetleyiciler, servisler, modeller), routes/actions.php (API tablosu),
           database/migrations/, resources/views/ (giriş, kurulum, panel), tests/
web/       React + TypeScript + Tailwind arayüz (tek ui.js), e2e/ (Playwright)
src/       yol haritası ve giriş sayfası görselleri
build.py   sürüm paketi: dist/panel/ ve imzalı zip
docs/      kurulum, geliştirme, yayın, API ve tasarım belgeleri
```

Tek API giriş noktası `api.php?action=AD`; bütün işlemler `core/routes/actions.php` tablosunda. Kod içi çalışma haritası: [`CLAUDE.md`](CLAUDE.md).

## Lisans

[MIT](LICENSE).
