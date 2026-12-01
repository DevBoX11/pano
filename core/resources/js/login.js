(() => {
  const $ = id => document.getElementById(id);
  let step = 'login';
  const api = async (action, body) => {
    const res = await fetch('api.php?action=' + action, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
      headers: body ? { 'X-Pano': '1', 'Content-Type': 'application/json' } : { 'X-Pano': '1' }, body: body ? JSON.stringify(body) : undefined });
    let j = null; try { j = await res.json(); } catch (e) { j = null; }
    if (!j) throw new Error('Sunucuya ulaşılamadı. Biraz sonra tekrar dene.');
    if (!res.ok || j.ok === false) { const e = new Error(j.error || 'Bir sorun oluştu.'); e.code = j.code; throw e; }
    return j;
  };
  // yeni tasarımın alt satırı: hangi panele girildiği; "şifreli" yalnız gerçekten https ise yazılır
  $('host').textContent = location.host;
  if (location.protocol !== 'https:') $('foot').dataset.plain = '';
  const params = new URLSearchParams(location.search);
  const resetToken = params.get('sifirla') || '';
  let resetOn = false;
  const TEXT = {
    login: ['Giriş yap', 'Panele hoş geldin. Kullanıcı adın ve şifrenle gir.', 'Giriş yap'],
    setup: ['Hesabını oluştur', 'Panelin ilk hesabını oluştur. Şifre en az 10 karakter olmalı; uzun bir cümle en iyisidir.', 'Hesabı oluştur'],
    '2fa': ['İki adımlı doğrulama', 'Doğrulama uygulamandaki 6 haneli kodu yaz.', 'Doğrula'],
    forgot: ['Şifremi unuttum', 'Kullanıcı adını ya da hesabına kayıtlı e-posta adresini yaz. Şifreni sıfırlaman için bir bağlantı göndereceğiz.', 'Bağlantı gönder'],
    reset: ['Yeni şifre belirle', 'Yeni şifreni iki kez yaz. En az 10 karakter olmalı; uzun bir cümle en iyisidir.', 'Şifreyi kaydet'],
  };
  const show = s => {
    step = s;
    $('step1').hidden = s === '2fa'; $('step2').hidden = s !== '2fa';
    $('uw').hidden = s === 'reset'; $('pw').hidden = s === 'forgot';
    $('p2w').hidden = s !== 'setup' && s !== 'reset';
    $('hw').hidden = !humanOn || s === 'reset';
    $('fg').hidden = s !== 'login' || !resetOn;
    $('bk').hidden = s !== 'forgot' && s !== 'reset';
    if (s !== 'login') $('pkw').hidden = true;
    $('lu').textContent = s === 'forgot' ? 'Kullanıcı adı ya da e-posta' : 'Kullanıcı adı';
    $('lp').textContent = s === 'reset' ? 'Yeni şifre' : 'Şifre';
    $('lp2').textContent = s === 'reset' ? 'Yeni şifre (tekrar)' : 'Şifre tekrar';
    $('u').autocomplete = s === 'forgot' ? 'username email' : 'username webauthn';
    $('p').autocomplete = s === 'setup' || s === 'reset' ? 'new-password' : 'current-password';
    $('title').textContent = TEXT[s][0]; $('hint').textContent = TEXT[s][1]; $('go').textContent = TEXT[s][2];
    $('go').disabled = false;
    (s === '2fa' ? $('c') : s === 'reset' ? $('p') : $('u')).focus();
  };
  /* ---------- robot doğrulaması: sunucunun verdiği bulmacayı (SHA-256 iş kanıtı) çözer ---------- */
  const K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
  const W = new Uint32Array(64);
  const sha256hex = str => { // kısa ASCII metinler için (tuz + sayı)
    const n = str.length, blocks = ((n + 8) >> 6) + 1, m = new Uint32Array(blocks * 16);
    for (let i = 0; i < n; i++) m[i >> 2] |= str.charCodeAt(i) << (24 - (i & 3) * 8);
    m[n >> 2] |= 0x80 << (24 - (n & 3) * 8); m[blocks * 16 - 1] = n * 8;
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a, h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    for (let b = 0; b < blocks; b++) {
      for (let i = 0; i < 64; i++) {
        if (i < 16) W[i] = m[b * 16 + i];
        else { const x = W[i - 15], y = W[i - 2];
          W[i] = (((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ (x >>> 3)) + W[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ (y >>> 10)) + W[i - 16]) | 0; }
      }
      let a = h0, bb = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        const t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + bb) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
  };
  let humanOn = false, solving = null, solved = null;
  const hState = (st, title, sub) => {
    $('hw').dataset.state = st; $('hb').setAttribute('aria-checked', st === 'done' ? 'true' : 'false');
    $('ht').textContent = title; $('hs').textContent = sub;
  };
  const solveHuman = () => {
    if (!humanOn || solved) return Promise.resolve(solved);
    if (solving) return solving;
    hState('working', 'Doğrulanıyor…', 'Tarayıcın kısa bir bulmaca çözüyor');
    solving = api('human_challenge').then(({ challenge: c }) => new Promise((ok, bad) => {
      let n = 0;
      const step = () => {
        const stop = Math.min(n + 6000, c.max);
        for (; n <= stop; n++) if (sha256hex(c.salt + n) === c.challenge) {
          solved = { salt: c.salt, challenge: c.challenge, signature: c.signature, number: n };
          hState('done', 'Robot değilsin', 'Doğrulandı. Şimdi giriş yapabilirsin.'); return ok(solved);
        }
        if (n > c.max) return bad(new Error('Doğrulama tamamlanamadı. Kutuya tekrar dokun.'));
        setTimeout(step, 0);
      };
      step();
    })).catch(e => { hState('idle', 'Robot değilim', e.message || 'Doğrulama tamamlanamadı. Kutuya tekrar dokun.'); throw e; })
      .finally(() => { solving = null; });
    return solving;
  };
  const humanReset = () => { if (!humanOn) return; solved = null; hState('idle', 'Robot değilim', 'Kutuya dokun, kısa bir bulmaca çözülsün'); };
  $('fg').onclick = () => { $('err').textContent = ''; $('ok').textContent = ''; show('forgot'); };
  $('back').onclick = () => { $('err').textContent = ''; $('ok').textContent = ''; history.replaceState(null, '', location.pathname); show('login'); };
  $('hb').onclick = () => { $('err').textContent = ''; solveHuman().catch(() => {}); };
  /* geçiş anahtarı (WebAuthn): parmak izi, yüz ya da cihaz PIN'iyle şifresiz giriş */
  const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
  let auto = null;
  const passkey = async conditional => {
    const { options: o } = await api('passkey_login_begin', {});
    if (auto) auto.abort();
    const ctl = new AbortController(); if (conditional) auto = ctl;
    const cred = await navigator.credentials.get({ mediation: conditional ? 'conditional' : 'optional', signal: ctl.signal,
      publicKey: { challenge: unb64u(o.challenge), rpId: o.rpId, timeout: o.timeout, userVerification: o.userVerification, allowCredentials: [] } });
    if (!cred) return;
    const r = cred.response;
    $('err').textContent = ''; $('go').disabled = true; $('go').textContent = 'Panel açılıyor…';
    await api('passkey_login_finish', { id: cred.id, clientDataJSON: b64u(r.clientDataJSON), authenticatorData: b64u(r.authenticatorData),
      signature: b64u(r.signature), userHandle: r.userHandle ? b64u(r.userHandle) : '' });
    location.reload();
  };
  const pkFail = e => {
    if (e && (e.name === 'AbortError' || e.name === 'NotAllowedError')) { if (e.name === 'NotAllowedError') $('err').textContent = 'Geçiş anahtarı seçilmedi ya da iptal edildi.'; return; }
    $('err').textContent = (e && e.message) || 'Geçiş anahtarıyla giriş yapılamadı.'; $('go').disabled = false; $('go').textContent = 'Giriş yap';
  };
  if (window.PublicKeyCredential && navigator.credentials) {
    $('pk').onclick = () => { $('err').textContent = ''; passkey(false).catch(pkFail); };
  }
  api('status').then(st => {
    if (st.auth) { location.reload(); return; }
    humanOn = !!st.human; resetOn = !!st.reset;
    // kullanıcı yazmaya başlayınca bulmaca arka planda çözülür; çoğu zaman kutu kendiliğinden işaretlenir
    if (humanOn) ['u', 'p'].forEach(id => $(id).addEventListener('input', () => { solveHuman().catch(() => {}); }, { once: true }));
    if (resetToken && !st.setup) { show('reset'); return; }
    show(st.setup ? 'setup' : st.pending2fa ? '2fa' : 'login');
    if (!st.setup && window.PublicKeyCredential) {
      $('pkw').hidden = false;
      // Kullanıcı adı kutusuna tıklayınca kayıtlı geçiş anahtarları otomatik önerilsin
      if (PublicKeyCredential.isConditionalMediationAvailable) PublicKeyCredential.isConditionalMediationAvailable().then(ok => { if (ok) passkey(true).catch(() => {}); }).catch(() => {});
    }
  })
    .catch(e => { $('err').textContent = e.message; show('login'); });
  $('f').addEventListener('submit', async ev => {
    ev.preventDefault(); $('err').textContent = ''; $('ok').textContent = ''; $('go').disabled = true;
    try {
      if (step === 'forgot') {
        const who = $('u').value.trim();
        if (!who) throw new Error('Kullanıcı adını ya da e-posta adresini yaz.');
        const r = await api('reset_request', { who, human: await solveHuman() });
        humanReset(); $('ok').textContent = r.message; $('go').disabled = false; return;
      }
      if (step === 'reset') {
        const password = $('p').value;
        if (password.length < 10) throw new Error('Yeni şifre en az 10 karakter olmalı.');
        if (password !== $('p2').value) throw new Error('Şifreler aynı değil.');
        const r = await api('reset_finish', { token: resetToken, password });
        history.replaceState(null, '', location.pathname);
        $('p').value = ''; $('p2').value = '';
        show('login'); $('u').value = r.user || ''; $('p').focus();
        $('ok').textContent = 'Şifren değişti. Şimdi yeni şifrenle giriş yap.'; return;
      }
      if (step === '2fa') {
        await api('login_2fa', { code: $('c').value.trim() });
      } else {
        const username = $('u').value.trim(), password = $('p').value;
        if (!username || !password) throw new Error('Kullanıcı adını ve şifreni yaz.');
        if (step === 'setup') {
          if (password !== $('p2').value) throw new Error('Şifreler aynı değil.');
          await api('setup', { username, password, human: await solveHuman() });
        } else {
          const r = await api('login', { username, password, human: await solveHuman() });
          if (r.need2fa) { $('p').value = ''; show('2fa'); $('go').disabled = false; return; }
        }
      }
      $('go').textContent = 'Panel açılıyor…';
      location.reload();
    } catch (e) {
      if (e.code === 'expired') { show('login'); $('p').value = ''; }
      if (e.code === 'reset_bad') { history.replaceState(null, '', location.pathname); show('forgot'); }
      $('err').textContent = e.message; $('go').disabled = false;
      if (step !== '2fa' && humanOn) { humanReset(); solveHuman().catch(() => {}); } // her bulmaca tek kullanımlık
    }
  });
})();
