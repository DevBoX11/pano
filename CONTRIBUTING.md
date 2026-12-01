# Katkı

Katkın için teşekkürler. Kısa kurallar:

- **Önce konuş**: büyük bir değişiklik için önce bir konu (issue) aç. Büyük işler `docs/superpowers/specs/` altında kısa bir tasarım belgesiyle başlar.
- **Dil**: arayüz metinleri, belgeler ve commit mesajları Türkçe ve sade.
- **Testler**: her değişiklik test ister. Sunucu için `core/tests`, arayüz için `web/src/**/*.test.ts`, ekran akışı için `web/e2e` (erişilebilirlik denetimi dahil). Yeni proje ucu `ProjectIsolationTest` tablosuna, yeni yapay zekâ aracı `->tool()` ya da `->noTool()` ile `routes/actions.php`'ye girer.
- **Bağımlılık**: gerekmedikçe yeni paket ekleme. Ticari kod ya da varlık kopyalama.
- **Güvenlik**: CSP'yi gevşetme; sırları (anahtar, token, şifre) koda, teste, günlüğe yazma.
- **Arayüz**: `docs/DESIGN.md` ve `docs/MOTION.md` kurallarına uy; değişikliği `docs/ARAYUZ.md`'ye işle. Yapısal değişikliği (yeni modül, tablo, uç) `CLAUDE.md`'ye işle.
- **Gönderme öncesi**: `docs/GELISTIRME.md`'deki test ve kod düzeni komutları temiz geçmeli.

Çekme isteği (pull request) açıklamasında neyi, neden değiştirdiğini ve nasıl denediğini yaz.
