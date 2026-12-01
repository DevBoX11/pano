<!doctype html>
{{-- Yeni tasarım varsayılan (v4.29). CSP bu sayfada satır içi betiğe izin vermez; geri dönüş ?evo=0 sunucuda okunur --}}
<html lang="tr"{!! request()->query('evo') === '0' ? '' : ' data-evo' !!}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiByeD0iMTQiIGZpbGw9IiMxNjE4MUQiLz48cmVjdCB4PSIxNCIgeT0iMTQiIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgcng9IjQiIGZpbGw9IiNGQTVEMzUiLz48cmVjdCB4PSIzNCIgeT0iMTQiIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgcng9IjQiIGZpbGw9IiNGQTVEMzUiIG9wYWNpdHk9Ii41NSIvPjxyZWN0IHg9IjE0IiB5PSIzNCIgd2lkdGg9IjE2IiBoZWlnaHQ9IjE2IiByeD0iNCIgZmlsbD0iI0ZBNUQzNSIgb3BhY2l0eT0iLjU1Ii8+PHJlY3QgeD0iMzQiIHk9IjM0IiB3aWR0aD0iMTYiIGhlaWdodD0iMTYiIHJ4PSI0IiBmaWxsPSIjRkE1RDM1Ii8+PC9zdmc+">
<title>{{ $appName }} kurulumu</title>
<style>
{!! $fonts !!}
@inline('css/install.css')
</style>
</head>
<body>
<main>
  <div class="brand"><span class="mark" aria-hidden="true">{{ $appInitial }}</span>{{ $appName }}<span>{{ $version }} kurulumu</span></div>

@if ($done)
  <section class="card">
    <h1>Kurulum tamamlandı</h1>
    <div class="box ok">Veritabanı bağlandı, tablolar hazır{{ $accountCreated ? ' ve hesabın oluşturuldu' : '' }}.</div>
    @foreach ($notes as $note)
      <div class="box info">{{ $note }}</div>
    @endforeach
    @if ($manualConfig !== '')
      <textarea readonly aria-label="config.php içeriği">{{ $manualConfig }}</textarea>
    @endif
    @if ($manualConfig !== '')
      <p><strong>Güvenlik için son adım:</strong> Dosya Yöneticisi'nde <b>install.php</b> dosyasını sil. Panel onsuz da çalışır.</p>
    @endif
    <a class="btn" href="./">Panoyu aç</a>
  </section>

@elseif ($locked)
  <section class="card">
    <h1>Kurulum kilitli</h1>
    <div class="box bad">Panelin ayar dosyası (config.php) var ama veritabanına şu an ulaşılamıyor.</div>
    <p>Güvenlik için bu sayfa var olan ayarları giriş yapmadan değiştirmez. Önce birkaç dakika bekleyip <a href="./">paneli</a> tekrar aç; sunucudaki geçici bir sorun olabilir.</p>
    <p>Veritabanı bilgilerin gerçekten değiştiyse: hPanel &gt; Dosya Yöneticisi'nde <b>config.php</b> dosyasının adını <b>config.eski.php</b> yap, sonra bu sayfayı yenile ve yeni bilgileri gir. Verilerin silinmez.</p>
  </section>

@elseif ($installed && ! $force)
  <section class="card">
    <h1>Panel zaten kurulu</h1>
    @if ($signedIn)
      <p class="muted">Veritabanı bağlantısı çalışıyor, hesap: <b>{{ $existingUser }}</b>.</p>
    @endif
    <p>Güvenlik için <b>install.php</b> dosyasını sil. Panelde Sistem ve güncelleme bölümündeki Güvenlik denetimi bunu tek tıkla yapar.</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <a class="btn" href="./">Panoyu aç</a>
      @if ($admin)
        <a class="btn ghost" href="?yeniden=1">Ayarları yeniden yap</a>
      @endif
    </div>
  </section>

