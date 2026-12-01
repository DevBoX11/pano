// Yükleme denetimi: dosyalardan biri gelmediyse (sunucu meşgulse) sayfa kendini 3 kez yeniler,
// olmazsa panel kodundan bağımsız bir kurtarma ekranı gösterir (oradan son sürüm de kurulabilir).
document.addEventListener('DOMContentLoaded', function () {
  var cssOk = getComputedStyle(document.documentElement).getPropertyValue('--pano-css-ok').trim() === '1';
  var ss = { get: function (k) { try { return sessionStorage.getItem(k); } catch (x) { return null; } }, set: function (k, v) { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (x) {} } };
  if (window.__panoOk && cssOk) { ss.set('pano-retry', null); return; }
  var n = +(ss.get('pano-retry') || 0);
  var box = document.createElement('div');
  box.setAttribute('role', 'alert');
  box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:24px;background:#EEF3F1;color:#1D2B28;font:15px/1.5 Figtree,system-ui,sans-serif';
  var card = document.createElement('div');
  card.style.cssText = 'width:min(420px,100%);background:#fff;border:1px solid #D5DFDB;border-radius:18px;padding:24px;box-shadow:0 18px 50px -24px rgba(10,30,26,.35);display:grid;gap:12px';
  box.appendChild(card);
  function el(tag, text, css) { var x = document.createElement(tag); if (text) x.textContent = text; if (css) x.style.cssText = css; card.appendChild(x); return x; }
  var btnCss = 'height:42px;border:0;border-radius:11px;background:#2A7A83;color:#fff;font:600 15px Figtree,system-ui,sans-serif;cursor:pointer';
  if (n < 3) {
    ss.set('pano-retry', String(n + 1));
    el('b', 'Panel yükleniyor…', 'font-size:18px');
    el('p', 'Sunucu şu an meşgul, dosyalar tekrar isteniyor (' + (n + 1) + '/3).', 'margin:0;color:#5E6F6B');
    document.body.appendChild(box);
    setTimeout(function () { location.reload(); }, 900 * (n + 1));
    return;
  }
  ss.set('pano-retry', null);
  el('b', 'Panel dosyaları yüklenemedi', 'font-size:18px');
  el('p', 'Sunucu birkaç kez üst üste meşgul yanıt verdi. Verilerin güvende; bu sadece sayfanın açılışıyla ilgili. Biraz bekleyip tekrar dene.', 'margin:0;color:#5E6F6B');
  var errs = (window.__panoErrors || []).slice(0, 3);
  if (errs.length) el('pre', errs.join('\n'), 'margin:0;padding:10px 12px;border-radius:10px;background:#F4F1EC;color:#7A3B2E;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;word-break:break-word');
  var again = el('button', 'Tekrar dene', btnCss);
  again.onclick = function () { location.reload(); };
  el('hr', '', 'border:0;border-top:1px solid #D5DFDB;margin:6px 0');
  el('b', 'Son sürümü buradan kur', 'font-size:15px');
  el('p', 'Panel GitHub ile bağlıysa son sürümü bu ekrandan kurabilirsin (sadece yönetici).', 'margin:0;color:#5E6F6B;font-size:13.5px');
  var pw = el('input', '', 'height:42px;border:1px solid #D5DFDB;border-radius:11px;padding:0 12px;font:inherit');
  pw.type = 'password'; pw.placeholder = 'Panel şifren'; pw.autocomplete = 'current-password';
  var go = el('button', 'Son sürümü kur', btnCss + ';background:#1D2B28');
  var msg = el('p', '', 'margin:0;font-size:13.5px;color:#B3402E');
  function call(action, body) {
    return fetch('api.php?action=' + action, { method: 'POST', credentials: 'same-origin', headers: { 'X-Pano': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'Sunucu yanıtı okunamadı (kod ' + r.status + ').' }; }); })
      .then(function (j) { if (!j || j.ok === false) throw new Error((j && j.error) || 'Bir sorun oluştu.'); return j; });
  }
  go.onclick = function () {
    go.disabled = true; msg.style.color = '#5E6F6B'; msg.textContent = 'GitHub’dan indiriliyor…';
    call('gh_download').then(function () { msg.textContent = 'Kuruluyor…'; return call('update_apply', { password: pw.value }); })
      .then(function (r) { msg.style.color = '#4F7F2A'; msg.textContent = 'v' + r.version + ' kuruldu. Sayfa yenileniyor…'; setTimeout(function () { location.href = './?v=' + encodeURIComponent(r.version); }, 1200); })
      .catch(function (x) { msg.style.color = '#B3402E'; msg.textContent = x.message; go.disabled = false; });
  };
  document.body.appendChild(box);
});
