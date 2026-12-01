<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>Yapay zekâ bağlantısı · {{ $appName }}</title>
<style nonce="{{ $nonce }}">
{!! $fonts !!}
@inline('css/login.css')
main { max-width: 520px; }
fieldset { border: 0; margin: 14px 0 0; padding: 0; }
legend { font-weight: 600; font-size: 13px; margin-bottom: 6px; }
.grid { display: grid; grid-template-columns: 1fr auto; gap: 6px 12px; align-items: center; }
.grid label { margin: 0; }
select { font: inherit; font-size: 13px; padding: 6px 8px; border-radius: 9px; border: 1px solid rgba(0,0,0,.15); background: rgba(255,255,255,.7); color: inherit; }
.check { display: flex; gap: 8px; align-items: flex-start; font-size: 13px; margin-top: 12px; }
.check input { width: auto; margin-top: 2px; }
.note { font-size: 12.5px; opacity: .8; margin-top: 8px; }
.err { color: #c0392b; font-size: 13px; margin-top: 10px; }
.row { display: flex; gap: 10px; margin-top: 18px; }
.row button { flex: 1; }
.who { font-size: 13px; margin-top: 4px; }
@media (prefers-color-scheme: dark) { select { background: rgba(255,255,255,.08); border-color: rgba(255,255,255,.15); } .err { color: #ff8a7a; } }
</style>
</head>
<body>
<main>
@if ($mode === 'consent')
  <h1>{{ $client }} panele bağlanmak istiyor</h1>
  <p>İzin verirsen <b>{{ $client }}</b>, senin adına (<b>{{ $user }}</b>) seçtiğin projede ve aşağıdaki yetkilerle çalışır. Yaptığı her iş kayıtlarda "{{ $user }} · {{ $client }} ile" diye görünür.</p>
  <p class="who">Dönüş adresi: <b>{{ $host }}</b></p>
  @if (count($projects) === 0)
    <p class="err">Üyesi olduğun açık bir proje yok.</p>
  @else
  <form method="post" novalidate>
    <input type="hidden" name="csrf" value="{{ $csrf }}">
    <label for="project">Proje</label>
    <select id="project" name="project">
      @foreach ($projects as $p)
        <option value="{{ $p['id'] }}">{{ $p['name'] }}{{ $p['owner'] ? ' · sahip' : '' }}</option>
      @endforeach
    </select>
    <fieldset>
      <legend>Asistanın yetkileri</legend>
      <div class="grid">
        @foreach ($modules as $m)
          <label for="perm-{{ $m['key'] }}">{{ $m['label'] }}</label>
          <select id="perm-{{ $m['key'] }}" name="perm[{{ $m['key'] }}]">
            <option value="delete">Siler</option>
            <option value="edit">Düzenler</option>
            <option value="view" selected>Görür</option>
            <option value="none">Yok</option>
          </select>
        @endforeach
      </div>
      <p class="note">Senin yetkinden fazlası verilmez. Şifre isteyen işler (anahtar oluşturma, üye ekleme, yedekten geri yükleme) asistana hiç açılmaz.</p>
    </fieldset>
    @if (collect($projects)->contains('owner', true))
      <label class="check"><input type="checkbox" name="owner_actions" value="1"> Sahip işleri de (hesap planı, ekip, rapor silme…): yalnız sahibi olduğun projede geçerli</label>
    @endif
    @if ($needPassword)
      <label for="password">Şifren (onay için)</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required>
    @endif
    @if ($error !== '')
      <p class="err" role="alert">{{ $error }}</p>
    @endif
    <div class="row">
      <button type="submit" name="decision" value="deny" class="alt">Vazgeç</button>
      <button type="submit" name="decision" value="allow" id="go">İzin ver</button>
    </div>
  </form>
  @endif
@elseif ($mode === 'redirect')
  <h1>{{ $allowed ? 'İzin verildi' : 'Vazgeçildi' }}</h1>
  <p>Asistana dönülüyor. Sayfa kendiliğinden açılmazsa <a id="back" href="{{ $url }}">buraya bas</a>.</p>
  <script nonce="{{ $nonce }}">location.replace(document.getElementById('back').href);</script>
@else
  <h1>Bağlantı kurulamadı</h1>
  <p>{{ $message }}</p>
@endif
</main>
</body>
</html>
