<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiByeD0iMTQiIGZpbGw9IiMxNjE4MUQiLz48cmVjdCB4PSIxNCIgeT0iMTQiIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgcng9IjQiIGZpbGw9IiNGQTVEMzUiLz48cmVjdCB4PSIzNCIgeT0iMTQiIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgcng9IjQiIGZpbGw9IiNGQTVEMzUiIG9wYWNpdHk9Ii41NSIvPjxyZWN0IHg9IjE0IiB5PSIzNCIgd2lkdGg9IjE2IiBoZWlnaHQ9IjE2IiByeD0iNCIgZmlsbD0iI0ZBNUQzNSIgb3BhY2l0eT0iLjU1Ii8+PHJlY3QgeD0iMzQiIHk9IjM0IiB3aWR0aD0iMTYiIGhlaWdodD0iMTYiIHJ4PSI0IiBmaWxsPSIjRkE1RDM1Ii8+PC9zdmc+">
<title>Giriş · {{ $appName }}</title>
<script nonce="{{ $nonce }}">
/* Yeni tasarım varsayılan (v4.29, web/src/lib/motion.ts initEvo ile aynı): ?evo=0 eski görünüme döndürür ve hatırlanır, ?evo=1 yeniden açar */
(() => { let on = true; const q = new URLSearchParams(location.search).get('evo');
  try { const s = localStorage; if (q === '0') s.setItem('evo', '0'); else if (q === '1') s.removeItem('evo');
    on = q === '1' || (q !== '0' && s.getItem('evo') !== '0'); } catch (e) { on = q !== '0'; }
  if (on) document.documentElement.dataset.evo = ''; })();
</script>
<style nonce="{{ $nonce }}">
{!! $fonts !!}
@inline('css/login.css')
</style>
</head>
<body>
<p class="place" aria-hidden="true"><b>{{ $appName }}</b><span>Oyun stüdyosu paneli</span></p>
<main>
  <div class="brand"><span class="mark" aria-hidden="true">{{ $appInitial }}</span>{{ $appName }}</div>
@if ($shareBad)
  <h1>Bağlantı geçersiz</h1>
  <p>Bu paylaşım bağlantısının süresi dolmuş ya da kaldırılmış. Bağlantıyı gönderen kişiden yenisini iste.</p>
@else
  <h1 id="title">Panoya giriş</h1>
  <p id="hint">Panele hoş geldin. Kullanıcı adın ve şifrenle gir.</p>
  <form id="f" novalidate>
    <div id="step1">
      <div id="uw"><label for="u" id="lu">Kullanıcı adı</label>
      <input id="u" type="text" autocomplete="username webauthn" autocapitalize="none" spellcheck="false" required></div>
      <div id="pw"><div class="lrow"><label for="p" id="lp">Şifre</label><button class="link" id="fg" type="button" hidden>Şifremi unuttum</button></div>
      <input id="p" type="password" autocomplete="current-password" required></div>
      <div id="p2w" hidden><label for="p2" id="lp2">Şifre tekrar</label><input id="p2" type="password" autocomplete="new-password"></div>
      <div class="human" id="hw" data-state="idle" hidden>
        <button class="hbox" id="hb" type="button" role="checkbox" aria-checked="false" aria-labelledby="ht"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>
        <span class="htext"><b id="ht">Robot değilim</b><span id="hs">Kutuya dokun, kısa bir bulmaca çözülsün</span></span>
        <svg class="hshield" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v6c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6z"/><path d="M9 12l2 2 4-4"/></svg>
      </div>
    </div>
    <div id="step2" hidden>
      <label for="c">Doğrulama kodu</label>
      <input id="c" type="text" inputmode="numeric" autocomplete="one-time-code" placeholder="6 haneli kod ya da kurtarma kodu" spellcheck="false">
    </div>
    <p class="err" id="err" role="alert"></p>
    <p class="ok" id="ok" role="status"></p>
    <button id="go" type="submit">Giriş yap</button>
    <p class="back" id="bk" hidden><button class="link" id="back" type="button">Girişe dön</button></p>
    <div id="pkw" hidden>
      <p class="or">ya da</p>
      <button class="alt" id="pk" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M3 20c0-3.3 2.7-6 6-6 1.2 0 2.3.3 3.2.9"/><circle cx="17.5" cy="15.5" r="2.5"/><path d="M17.5 18v3.5M17.5 20h1.8"/></svg>Geçiş anahtarıyla gir</button>
    </div>
  </form>
  <p class="foot" id="foot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg><span id="sec">Bağlantı şifreli</span><span id="host"></span></p>
  <script nonce="{{ $nonce }}">
@inline('js/login.js')
  </script>
@endif
</main>
</body>
</html>
