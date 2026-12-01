#!/usr/bin/env python3
"""Panelin sürüm paketini derler.

Çıktı: dist/panel/ (sunucudaki panel klasörünün birebir kopyası) ve dist/moganbox-panel-vX.zip (manifest.json'lu paket).

  core/         Laravel uygulaması (kod, yapılandırma, görünümler, vendor/). Web'den erişilemez.
  core/resources/panel/   Tarayıcı kodu (web/) derlenmiş halde, korumalı .php dosyaları.
  index.php, api.php, asset.php, install.php, oauth.php, mcp.php   Ön denetleyiciler (core/public kaynaklı).

Ortam değişkenleri:
  PANO_COMPOSER   vendor/ kurulurken kullanılacak composer dosyası (varsayılan composer.json; yerelde composer.local.json)
  PANO_SKIP_WEB=1 web/ derlemesini atla (web/dist hazırsa)
"""
import base64, datetime, hashlib, json, os, pathlib, re, shutil, subprocess, tempfile, zipfile

root = pathlib.Path(__file__).parent
src, core = root / "src", root / "core"
shutil.rmtree(root / "dist", ignore_errors=True)
dist = root / "dist" / "panel"
dist.mkdir(parents=True)

version = re.search(r"'version' => '([0-9.]+)'", (core / "config" / "pano.php").read_text()).group(1)

# --- arayüz: web/ (React + TypeScript + Tailwind, Vite) -> tek ES modülü ve tek CSS dosyası ---
web = root / "web"
if shutil.which("npm") and os.environ.get("PANO_SKIP_WEB") != "1":
    if not (web / "node_modules").exists():
        subprocess.run(["npm", "ci", "--no-audit", "--no-fund"], cwd=web, check=True)
    subprocess.run(["npm", "run", "build"], cwd=web, check=True)
parts = {
    "css/panel.css": (web / "dist" / "ui.css").read_text(encoding="utf-8") + "\n/* yükleme denetimi */\n:root{--pano-css-ok:1}\n",
    "js/panel.js": (web / "dist" / "ui.js").read_text(encoding="utf-8"),
}
css_names, js_names = ["css/panel.css"], ["js/panel.js"]
DENY = ("<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Order allow,deny\n  Deny from all\n</IfModule>\n"
        # alt klasördeki kural, kökteki "index.php açık" kuralını da ezsin
        "<FilesMatch \".\">\n  <IfModule mod_authz_core.c>\n    Require all denied\n  </IfModule>\n  <IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n  </IfModule>\n</FilesMatch>\n")
GUARD = "<?php http_response_code(404); exit; ?>\n"

# Eski güncelleyici (3.x) yalnızca bu uzantıları yazar; 4.0 paketi onunla da kurulabilsin diye paket bu kurala uyar.
ALLOWED = {"php", "html", "js", "css", "json", "txt", "md", "svg", "png", "webp", "ico", "woff2"}
def allowed(rel: str) -> bool:
    name = rel.rsplit("/", 1)[-1]
    return name == ".htaccess" or ("." in name and name.rsplit(".", 1)[1].lower() in ALLOWED)

# --- 1. uygulama kodu ---
app = dist / "core"
for d in ("app", "config", "database", "public", "routes"):  # public/: ön denetleyicilerin kaynağı (onarım için)
    shutil.copytree(core / d, app / d)
shutil.copytree(core / "resources" / "views", app / "resources" / "views")
for d in ("js", "css"):
    shutil.copytree(core / "resources" / d, app / "resources" / d)
(app / "bootstrap" / "cache").mkdir(parents=True)
for f in ("app.php", "providers.php"):
    shutil.copy(core / "bootstrap" / f, app / "bootstrap" / f)
shutil.copy(core / "composer.json", app / "composer.json")
(app / ".htaccess").write_text(DENY, encoding="utf-8")

# --- 2. tarayıcı kodu: korumalı .php parçalar + sıra ve SRI dizini ---
panel = app / "resources" / "panel"
sri = {}
for name, text in parts.items():
    assert "<?" not in text, f"'<?' found in {name}: would be parsed by PHP"
    out = panel / (name + ".php")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(GUARD + text, encoding="utf-8")
    sri[name] = "sha384-" + base64.b64encode(hashlib.sha384(text.encode("utf-8")).digest()).decode()
php_list = lambda xs: "[" + ", ".join(repr(x) for x in xs) + "]"
(panel / "index.php").write_text(
    "<?php\n// Derleme tarafından oluşturuldu: panel kod dosyalarının sırası ve SRI özetleri.\n"
    f"return ['ver' => {version!r}, 'css' => {php_list(css_names)}, 'js' => {php_list(js_names)}, 'sri' => [" +
    ", ".join(f"{k!r} => {v!r}" for k, v in sri.items()) + "]];\n", encoding="utf-8")

