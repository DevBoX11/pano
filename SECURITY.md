# Güvenlik

## Açık bildirmek

Bir güvenlik açığı bulduysan **herkese açık bir konu (issue) açma**. GitHub'da deponun **Security → Report a vulnerability** bölümünden özel olarak bildir. Bildirimde açığı yeniden üretme adımlarını ve etkisini yaz; elinden geldiğince kısa sürede yanıt verilir, düzeltme yayınlanınca adın (istersen) sürüm notlarına eklenir.

## Desteklenen sürümler

Yalnız son yayın güvenlik düzeltmesi alır. Panel güncellemeleri Sistem → Güncelleme'den tek adımda kurulur.

## Panelin güvenlik önlemleri

- Oturum çerezleri `HttpOnly`, `SameSite=Strict`; yazan isteklerde köken ve `X-Pano` başlığı denetimi.
- Sıkı CSP (satır içi betik ve stil yalnız nonce ile), `X-Frame-Options: DENY`.
- İki adımlı doğrulama (TOTP), geçiş anahtarı (WebAuthn), robot doğrulaması, hatalı girişte bekleme ve kilit, sızmış şifre denetimi (Have I Been Pwned, k-anonimlik).
- Hassas işlemlerde yeniden şifre; gizli ayarlar veritabanında şifreli.
- Projeler arası veri ayrımı her uçta testli (`ProjectIsolationTest`).
- Güncellemeler Ed25519 ile imzalı; her dosyanın SHA-256 özeti doğrulanır.
