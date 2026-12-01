/** Klasik arayüzle aynı Türkçe etiketler. */
export const ROLE_NAMES: Record<string, string> = { admin: 'Sistem yöneticisi', user: 'Kullanıcı' };
export const ROLE_HINT: Record<string, string> = {
  admin: 'Kullanıcıları, projeleri, güncellemeyi ve sistemi yönetir',
  user: 'Üyesi olduğu projelerde, verilen yetkilerle çalışır',
};
export const SESS_METHOD: Record<string, string> = {
  password: 'şifre',
  totp: 'şifre + 2FA',
  recovery: 'kurtarma kodu',
  passkey: 'geçiş anahtarı',
  setup: 'ilk kurulum',
};

export type Tone = 'success' | 'danger' | 'info' | 'muted';
const LOG_LABEL: Record<string, [string, Tone]> = {
  login_ok: ['Giriş yapıldı', 'success'],
  fin_add: ['Finans kaydı eklendi', 'success'],
  fin_edit: ['Finans kaydı düzenlendi', 'info'],
  fin_delete: ['Finans kaydı silindi', 'danger'],
  fin_status: ['Finans kaydının durumu değişti', 'info'],
  fin_stamp: ['Finans kaydı onaylandı', 'success'],
  app_name_change: ['Panel adı değiştirildi', 'info'],
  report_key_create: ['Rapor anahtarı oluşturuldu', 'info'],
  report_key_revoke: ['Rapor anahtarı iptal edildi', 'danger'],
  report_key_fail: ['Geçersiz rapor anahtarı denendi', 'danger'],
  report_add: ['Rapor yüklendi', 'muted'],
  report_delete: ['Rapor silindi', 'danger'],
  approval_add: ['Onaylı değişiklik eklendi', 'muted'],
  approval_delete: ['Onaylı değişiklik silindi', 'danger'],
  fin_unstamp: ['Finans kaydının onayı kaldırıldı', 'danger'],
  fin_file: ['Finans belgesi eklendi', 'muted'],
  fin_file_delete: ['Finans belgesi silindi', 'muted'],
  fin_account: ['Hesap planı değişti', 'info'],
  fin_rate_settings: ['Kur ayarı değişti', 'info'],
  login_fail: ['Hatalı giriş denemesi', 'danger'],
  logout: ['Çıkış yapıldı', 'info'],
  setup: ['Hesap oluşturuldu', 'success'],
  save: ['Pano kaydedildi', 'muted'],
  upload: ['Görsel yüklendi', 'muted'],
  update: ['Güncelleme yapıldı', 'success'],
  rollback: ['Önceki sürüme dönüldü', 'info'],
  gh_connect: ['GitHub bağlandı', 'info'],
  gh_disconnect: ['GitHub bağlantısı kaldırıldı', 'info'],
  restore: ['Pano eski haline döndürüldü', 'info'],
  password_change: ['Şifre değiştirildi', 'info'],
  password_reset: ['Şifre e-postayla sıfırlandı', 'info'],
  reset_request: ['Şifre sıfırlama istendi', 'muted'],
  reset_sent: ['Sıfırlama bağlantısı gönderildi', 'muted'],
  email_change: ['E-posta adresi değişti', 'info'],
  mail_settings: ['E-posta ayarları değişti', 'info'],
  mail_test: ['Deneme e-postası gönderildi', 'muted'],
  reauth: ['Şifre yeniden doğrulandı', 'muted'],
  reauth_fail: ['Şifre doğrulaması başarısız', 'danger'],
  ai_key_set: ['Yapay zekâ anahtarı eklendi', 'info'],
  ai_key_removed: ['Yapay zekâ anahtarı kaldırıldı', 'muted'],
  mail_fail: ['E-posta gönderilemedi', 'danger'],
  totp_on: ['İki adımlı doğrulama açıldı', 'success'],
  totp_off: ['İki adımlı doğrulama kapatıldı', 'danger'],
  project_create: ['Proje oluşturuldu', 'info'],
  project_rename: ['Projenin adı değişti', 'info'],
  project_owner_add: ['Projeye sahip eklendi', 'info'],
  ai_connect: ['Yapay zekâ asistanı bağlandı', 'info'],
  ai_revoke: ['Yapay zekâ bağlantısı kesildi', 'info'],
  full_backup_download: ['Tam yedek indirildi', 'info'],
  member_add: ['Projeye üye eklendi', 'info'],
  member_update: ['Üyenin yetkisi değişti', 'info'],
  member_remove: ['Üye projeden çıkarıldı', 'danger'],
  project_update: ['Proje ayarı değişti', 'info'],
  project_freeze: ['Proje donduruldu', 'danger'],
  project_unfreeze: ['Proje yeniden açıldı', 'info'],
  project_delete: ['Proje silindi', 'danger'],
  user_add: ['Kullanıcı eklendi', 'info'],
  user_update: ['Kullanıcı güncellendi', 'info'],
  user_delete: ['Kullanıcı silindi', 'danger'],
  share_create: ['Paylaşım bağlantısı oluşturuldu', 'info'],
  share_revoke: ['Paylaşım bağlantısı kaldırıldı', 'info'],
  backup_download: ['Veri yedeği indirildi', 'muted'],
  backup_restore: ['Yedekten geri yüklendi', 'info'],
  passkey_add: ['Geçiş anahtarı eklendi', 'success'],
  passkey_delete: ['Geçiş anahtarı silindi', 'info'],
  session_revoke: ['Oturum kapatıldı', 'info'],
  sec_fix: ['Güvenlik düzeltmesi', 'info'],
  doc_restore: ['Belge eski haline döndürüldü', 'info'],
};
export const logLabel = (e: string): [string, Tone] => LOG_LABEL[e] || [e, 'muted'];

export const fmtSize = (n: number) => (n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const rtf = new Intl.RelativeTimeFormat('tr', { numeric: 'auto' });
/** "3 dakika önce" gibi. */
export function ago(d: Date) {
  const s = (d.getTime() - Date.now()) / 1000;
  const a = Math.abs(s);
  if (a < 45) return 'az önce';
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  if (a < 86400 * 30) return rtf.format(Math.round(s / 86400), 'day');
  return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}
