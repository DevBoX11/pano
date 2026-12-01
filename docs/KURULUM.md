# Kurulum

Panel sıradan bir PHP barındırmasında çalışır: komut satırı, cron, Node ya da Composer gerekmez. Yayın zip'inde her şey hazırdır.

## Gereksinimler

| | Zorunlu | Not |
|---|---|---|
| PHP 8.3 veya üstü | evet | |
| `pdo_mysql` eklentisi | evet | |
| MySQL 8 / MariaDB 10.6+ | evet | utf8mb4 |
| `zip` eklentisi | hayır | panel içinden güncelleme ve yedek için gerekir |
| `sodium` eklentisi | hayır | yoksa gizli değerler AES-256-GCM ile şifrelenir; imzalı güncelleme doğrulaması için önerilir |
| `curl` eklentisi | hayır | GitHub'dan güncelleme, TCMB kuru, yapay zekâ araştırması |
| HTTPS | önerilir | geçiş anahtarı (passkey) ve güvenli çerezler HTTPS ister |

Kurulum ekranı (`install.php`) bunları denetler; eksik olanı ve nasıl düzeltileceğini yazar.

## Paylaşımlı barındırma (Hostinger, cPanel vb.)

1. Barındırma panelinde bir **MySQL veritabanı** ve **kullanıcısı** oluştur. Tam veritabanı adını, kullanıcı adını ve şifreyi not et (bazı firmalarda `u123456789_` gibi bir ek alırlar).
2. PHP sürümünü **8.3** yap, `pdo_mysql` ve `zip` eklentilerinin açık olduğunu kontrol et.
3. [Yayınlar](../../../releases) sayfasından son `moganbox-panel-vX.Y.Z.zip` dosyasını indir.
4. Dosya Yöneticisi'nde zip'i sitenin kök klasörüne (`public_html`) yükle ve aç. `panel` klasörü oluşur. İstersen bir alt alan adını (`panel.alanadin.com`) bu klasöre yönlendir.
5. Tarayıcıda `https://alanadin.com/panel/install.php` (ya da `https://panel.alanadin.com/install.php`) adresini aç.
6. Formu doldur:
   - **Veritabanı**: ad, kullanıcı, şifre, sunucu (çoğunlukla `localhost`).
   - **Panel hesabın**: ilk yöneticinin kullanıcı adı ve şifresi (en az 10 karakter).
   - **Panel**: panelin adı (giriş sayfasında, menüde, e-postalarda görünür) ve ilk projenin adı. İkisi de sonradan değişir.
7. **Kur ve kaydet**. Sihirbaz `config.php`'yi ve tabloları oluşturur, ardından kendini siler. `config.php` yazılamazsa içeriğini ekranda gösterir; panel klasöründe o adla bir dosya oluşturup yapıştır.

Panelin klasörü `.htaccess` ile korunur: yalnız giriş noktaları (`index.php`, `api.php`, `asset.php`, `install.php`, `oauth.php`, `mcp.php`), yazı tipleri ve arka plan görseli açıktır. Uygulama (`core/`), ayarlar, yüklemeler ve yedekler dışarıdan açılamaz.

## VPS (Apache)

Apache'de `.htaccess` dosyalarının çalışması için panel klasörüne `AllowOverride All` ver; `mod_rewrite`, `mod_headers` ve `mod_setenvif` açık olsun. Gerisi paylaşımlı barındırmayla aynı.

## VPS (Nginx + PHP-FPM)

Nginx `.htaccess` okumaz; aynı kuralları sunucu ayarına yaz. Örnek (panel `/var/www/panel` klasöründe, kendi alan adında):

