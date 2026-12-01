# Geliştirme

## Gereken araçlar

- PHP 8.3 (`pdo_mysql`, `zip`, `sodium`, `intl` önerilir), Composer
- Node.js 20+, npm
- MariaDB ya da MySQL (yerel panel ve uçtan uca testler için)
- Python 3 (`build.py`)

## Kurulum

```bash
git clone <depo> panel && cd panel
(cd core && composer install)
(cd web && npm ci)
```

## Testler

```bash
# Sunucu (core/): SQLite bellekte, dışarıya istek atmaz; her işlem kendi geçici panel klasörüyle
cd core && php vendor/bin/paratest
cd core && vendor/bin/phpunit --filter AppNameTest       # tek test

# Arayüz (web/)
cd web && npx tsc --noEmit -p . && npx eslint src e2e && npx prettier --check src e2e && npx vitest run
cd web && npm run knip                                    # kullanılmayan dışa aktarma ve dosyalar

# Kod düzeni ve statik denetim (core/)
cd core && vendor/bin/pint --test && vendor/bin/phpstan analyse
```

CI (`.github/workflows/release.yml`) her dalda bunların hepsini, Gitleaks ve Semgrep güvenlik taramalarını ve uçtan uca testleri çalıştırır.

## Yerel panel

```bash
# 1. Veritabanı
sudo mysql -e "CREATE DATABASE pano CHARACTER SET utf8mb4; CREATE USER 'pano'@'localhost' IDENTIFIED BY 'pano-yerel'; GRANT ALL ON pano.* TO 'pano'@'localhost';"

# 2. Derle: dist/panel (sunucudaki klasörün birebir kopyası) ve dist/moganbox-panel-vX.zip
#    build.py üretim paketlerini (composer install --no-dev) kendisi kurar; hazır bir kopyan varsa PANO_VENDOR_FROM=<yol>/vendor
python3 build.py

# 3. Çalıştır: ya tarayıcıda install.php ile kur, ya da config.php'yi elle yaz
cd dist/panel
php -r 'file_put_contents("config.php", "<?php\nreturn ".var_export(["db_host"=>"127.0.0.1","db_port"=>3306,"db_name"=>"pano","db_user"=>"pano","db_pass"=>"pano-yerel","app_key"=>base64_encode(random_bytes(32))], true).";\n");'
php -S 127.0.0.1:8114 -t .
```

Arayüzü değiştirince yeniden derle (`python3 build.py`) ve `dist/panel`'i kopyala; `config.php`, `storage`, `uploads`, `finance`, `reports`, `backups` klasörlerini koru.

## Uçtan uca testler

```bash
cd web
npx playwright install chromium     # bir kez
npx playwright test --trace off     # panel :8114'te çalışırken
```

Veritabanında hesap yoksa testler ilk hesabı kendisi açar (`e2e/global-setup.ts`). Var olan bir hesapla: `E2E_USER=… E2E_PASS=… npx playwright test`. Her sayfa erişilebilirlik (axe) denetiminden geçer.

## Kod haritası

Bir işe başlamadan önce [`CLAUDE.md`](../CLAUDE.md)'deki modül tablosuna bak: hangi modülün hangi dosyalarda olduğu, uç türleri, proje ayrımı kuralları ve yeni uç / tablo / sayfa ekleme tarifleri orada. Ekranda neyin nerede olduğu: [`ARAYUZ.md`](ARAYUZ.md). Görsel ve hareket kuralları: [`DESIGN.md`](DESIGN.md), [`MOTION.md`](MOTION.md).

En önemli kural **proje ayrımı**: projeye ait her model `BelongsToProject` kullanır; yeni proje ucu `ProjectIsolationTest` tablosuna eklenmezse test düşer.
