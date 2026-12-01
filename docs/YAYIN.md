# Sürüm yayını

Panel yalnız **imzalı** paketleri kurar. Paketi CI imzalar; panel imzayı `core/config/update-keys.php`'deki açık anahtarla doğrular.

## Her sürümde

1. `core/config/pano.php` → `'version'` değerini artır (yeni tablo/sütun varsa `'schema'` da +1).
2. `build.py` → `CHANGES` sözlüğünün başına sürüm maddeleri (kullanıcının anlayacağı dille).
3. `src/roadmap.json` → yeni sürüm en üste (`"current": true`), öncekinin `current`'ı kalkar.
4. `main`'e gönder. CI testleri çalıştırır, paketi üretir, imzalar, imzayı doğrular ve `vX.Y.Z` yayınını açar. Aynı sürüm zaten yayındaysa yayın atlanır.

## Kendi çatalın (fork) için imza anahtarı

Bu depodaki anahtar yalnız bu deponun yayınlarını imzalar. Kendi sürümlerini yayınlayacaksan kendi anahtar çiftini üret:

```bash
php -r '$k=sodium_crypto_sign_keypair(); echo "GİZLİ (GitHub secret PANO_SIGNING_KEY):\n", base64_encode($k), "\n\nAÇIK (core/config/update-keys.php):\n", base64_encode(sodium_crypto_sign_publickey($k)), "\n";'
```

1. **Gizli** değeri deponun Settings → Secrets and variables → Actions bölümüne `PANO_SIGNING_KEY` adıyla ekle. Hiçbir dosyaya, sohbete ya da günlüğe yazma.
2. **Açık** değeri `core/config/update-keys.php` listesine ekle (anahtarı değiştiriyorsan eskisini bir sürüm daha listede tut, sonra çıkar: kurulu paneller yeni anahtarı ancak onu içeren sürümü kurunca tanır).
3. Kurulu panellerde Sistem → Güncelleme'ye kendi depo adını ve token'ını gir.

## Site takibi (isteğe bağlı)

`.github/workflows/uptime.yml` saatte bir panelin `api.php?action=status` adresini yoklar, erişilemezse ya da SSL sertifikasının bitmesine 14 günden az kalırsa bir konu (issue) açar. Çalışması için deponun Settings → Secrets and variables → Actions → **Variables** bölümüne `PANEL_HOST` (ör. `panel.alanadin.com`) ekle; tanımlı değilse iş atlanır.