```nginx
server {
    server_name panel.alanadin.com;
    root /var/www/panel;
    index index.php;

    # Varsayılan: hiçbir şey açılmaz
    location / { return 404; }
    location = / { try_files /index.php =404; }

    # Giriş noktaları
    location ~ ^/(index|api|asset|install|oauth|mcp)\.php$ {
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
        fastcgi_param HTTP_AUTHORIZATION $http_authorization;
        fastcgi_pass unix:/run/php/php8.3-fpm.sock;
    }

    # Yazı tipleri, giriş görseli, gerektiğinde yüklenen kütüphaneler
    location ~ ^/assets/.+\.(woff2|webp)$ { expires 1y; add_header Cache-Control "public, immutable"; }
    location ~ ^/assets/vendor/(exceljs|mermaid)-[0-9.]+\.min\.js$ { expires 1y; add_header Cache-Control "public, immutable"; }

    # Yapay zekâ bağlantısının keşif adresleri
    location ~ ^/\.well-known/oauth-protected-resource(/mcp\.php)?$ { rewrite ^ /oauth.php?meta=resource last; }
    location ~ ^/\.well-known/oauth-authorization-server { rewrite ^ /oauth.php?meta=server last; }

    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy no-referrer always;
    add_header X-Frame-Options DENY always;
}
```

`core/`, `storage/`, `uploads/`, `backups/`, `finance/`, `reports/` ve `config.php` bu kurallarla zaten kapalıdır. Bu klasörler PHP kullanıcısı tarafından yazılabilir olmalı (`chown -R www-data:www-data /var/www/panel`).

## İlk ayarlar

- **E-posta (SMTP)**: Sistem → Güvenlik ve e-posta → E-posta gönderimi. Şifre sıfırlama, davet ve güvenlik uyarıları için gerekir.
- **Güvenlik denetimi**: Sistem → Güvenlik denetimi önerilerini uygula (iki adımlı doğrulama, `install.php`'nin silinmesi vb.).
- **Ekip**: Kullanıcılar sayfasından davet et; Proje ayarları → Ekip'ten modül yetkilerini ver.
- **Yapay zekâ araştırması** (isteğe bağlı): Proje ayarları → Yapay zekâ; Gemini ve Tavily anahtarları projeye aittir.

## Güncelleme

Sistem → Güncelleme:

- **GitHub'dan**: depo adını (`kullanici/depo`) ve yalnızca okuma izni olan bir GitHub token'ı gir. Panel son yayını bulur, indirir, imzasını ve her dosyanın SHA-256 özetini doğrular.
- **Zip ile**: yayın zip'ini sayfaya bırak.

Her güncellemeden önce panelin kendisi yedeklenir; Sistem → Sürüm yedekleri'nden geri dönülür. Veritabanı geçişleri güncellemeden sonraki ilk açılışta kendiliğinden çalışır. `config.php`, yüklemeler ve veriler korunur.

Yalnız **imzalı** paketler kurulur: imza anahtarının açık parçası `core/config/update-keys.php`'de durur. Kendi sürümlerini yayınlayacaksan: [`YAYIN.md`](YAYIN.md).

## Yedek

- **Proje yedeği**: Proje ayarları → Veri → Proje yedeği (panolar, belgeler, görevler, finans, raporlar, görseller). Aynı yerden geri yüklenir.
- **Tam yedek**: Sistem → Tam yedek (bütün projeler, her biri ayrı zip).
- Veritabanının kendisini de barındırma panelinden düzenli yedekle.

## Sorun giderme

- **"Panel dosyaları yüklenemedi"**: kurtarma ekranındaki "Son sürümü kur" düğmesini kullan ya da yayın zip'ini Sistem → Zip ile güncelle'den yeniden kur.
- **Büyük PDF raporlar yüklenmiyor**: PHP `upload_max_filesize` ve `post_max_size` değerlerini en az `110M` yap.
- **Veritabanına bağlanamıyor**: kurulum ekranı hatanın nedenini Türkçe yazar (yanlış şifre, sunucu adı, yetki). Ayarları yeniden yapmak için yönetici olarak `install.php?yeniden=1` adresini aç (sihirbaz silindiyse zip'ten geri koy).