# --- 3. bağımlılıklar (vendor/): yalnızca çalışma zamanı paketleri ---
composer_file = os.environ.get("PANO_COMPOSER", "composer.json")
# Paket deposuna ulaşılamıyorsa (kapalı ağ) önceki derlemenin süzülmüş vendor/ klasörü kullanılabilir:
# PANO_VENDOR_FROM=/yol/vendor python3 build.py  (composer.lock değişmediyse sonuç aynıdır)
VENDOR_FROM = os.environ.get("PANO_VENDOR_FROM")
if VENDOR_FROM:
    shutil.copytree(VENDOR_FROM, app / "vendor")
    # sınıf listesi uygulamanın güncel kodundan yeniden üretilir (ağ gerekmez)
    with tempfile.TemporaryDirectory() as tmp:
        tmp = pathlib.Path(tmp)
        shutil.copytree(core / "app", tmp / "app")
        shutil.copytree(app / "vendor", tmp / "vendor")
        shutil.copy(core / composer_file, tmp / "composer.json")
        subprocess.run(["composer", "dump-autoload", "--no-dev", "--classmap-authoritative", "--no-scripts", "--no-interaction"],
                       cwd=tmp, env=dict(os.environ, COMPOSER_ALLOW_SUPERUSER="1"), check=True)
        for f in (tmp / "vendor" / "composer").glob("*.php"):
            shutil.copy(f, app / "vendor" / "composer" / f.name)
        shutil.copy(tmp / "vendor" / "autoload.php", app / "vendor" / "autoload.php")
    print(f"vendor: {VENDOR_FROM} klasöründen alındı, sınıf listesi yenilendi")
else:
  with tempfile.TemporaryDirectory() as tmp:
    tmp = pathlib.Path(tmp)
    shutil.copytree(core / "app", tmp / "app")
    shutil.copy(core / composer_file, tmp / composer_file)
    lock = composer_file.replace(".json", ".lock")
    if (core / lock).exists():
        shutil.copy(core / lock, tmp / lock)
    env = dict(os.environ, COMPOSER=composer_file, COMPOSER_ALLOW_SUPERUSER="1")
    subprocess.run(["composer", "install", "--no-dev", "--no-scripts", "--no-interaction", "--no-progress",
                    "--classmap-authoritative"], cwd=tmp, env=env, check=True)
    skipped = 0
    for f in sorted((tmp / "vendor").rglob("*")):
        if not f.is_file():
            continue
        rel = f.relative_to(tmp).as_posix()
        parts_ = rel.split("/")
        # paketlerin kendi testleri, belgeleri ve komut satırı araçları sunucuda gerekmez
        if len(parts_) > 3 and parts_[3] in ("tests", "Tests", "test", "docs", "doc", ".github", "bin") or parts_[1] == "bin":
            continue
        if not allowed(rel):
            # Lisans metinleri paketle birlikte dağıtılmalı (MIT/BSD): uzantısız olanlar .txt olarak eklenir
            if re.match(r"(LICEN[CS]E|COPYING|NOTICE)(\.\w+)?$", f.name, re.I):
                rel = rel + ".txt"
            else:
                skipped += 1
                continue
        target = app / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(f, target)
    print(f"vendor: {skipped} dosya (çalışma zamanında gerekmeyen türler) pakete alınmadı")

# Paket ve servis listeleri derlemede üretilir: sunucuda core/ klasörüne yazmak gerekmesin
with tempfile.TemporaryDirectory() as tmp:
    env = dict(os.environ, PANO_ROOT=tmp)
    subprocess.run(["php", "-r", "require 'vendor/autoload.php'; $app = require 'bootstrap/app.php';"
                    " $app->make(Illuminate\\Foundation\\PackageManifest::class)->build();"
                    " $app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap(); echo 'ok';"],
                   cwd=app, env=env, check=True)
for f in ("packages.php", "services.php"):
    assert (app / "bootstrap" / "cache" / f).exists(), f"bootstrap/cache/{f} üretilemedi"

# --- 4. panel klasörü ---
for name in ("index.php", "api.php", "asset.php", "install.php", "oauth.php", "mcp.php"):
    shutil.copy(core / "public" / name, dist / name)
shutil.copytree(src / "assets" / "fonts", dist / "assets" / "fonts", ignore=shutil.ignore_patterns("*.txt"))
shutil.copytree(src / "assets" / "login", dist / "assets" / "login")
# Gerektiğinde ayrı yüklenen kütüphaneler (Excel, diyagram). Panel bunları SRI özetiyle doğrular (web/vite.config.ts).
(dist / "assets" / "vendor").mkdir(parents=True, exist_ok=True)
for _name, _rel in (("exceljs", "dist/exceljs.min.js"), ("mermaid", "dist/mermaid.min.js")):
    _pkg = web / "node_modules" / _name
    _ver = json.loads((_pkg / "package.json").read_text(encoding="utf-8"))["version"]
    shutil.copy(_pkg / _rel, dist / "assets" / "vendor" / f"{_name}-{_ver}.min.js")
