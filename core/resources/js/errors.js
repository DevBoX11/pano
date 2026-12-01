// Yeni arayüz: açılışta oluşan hataları toplar (kurtarma ekranı bunları gösterir).
window.__panoErrors = [];
addEventListener('error', function (e) {
  var t = e.target;
  window.__panoErrors.push(t && t !== window && (t.src || t.href)
    ? 'Dosya yüklenemedi: ' + String(t.src || t.href).replace(/.*[?&]f=([^&]+).*/, function (_, f) { return decodeURIComponent(f); })
    : String(e.message || e.error || 'Bilinmeyen hata'));
}, true);
addEventListener('unhandledrejection', function (e) {
  window.__panoErrors.push('Hata: ' + String(e.reason && e.reason.message || e.reason));
});
