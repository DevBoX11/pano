# Yapay zekâ bağlantısı (Claude, ChatGPT)

Panel bir **MCP sunucusu** sunar. Asistan senin hesabınla, seçtiğin projede ve verdiğin yetkiyle çalışır.

- Adres: `https://<panel adresi>/mcp.php` (Hesabım → Yapay zekâ bağlantıları'nda kopyalanabilir)
- Kimlik: OAuth 2.1 (PKCE S256, dinamik kayıt ya da istemci kimlik belgesi). Sunucu: `oauth.php`.
- Keşif: `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server` (`.htaccess` → `oauth.php`).

## Bağlanma

1. **Claude:** Ayarlar → Bağlayıcılar → Özel bağlayıcı ekle → adresi yapıştır → Bağlan.
2. **ChatGPT:** Ayarlar → Uygulamalar → Geliştirici modu → Uygulama oluştur → adres, kimlik doğrulama OAuth.
3. Panelin izin ekranı açılır: giriş yap, projeyi ve modül yetkilerini seç, şifrenle onayla.

## Güvenlik

- Asistanın yetkisi kişinin yetkisini aşamaz; her çağrıda yeniden hesaplanır (kişinin yetkisi düşerse asistanınki de düşer).
- Şifre isteyen işler, ekip/anahtar/cihaz yönetimi, dosya indirme ve yükleme asistana kapalıdır.
- Yaptığı her iş kayıtlarda ve zilde "Kişi · Asistan ile" görünür.
- Bağlantı Hesabım'dan (kişi) ya da Proje ayarları'ndan (sahip) kesilir.
- Belirteçler: erişim 1 saat, yenileme 30 gün ve her kullanımda döner; yalnızca özetleri saklanır.
- Dakikada 120 araç çağrısı.

## Araçlar

Her proje ucu `core/routes/actions.php`'de `->tool('açıklama', [girdiler])` ile araçtır ya da `->noTool('neden')` ile kapalıdır.
`McpTest::test_every_project_action_is_a_tool_or_says_why_not` eksik işareti yakalar: yeni menü eklendiğinde asistana açılması zorunlu olarak düşünülür.
Asistan için kolay araçlar: `board_add_cards`, `board_update_card`, `board_delete_cards`, `task_add`, `task_update`, `task_delete`, `gdd_section_update`.
