# Rapor API

Rapor aracı panele günlük PDF rapor ve onaylı değişiklik gönderir. Anahtar: panelde **Sistem → Program erişimi → Rapor anahtarları**. Anahtar bir kez gösterilir; sunucuda yalnızca SHA-256 özeti saklanır.

Her istek HTTPS, `POST` ve şu başlıkla gelir:

```
Authorization: Bearer mgr_…
```

Anahtar yalnızca bu iki uçta geçer. Bu uçlarda oturum, iki adımlı doğrulama ve köken (`X-Pano`, `Origin`) denetimi yoktur; yerine anahtar denetlenir. Başka bir işleme anahtarla istek gelirse `403` döner.

## 1. Rapor ekle: `api.php?action=report_add`

`multipart/form-data`:

| Alan | Kural |
|---|---|
| `file` | Yalnızca PDF, en çok 100 MB (sunucunun PHP yükleme sınırı da en az bu kadar olmalı; bkz. aşağı). İçerik denetlenir: ilk 1024 baytta `%PDF-`, içerik türü `application/pdf`, son 2 KB'ta `%%EOF` |
| `date` | `YYYY-MM-DD`, takvimde var olan bir gün |
| `title` | Boş olamaz, en çok 200 karakter |
| `topics` | JSON dizi: `[{"name":"Harita","items":["…"]}]`. En çok 30 konu, konu başına 50 madde. Boş bırakılabilir |

Aynı günün raporu yeniden gelirse eski PDF sürüm olarak saklanır (rapor başına en çok 20 eski sürüm). Aynı PDF ikinci kez gelirse yeni sürüm açılmaz; yalnızca başlık ve konular güncellenir.

Yanıt: `{"ok":true,"id":12,"url":"https://…/api.php?action=report_file&id=12","version":2,"replaced":true}`

`url` yalnızca panele giriş yapmış kullanıcıya PDF'i verir.

## 2. Onaylı değişiklik ekle: `api.php?action=approval_add`

`Content-Type: application/json`:

```json
{"date":"2026-11-25","topic":"Harita","summary":"Kıyı yolu genişletildi","commit":"a1b2c3d","key":"rapor-2026-11-25:harita:1"}
```

| Alan | Kural |
|---|---|
| `date` | `YYYY-MM-DD` |
| `topic` | Boş olamaz, en çok 60 karakter |
| `summary` | Boş olamaz, en çok 500 karakter |
| `commit` | İsteğe bağlı; 7–40 karakterlik git özeti (0-9, a-f) |
| `key` | Zorunlu, 1–100 karakter: harf, rakam, `.` `_` `:` `-`. Aynı `key` ikinci kez gelirse yeni kayıt açılmaz |

Yanıt: `{"ok":true,"id":34}`. Tekrar gelen `key` için: `{"ok":true,"id":34,"duplicate":true}`

## Sunucu yükleme sınırı

PHP'nin `upload_max_filesize` ve `post_max_size` değerleri 100 MB'tan küçükse büyük PDF'ler sunucuya hiç ulaşmaz. Hostinger'da hPanel → **PHP Yapılandırması** → PHP seçenekleri bölümünden ikisini de en az `110M` yap. Panelde Sistem → Rapor anahtarları kartı sunucunun şu anki sınırını gösterir.

## Hatalar

Gövde her zaman `{"ok":false,"error":"…"}`:

| Kod | Ne zaman |
|---|---|
| 400 | Eksik ya da hatalı alan |
| 401 | Anahtar yok, geçersiz ya da iptal edilmiş |
| 403 | Anahtar bu iki uç dışında kullanıldı |
| 405 | POST dışında istek |
| 409 | Aynı günün raporu aynı anda iki istekle yükleniyor |
| 413 | PDF 100 MB'tan büyük ya da sunucunun PHP yükleme sınırını aşıyor |
| 415 | Dosya PDF değil ya da eksik |
| 429 | Hız sınırı: anahtar başına dakikada 30 istek, saatte 60 rapor; adres başına 10 dakikada 10 hatalı anahtar |

Her gönderim, anahtar oluşturma, iptal ve hatalı deneme **Kayıtlar**'a yazılır.