@else
  <section class="card">
    <h1>{{ $force ? 'Ayarları yeniden yap' : 'Panelini kur' }}</h1>
    <p class="muted">Üç adım: veritabanı bilgilerini gir, panel hesabını oluştur, kaydet. Bu sayfa her şeyi kendisi kontrol edip kurar.</p>
    @if ($configError !== '')
      <div class="box bad"><b>Şu anki ayarlar çalışmıyor:</b> {{ $configError }}</div>
    @endif
    @foreach (['form', 'db'] as $key)
      @isset($errors[$key])
        <div class="box bad">{{ $errors[$key] }}</div>
      @endisset
    @endforeach
  </section>

  <section class="card">
    <h2>Sunucu kontrolü</h2>
    <ul class="checks">
      @foreach ($checks as $check)
        <li class="{{ $check['ok'] ? '' : ($check['required'] ? 'bad' : 'warn') }}"><span>{{ $check['name'] }}</span>@unless ($check['ok'])<small>{{ $check['fix'] }}</small>@endunless</li>
      @endforeach
    </ul>
    @if ($blocking)
      <div class="box bad">Kırmızı işaretli maddeler düzelmeden kurulum yapılamaz. Düzelttikten sonra bu sayfayı yenile.</div>
    @endif
  </section>

  @unless ($blocking)
  <form class="card" method="post" autocomplete="off" novalidate>
    <input type="hidden" name="csrf" value="{{ $csrf }}">
    <h2>1. Veritabanı</h2>
    <p class="hint">Barındırma panelinde oluşturduğun MySQL / MariaDB veritabanının bilgileri (Hostinger'da hPanel &gt; Veritabanları). Bazı firmalarda ad <b>u123456789_</b> gibi bir ekle başlar; tam halini yaz.</p>
    <div class="row2">
      <div class="f"><label for="db_name">Veritabanı adı</label><input type="text" id="db_name" name="db_name" value="{{ $values['db_name'] }}" placeholder="u123456789_pano" spellcheck="false" autocapitalize="none" required>
        @isset($errors['db_name'])<span class="err">{{ $errors['db_name'] }}</span>@endisset</div>
      <div class="f"><label for="db_user">Kullanıcı adı</label><input type="text" id="db_user" name="db_user" value="{{ $values['db_user'] }}" placeholder="u123456789_pano" spellcheck="false" autocapitalize="none" required>
        @isset($errors['db_user'])<span class="err">{{ $errors['db_user'] }}</span>@endisset</div>
    </div>
    <div class="f"><label for="db_pass">Veritabanı şifresi</label><input type="password" id="db_pass" name="db_pass" autocomplete="new-password" @if ($hasConfig) placeholder="Boş bırakırsan kayıtlı şifre kullanılır" @endif>
      @isset($errors['db_pass'])<span class="err">{{ $errors['db_pass'] }}</span>@endisset</div>
    <div class="f"><label for="db_host">Sunucu</label><input type="text" id="db_host" name="db_host" value="{{ $values['db_host'] }}" spellcheck="false">
      <span class="hint">Çoğu barındırmada "localhost" olarak kalır.</span></div>

    <h2 style="margin-top:8px">2. Panel hesabın</h2>
    <p class="hint">Panoya girerken kullanacağın bilgiler. Şifre en az 10 karakter olmalı; uzun bir cümle en iyisidir. Veritabanında zaten bir hesap varsa korunur ve bu alanlar atlanır.</p>
    <div class="f"><label for="username">Kullanıcı adı</label><input type="text" id="username" name="username" value="{{ $values['username'] }}" autocomplete="username" spellcheck="false" autocapitalize="none">
      @isset($errors['username'])<span class="err">{{ $errors['username'] }}</span>@endisset</div>
    <div class="row2">
      <div class="f"><label for="pw1">Şifre</label><input type="password" id="pw1" name="pw1" autocomplete="new-password">
        @isset($errors['pw1'])<span class="err">{{ $errors['pw1'] }}</span>@endisset</div>
      <div class="f"><label for="pw2">Şifre tekrar</label><input type="password" id="pw2" name="pw2" autocomplete="new-password">
        @isset($errors['pw2'])<span class="err">{{ $errors['pw2'] }}</span>@endisset</div>
    </div>

    <h2 style="margin-top:8px">3. Panel</h2>
    <p class="hint">Giriş sayfasında, menüde ve e-postalarda görünen ad ile ilk projenin adı. İkisi de sonradan değiştirilebilir. Veritabanında zaten bir hesap varsa atlanır.</p>
    <div class="row2">
      <div class="f"><label for="app_name">Panel adı</label><input type="text" id="app_name" name="app_name" value="{{ $values['app_name'] }}" maxlength="40" placeholder="Stüdyo Paneli">
        @isset($errors['app_name'])<span class="err">{{ $errors['app_name'] }}</span>@endisset</div>
      <div class="f"><label for="project_name">İlk proje adı</label><input type="text" id="project_name" name="project_name" value="{{ $values['project_name'] }}" maxlength="80" placeholder="İlk proje">
        @isset($errors['project_name'])<span class="err">{{ $errors['project_name'] }}</span>@endisset</div>
    </div>

    <h2 style="margin-top:8px">4. Kaydet</h2>
    <label class="check"><input type="checkbox" name="reset" value="1"> <span>Sıfırdan başla: veritabanındaki eski pano tablolarını sil.<br><span class="hint">Panodaki her şey ve hesap silinir. Sadece önceki kurulum bozulduysa işaretle.</span></span></label>
    <button class="btn" type="submit">Kur ve kaydet</button>
  </form>
  @endunless
@endif
</main>
</body>
</html>