(dist / "uploads").mkdir()
(dist / "uploads" / ".htaccess").write_text(DENY, encoding="utf-8")
(dist / ".htaccess").write_text(
    "# Panel erişim kuralları\n"
    "Options -Indexes -MultiViews\n"
    "DirectoryIndex index.php\n"
    "ServerSignature Off\n"
    "# Rapor aracının \"Authorization: Bearer\" başlığı PHP'ye ulaşsın (bazı sunucular bu başlığı PHP'ye geçirmez)\n"
    "<IfModule mod_setenvif.c>\n"
    "  SetEnvIf Authorization \"(.+)\" HTTP_AUTHORIZATION=$1\n"
    "</IfModule>\n"
    "<IfModule mod_headers.c>\n"
    "  Header always unset X-Powered-By\n"
    "  Header unset X-Powered-By\n"
    "  Header always set X-Content-Type-Options \"nosniff\"\n"
    "  Header always set Referrer-Policy \"no-referrer\"\n"
    "  Header always set X-Frame-Options \"DENY\"\n"
    "</IfModule>\n"
    "# Varsayılan: hiçbir dosya doğrudan açılamaz\n"
    "<FilesMatch \".\">\n"
    "  <IfModule mod_authz_core.c>\n    Require all denied\n  </IfModule>\n"
    "  <IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n  </IfModule>\n"
    "</FilesMatch>\n"
    "# Sadece dört giriş noktası açık: panel, kod dosyaları (imzalı), API ve kurulum sihirbazı.\n"
    "# Uygulamanın kendisi (core/), çalışma klasörü (storage/), yedekler ve yüklemeler kendi kurallarıyla tamamen kapalı.\n"
    "<FilesMatch \"^(index|asset|api|install|oauth|mcp)\\.php$\">\n"
    "  <IfModule mod_authz_core.c>\n    Require all granted\n  </IfModule>\n"
    "  <IfModule !mod_authz_core.c>\n    Order deny,allow\n    Allow from all\n  </IfModule>\n"
    "</FilesMatch>\n"
    "# Yazı tipleri ve giriş sayfasının arka planı (assets/ içindeki .woff2 ve .webp dosyaları)\n"
    "<FilesMatch \"\\.(woff2|webp)$\">\n"
    "  <IfModule mod_authz_core.c>\n    Require all granted\n  </IfModule>\n"
    "  <IfModule !mod_authz_core.c>\n    Order deny,allow\n    Allow from all\n  </IfModule>\n"
    "  <IfModule mod_headers.c>\n    Header set Cache-Control \"public, max-age=31536000, immutable\"\n  </IfModule>\n"
    "</FilesMatch>\n"
    "# Gerektiğinde yüklenen açık kaynak kütüphaneler (assets/vendor: Excel ve diyagram). Panel bunları SRI özetiyle doğrular.\n"
    "<FilesMatch \"^(exceljs|mermaid)-[0-9.]+\\.min\\.js$\">\n"
    "  <IfModule mod_authz_core.c>\n    Require all granted\n  </IfModule>\n"
    "  <IfModule !mod_authz_core.c>\n    Order deny,allow\n    Allow from all\n  </IfModule>\n"
    "  <IfModule mod_headers.c>\n    Header set Cache-Control \"public, max-age=31536000, immutable\"\n  </IfModule>\n"
    "</FilesMatch>\n"
    "# Yapay zekâ bağlantısı (OAuth/MCP): asistanların aradığı standart keşif adresleri oauth.php'ye gider\n"
    "<FilesMatch \"^(\\.well-known|oauth-protected-resource|oauth-authorization-server)$\">\n"
    "  <IfModule mod_authz_core.c>\n    Require all granted\n  </IfModule>\n"
    "  <IfModule !mod_authz_core.c>\n    Order deny,allow\n    Allow from all\n  </IfModule>\n"
    "</FilesMatch>\n"
    "<IfModule mod_rewrite.c>\n"
    "  RewriteEngine On\n"
    "  RewriteRule ^\\.well-known/oauth-protected-resource(/mcp\\.php)?$ oauth.php?meta=resource [L,QSA]\n"
    "  RewriteRule ^\\.well-known/oauth-authorization-server(/.*)?$ oauth.php?meta=server [L,QSA]\n"
    "</IfModule>\n"
    "# Gizli dosyalar ve klasörler (.git, .env, .user.ini, .htaccess)\n"
    "<IfModule mod_alias.c>\n  RedirectMatch 404 /\\.(?!well-known)\n</IfModule>\n",
    encoding="utf-8")
(dist / "KURULUM.txt").write_text(
    f"PANEL {version} - KURULUM\n"
    "==========================\n\n"
    "Gereken: PHP 8.3 veya üstü, MySQL ya da MariaDB veritabanı. Ayrıntı: docs/KURULUM.md\n\n"
    "1. Barındırma panelinde (Hostinger'da hPanel > Veritabanları) bir veritabanı ve kullanıcısı oluştur.\n"
    "   Tam veritabanı adını, tam kullanıcı adını ve şifreyi not et.\n"
    "2. Bu zip'i public_html klasörüne yükle ve çıkar. 'panel' klasörü oluşur.\n"
    "3. Tarayıcıda siteadresin/panel/install.php adresini aç (alt alan adı kullanıyorsan panel.siteadresin/install.php).\n"
    "4. Formu doldur (veritabanı, ilk hesap, panel adı), 'Kur ve kaydet'e bas. Sihirbaz config.php dosyasını ve tabloları kendisi oluşturur.\n"
    "5. Kurulum bitince install.php dosyasını sil (ya da panelde Sistem > Güvenlik denetimi > Düzelt).\n\n"
    "GÜNCELLEME\n"
    "Panelde Sistem ve güncelleme sayfasından GitHub'dan tek tıkla ya da zip dosyasını bırakarak güncelle.\n"
    "Panon, hesabın, görsellerin ve config.php korunur; her güncellemeden önce şimdiki sürüm yedeklenir.\n",
    encoding="utf-8")

CHANGES = {
    "4.31.0": ["Açık kaynak sürüm: panelin adı kurulumda belirlenir ve Sistem sayfasından değiştirilir; yeni kurulumlar boş ve nötr başlar",
               "Oyun testleri kendi sayfasında (Üretim → Oyun testleri)",
               "Unity bağlantısı ve Development Journal kaldırıldı; verileri güncellemeyle silinir. Kurmadan önce Sistem → Tam yedek al"],
}

# Dosya sırası önemlidir: eski (3.x) güncelleyici dosyaları bu sırayla tek tek yazar. Önce çekirdek, en son ön denetleyiciler;
# böylece yarıda kesilen bir güncellemede eski panel çalışmaya devam eder.
def order(rel):
    if rel.startswith("core/"):
        return (0, rel)
    if rel in ("api.php", "asset.php", "install.php", "oauth.php", "mcp.php", ".htaccess"):
        return (2, rel)
    if rel == "index.php":
        return (3, rel)
    return (1, rel)
files = {}
for f in sorted(dist.rglob("*")):
    if f.is_file():
        rel = f.relative_to(dist).as_posix()
        if rel.startswith("uploads/"):
            continue
        assert allowed(rel), f"pakette eski güncelleyicinin yazamayacağı dosya türü: {rel}"
        files[rel] = hashlib.sha256(f.read_bytes()).hexdigest()
files = dict(sorted(files.items(), key=lambda kv: order(kv[0])))
(dist / "manifest.json").write_text(json.dumps({
    "app": "moganbox-pano", "version": version, "min_php": "8.3",
    "released": datetime.date.today().isoformat(), "changes": CHANGES.get(version, []), "files": files,
}, ensure_ascii=False, indent=2), encoding="utf-8")

# İmza: manifest.json, GitHub'daki gizli anahtarla (Ed25519) imzalanır; panel imzası tutmayan paketi kurmaz.
# Anahtar ortam değişkeninden okunur ve PHP'ye standart girdiden verilir (komut satırında görünmez).
key = os.environ.get("PANO_SIGNING_KEY", "").strip()
if key:
    sig = subprocess.run(["php", "-r", "$k=base64_decode(trim(stream_get_contents(STDIN)),true);"
                          "if(!$k||strlen($k)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES){fwrite(STDERR,'anahtar bozuk');exit(1);}"
                          "echo base64_encode(sodium_crypto_sign_detached(file_get_contents($argv[1]),$k));",
                          str(dist / "manifest.json")], input=key, capture_output=True, text=True)
    assert sig.returncode == 0 and sig.stdout, "manifest imzalanamadı: " + sig.stderr
    (dist / "manifest.sig").write_text(sig.stdout.strip() + "\n", encoding="ascii")
    print("manifest imzalandı")
elif os.environ.get("PANO_REQUIRE_SIGNATURE") == "1":
    raise SystemExit("PANO_SIGNING_KEY yok: imzasız yayın çıkarılmaz")

zpath = root / "dist" / f"moganbox-panel-v{version}.zip"
with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for f in sorted(dist.rglob("*")):
        z.write(f, f.relative_to(dist.parent))
size = zpath.stat().st_size
assert size < 38 * 1024 * 1024, f"paket çok büyük ({size} bayt): eski güncelleyici en fazla 40 MB indirir"
print(f"built {zpath} ({len(files)} dosya, {size / 1048576:.1f} MB)")
