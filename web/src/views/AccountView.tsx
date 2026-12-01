import { useCallback, useEffect, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { useMotionPrefs } from '@/lib/motion';
import { toast } from 'sonner';
import qrcode from 'qrcode-generator';
import {
  Check,
  Copy,
  DeviceMobile,
  Devices,
  EnvelopeSimple,
  Fingerprint,
  Key,
  Laptop,
  LockKey,
  Plus,
  ShieldCheck,
  SignOut,
  Trash,
} from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { ago, ROLE_HINT, ROLE_NAMES, SESS_METHOD } from '@/lib/labels';
import { cn, fmtTime, sqlDate } from '@/lib/utils';
import { b64u, passkeySupported, unb64u } from '@/lib/webauthn';
import { Page } from '@/components/layout';
import { Bot } from 'lucide-react';
import { AiConnectionsPanel } from './AiConnections';
import { useConfirm } from '@/components/confirm';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Avatar, Badge, Note, Segmented, Skeleton } from '@/components/ui/misc';
import { SettingsAccordion, SettingsGroup, SettingsRow, useCloseRow } from '@/components/ui/settings';

const errMsg = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));
type AskFn = ReturnType<typeof useConfirm>[1];
type Passkey = { id: number; name: string; created_at: string; last_used_at: string | null };
type Sess = { id: string; current: boolean; method: string; ip: string; device: string; created_at: string; last_seen: string };

/** Hesabım: profil özeti ve tek bir ayarlar listesi. Her satır yerinde açılıp kapanır. */
export function AccountView() {
  const { me, setMe } = useApp();
  const { evo } = useMotionPrefs();
  const [dlg, ask] = useConfirm();
  const refresh = useCallback(
    () =>
      api('me')
        .then(r => setMe(r as any))
        .catch(() => {}),
    [setMe],
  );
  useEffect(() => {
    refresh();
  }, [refresh]);

  const [keys, setKeys] = useState<Passkey[] | null>(null);
  const loadKeys = useCallback(
    () =>
      api<{ passkeys: Passkey[] }>('passkeys')
        .then(r => setKeys(r.passkeys))
        .catch(() => setKeys([])),
    [],
  );
  const [sessions, setSessions] = useState<Sess[] | null>(null);
  const loadSessions = useCallback(
    () =>
      api<{ sessions: Sess[] }>('sessions')
        .then(r => setSessions(r.sessions))
        .catch(() => setSessions([])),
    [],
  );
  useEffect(() => {
    loadKeys();
    loadSessions();
  }, [loadKeys, loadSessions]);

  const score = [true, me.totp, me.passkeys > 0].filter(Boolean).length;
  const others = sessions ? sessions.filter(s => !s.current).length : 0;
  // Yeni tasarım: satırdaki "Aç"/"Ekle" düğmesi satırı açar ve kurulumu doğrudan başlatır
  const [intent, setIntent] = useState<'totp' | 'passkey' | null>(null);
  const clearIntent = useCallback(() => setIntent(null), []);

  const mailFoot = me.mail_ready
    ? 'Şifreni unutursan sıfırlama bağlantısı bu adrese gelir.'
    : 'Panelde e-posta gönderimi henüz ayarlanmamış. Yönetici Sistem sayfasından ayarlayabilir.';
  const sessFoot = '14 gün kullanılmayan oturum kendiliğinden kapanır.';
  const aiFoot = 'Asistan yalnızca senin izin verdiğin projede ve yetkiyle çalışır; yaptığı her iş kayıtlarda senin adınla ve asistanın adıyla görünür.';
  const hint = (t: string) => evo && <p className="mt-4 text-[12px] leading-relaxed text-muted-foreground">{t}</p>;

  const emailRow = (
    <SettingsRow
      id="email"
      icon={EnvelopeSimple}
      tone="primary"
      alert={!me.email}
      title="E-posta adresi"
      status={me.email ? (me.alerts === false ? 'Güvenlik uyarıları kapalı' : 'Güvenlik uyarıları açık') : 'Şifre sıfırlama ve güvenlik uyarıları için ekle'}
      value={
        me.email ? (
          <span className="max-w-[180px] truncate">{me.email}</span>
        ) : evo ? null : (
          <Badge tone="warning" dot>
            Yok
          </Badge>
        )
      }
      action={
        me.email
          ? undefined
          : ({ open }) => (
              <Button size="sm" variant="outline" onClick={open}>
                Ekle
              </Button>
            )
      }
    >
      <EmailPanel refresh={refresh} />
      {hint(mailFoot)}
    </SettingsRow>
  );
  const sessionsRow = (
    <SettingsRow
      id="sessions"
      icon={Devices}
      tone="teal"
      title="Açık oturumlar"
      status={sessions ? (others ? `Bu cihaz ve ${others} cihaz daha` : 'Yalnızca bu cihaz') : 'Yükleniyor…'}
      value={sessions ? `${sessions.length} cihaz` : null}
      onOpen={loadSessions}
    >
      <SessionsPanel ask={ask} list={sessions} reload={loadSessions} />
      {hint(sessFoot)}
    </SettingsRow>
  );
  const aiRow = (
    <SettingsRow id="ai" icon={Bot} tone="info" title="Yapay zekâ bağlantıları" status="Claude, ChatGPT ve benzeri asistanlar">
      <AiConnectionsPanel ask={ask} />
      {hint(aiFoot)}
    </SettingsRow>
  );

  return (
    <Page>
      <div className="mx-auto grid w-full max-w-[720px] gap-8 lg:max-w-[820px] lg:gap-5">
        {/* Profil */}
        {/* Yeni tasarım: yüzen kart değil, sayfa başlığı (ad 15 px, rol sakin); güvenlik göstergesi sağda */}
        <header
          className={
            evo
              ? 'flex flex-wrap items-center gap-x-3.5 gap-y-2 px-1 pt-1'
              : 'grid justify-items-center gap-3 pt-2 text-center lg:surface lg:flex lg:items-center lg:gap-3.5 lg:p-3.5 lg:text-left'
          }
        >
          <Avatar name={me.user} className={evo ? 'size-10 text-[15px]' : 'size-20 text-2xl lg:size-11 lg:text-[15px]'} />
          <div className={evo ? 'mr-auto grid min-w-0 gap-0.5' : 'grid gap-1 lg:mr-auto lg:gap-0.5'}>
            <h1
              className={
                evo
                  ? 'truncate text-[15px] font-semibold leading-tight tracking-[-0.01em]'
                  : 'text-[28px] font-bold leading-tight tracking-[-0.02em] lg:text-[16px] lg:font-semibold'
              }
            >
              {me.user}
            </h1>
            <p className={evo ? 'text-[12.5px] text-muted-foreground' : 'text-[14px] text-muted-foreground lg:text-[12.5px]'}>
              {ROLE_NAMES[me.role]} · {ROLE_HINT[me.role]}
            </p>
          </div>
          <div className={cn('flex items-center gap-2.5', evo ? 'text-[12.5px]' : 'text-[13px]')}>
            <div className="flex gap-1">
              {[0, 1, 2].map(i => (
                <span key={i} className={cn('h-1.5 w-6 rounded-full', i < score ? (score === 3 ? 'bg-success' : 'bg-warning') : 'bg-foreground/10')} />
              ))}
            </div>
            <span className="text-muted-foreground">{score === 3 ? 'Hesabın tam korumalı' : `Hesap güvenliği ${score}/3`}</span>
          </div>
        </header>

        <SettingsAccordion>
          <SettingsGroup title="Giriş ve güvenlik" footer="Değişiklikler için şifren yeniden sorulur.">
            <SettingsRow id="password" icon={LockKey} tone="orange" title="Şifre" value="••••••••••" status="Değiştirince diğer cihazlardaki oturumlar kapanır">
              <PasswordForm onDone={loadSessions} />
            </SettingsRow>
            <SettingsRow
              id="totp"
              icon={ShieldCheck}
              tone={me.totp ? 'success' : 'warning'}
              alert={!me.totp}
              title="İki adımlı doğrulama"
              status={me.totp ? `Açık · ${me.recovery_left} kurtarma kodu kaldı` : 'Kapalı · önerilir'}
              value={
                me.totp ? (
                  <Badge tone={evo ? 'muted' : 'success'} dot>
                    Açık
                  </Badge>
                ) : evo ? null : (
                  <Badge tone="warning" dot>
                    Kapalı
                  </Badge>
                )
              }
              action={
                me.totp
                  ? undefined
                  : ({ open }) => (
                      <Button
                        size="sm"
                        onClick={() => {
                          setIntent('totp');
                          open();
                        }}
                      >
                        Aç
                      </Button>
                    )
              }
            >
              <TotpPanel ask={ask} refresh={refresh} autoStart={intent === 'totp'} onStarted={clearIntent} />
            </SettingsRow>
            <SettingsRow
              id="passkeys"
              icon={Fingerprint}
              tone="info"
              title="Geçiş anahtarları"
              status="Şifre yerine parmak izi, yüz tanıma ya da cihaz PIN’i"
              value={keys ? (keys.length ? `${keys.length} anahtar` : 'Yok') : null}
              action={
                keys && keys.length === 0 && passkeySupported()
                  ? ({ open }) => (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setIntent('passkey');
                          open();
                        }}
                      >
                        Ekle
                      </Button>
                    )
                  : undefined
              }
            >
              <PasskeyPanel
                ask={ask}
                list={keys}
                startAdding={intent === 'passkey'}
                onStarted={clearIntent}
                reload={() => {
                  loadKeys();
                  refresh();
                }}
              />
            </SettingsRow>
          </SettingsGroup>

          {evo ? (
            // Yeni tasarım: tek satırlık gruplar tek kartta; her grubun dipnotu kendi satırının içine taşındı
            <SettingsGroup title="Hesap ve cihazlar">
              {emailRow}
              {sessionsRow}
              {aiRow}
            </SettingsGroup>
          ) : (
            <>
              <SettingsGroup title="E-posta" footer={mailFoot}>
                {emailRow}
              </SettingsGroup>

              <SettingsGroup title="Cihazlar" footer={sessFoot}>
                {sessionsRow}
              </SettingsGroup>

              <SettingsGroup title="Yapay zekâ" footer={aiFoot}>
                {aiRow}
              </SettingsGroup>
            </>
          )}
        </SettingsAccordion>
      </div>
      {dlg}
    </Page>
  );
}

/* ---------- şifre ---------- */
function PasswordForm({ onDone }: { onDone: () => void }) {
  const close = useCloseRow();
  const [cur, setCur] = useState('');
  const [nw, setNw] = useState('');
  const [nw2, setNw2] = useState('');
  const [err, setErr] = useState('');
  const { evo } = useMotionPrefs();
  /**
   * Önemli işlem: düğme yürütür; hata (doğrulama dahil) formun altında yazılır.
   * Yeni tasarımda onay düğmede görünür, satır ardından kapanır; eski tasarımda bildirim balonu ve hemen kapanma.
   */
  const submit = async () => {
    setErr('');
    if (nw.length < 10) throw new Error('Yeni şifre en az 10 karakter olmalı. Uzun bir cümle en iyisidir.');
    if (nw !== nw2) throw new Error('Yeni şifreler aynı değil.');
    const r = await api<{ revoked: number }>('password_change', { json: { current: cur, new: nw } });
    if (r.revoked) toast.success(`Şifren değişti. Diğer ${r.revoked} cihazdan çıkış yapıldı.`);
    else if (!evo) toast.success('Şifren değişti.');
    setCur('');
    setNw('');
    setNw2('');
    onDone();
    if (evo) setTimeout(close, 900);
    else close();
  };
  return (
    <form onSubmit={e => e.preventDefault()} className="grid gap-4">
      <Field label="Şu anki şifre">
        <Input type="password" autoComplete="current-password" autoFocus value={cur} onChange={e => setCur(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Yeni şifre">
          <Input type="password" autoComplete="new-password" placeholder="En az 10 karakter" value={nw} onChange={e => setNw(e.target.value)} />
        </Field>
        <Field label="Yeni şifre (tekrar)">
          <Input type="password" autoComplete="new-password" value={nw2} onChange={e => setNw2(e.target.value)} />
        </Field>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Sızdırılmış şifre listelerinde geçen şifreler kabul edilmez. Uzun bir cümle hem güçlü hem kolay hatırlanır.
      </p>
      {err && (
        <p className="text-[13px] text-destructive" role="alert">
          {err}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={close}>
          Vazgeç
        </Button>
        <Button type="submit" onAction={submit} done="Değiştirildi" onFail={x => setErr(errMsg(x))} disabled={!cur || !nw || !nw2}>
          Şifreyi değiştir
        </Button>
      </div>
    </form>
  );
}

/* ---------- e-posta ---------- */
function EmailPanel({ refresh }: { refresh: () => void }) {
  const { evo } = useMotionPrefs();
  const { me } = useApp();
  const close = useCloseRow();
  const [email, setEmail] = useState(me.email || '');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  /** Adresi kaldırmak (sıradan düğme) */
  const removeEmail = async () => {
    setErr('');
    setBusy(true);
    try {
      await api('email_save', { json: { email: '', password: pw } });
      toast.success('E-posta adresi kaldırıldı.');
      setPw('');
      refresh();
      close();
    } catch (x) {
      setErr(errMsg(x));
    } finally {
      setBusy(false);
    }
  };
  /** Önemli işlem: yeni tasarımda onay düğmede görünür, yenileme ve kapanma ardından */
  const save = async () => {
    setErr('');
    await api('email_save', { json: { email: email.trim(), password: pw } });
    setPw('');
    const finish = () => {
      refresh();
      close();
    };
    if (evo) setTimeout(finish, 900);
    else {
      toast.success('E-posta adresi kaydedildi.');
      finish();
    }
  };
  const setAlerts = async (on: boolean) => {
    try {
      await api('alerts_save', { json: { on } });
      refresh();
      toast.success(on ? 'Güvenlik uyarıları açıldı.' : 'Güvenlik uyarıları kapatıldı.');
    } catch (x) {
      toast.error(errMsg(x));
    }
  };
  return (
    <div className="grid gap-5">
      <form onSubmit={e => e.preventDefault()} className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="E-posta adresi">
            <Input type="email" autoComplete="email" placeholder="ornek@alanadi.com" value={email} onChange={e => setEmail(e.target.value)} />
          </Field>
          <Field label="Şu anki şifre">
            <Input type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} />
          </Field>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Adresi değiştirirsen eski adrese de haber verilir. Şifre sıfırlama bağlantıları yalnızca bu adrese gider.
        </p>
        {err && (
          <p className="text-[13px] text-destructive" role="alert">
            {err}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {me.email && (
            <Button variant="destructive-soft" busy={busy} disabled={!pw} onClick={removeEmail}>
              Adresi kaldır
            </Button>
          )}
          <Button variant="ghost" onClick={close}>
            Vazgeç
          </Button>
          <Button
            type="submit"
            onAction={save}
            done="Kaydedildi"
            onFail={x => setErr(errMsg(x))}
            disabled={busy || !email.trim() || !pw || email.trim() === (me.email || '')}
          >
            Kaydet
          </Button>
        </div>
      </form>
      {me.email && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-foreground/[.07] pt-4">
          <div className="grid gap-0.5">
            <b className="text-[14px] font-semibold">Güvenlik uyarıları</b>
            <span className="text-xs text-muted-foreground">
              Yeni cihazdan giriş, şifre değişikliği, iki adımlı doğrulamanın kapanması, çok sayıda hatalı deneme
            </span>
          </div>
          {evo ? (
            <Switch label="Güvenlik uyarıları" checked={me.alerts !== false} onChange={setAlerts} />
          ) : (
            <Segmented
              value={me.alerts === false ? 'off' : 'on'}
              options={[
                ['on', 'Açık'],
                ['off', 'Kapalı'],
              ]}
              onChange={v => setAlerts(v === 'on')}
            />
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- iki adımlı doğrulama ---------- */
function TotpPanel({ ask, refresh, autoStart, onStarted }: { ask: AskFn; refresh: () => void; autoStart?: boolean; onStarted?: () => void }) {
  const { me } = useApp();
  const [setup, setSetup] = useState<{ secret: string; uri: string; svg: string } | null>(null);
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const begin = async () => {
    setErr('');
    setBusy(true);
    try {
      const r = await api<{ secret: string; uri: string }>('totp_begin', { json: {} });
      let svg = '';
      try {
        const q = qrcode(0, 'M');
        q.addData(r.uri);
        q.make();
        svg = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true } as any);
      } catch {
        svg = '';
      }
      setSetup({ ...r, svg });
      setCode('');
      setPw('');
    } catch (x) {
      setErr(errMsg(x));
    } finally {
      setBusy(false);
    }
  };
  const enable = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const r = await api<{ recovery: string[] }>('totp_enable', { json: { code: code.replace(/\s/g, ''), password: pw } });
      setCodes(r.recovery);
      setSetup(null);
      refresh();
    } catch (x) {
      setErr(errMsg(x));
    } finally {
      setBusy(false);
    }
  };
  // Yeni tasarım: satırdaki "Aç" düğmesiyle gelindiyse kurulum hemen başlar
  useEffect(() => {
    if (!autoStart) return;
    onStarted?.();
    if (!me.totp) begin();
  }, [autoStart]); // eslint-disable-line
  const disable = () =>
    ask({
      title: 'İki adımlı doğrulamayı kapat',
      danger: true,
      confirm: 'Kapat',
      desc: 'Kapatırsan girişte sadece şifren sorulur. Kurtarma kodların da geçersiz olur.',
      run: async password => {
        await api('totp_disable', { json: { password } });
        toast.success('İki adımlı doğrulama kapatıldı.');
        refresh();
      },
    });

  if (codes)
    return (
      <div className="grid gap-4">
        <Note tone="success" icon={Check} title="İki adımlı doğrulama açıldı">
          Bu kurtarma kodlarını şimdi güvenli bir yere kaydet. Telefonunu kaybedersen her biriyle bir kez giriş yapabilirsin. Bir daha gösterilmeyecekler.
        </Note>
        <div className="grid grid-cols-2 gap-2 rounded-[10px] bg-foreground/[.05] p-4 font-mono text-sm dark:bg-white/[.07] sm:grid-cols-4">
          {codes.map(c => (
            <span key={c} className="text-center">
              {c}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(codes.join('\n'));
                toast.success('Kodlar kopyalandı.');
              } catch {
                toast.error('Kopyalanamadı, elle seç.');
              }
            }}
          >
            <Copy />
            Kodları kopyala
          </Button>
          <Button onClick={() => setCodes(null)}>Kaydettim</Button>
        </div>
      </div>
    );

  if (setup)
    return (
      <form onSubmit={enable} className="grid gap-5 md:grid-cols-[180px_1fr]">
        <div className="grid content-start justify-items-center gap-2">
          {setup.svg ? (
            <div
              className="w-[170px] rounded-[10px] bg-white p-2.5 shadow-card [&_svg]:h-auto [&_svg]:w-full"
              dangerouslySetInnerHTML={{ __html: setup.svg }}
              aria-label="Kurulum QR kodu"
              role="img"
            />
          ) : (
            <p className="text-xs text-muted-foreground">QR kod oluşturulamadı; anahtarı elle gir.</p>
          )}
          <span className="text-[11px] text-muted-foreground">Tarayamıyorsan anahtarı elle gir:</span>
          <code className="break-all rounded bg-muted px-2 py-1 text-center text-[11px]">{setup.secret}</code>
        </div>
        <div className="grid content-start gap-4">
          <ol className="grid gap-2 text-[13px] text-secondary-foreground">
            <li>
              <b>1.</b> Telefonuna Google Authenticator, Microsoft Authenticator ya da 2FAS gibi bir uygulama kur.
            </li>
            <li>
              <b>2.</b> Uygulamada “QR kod tara” de ve yandaki kodu okut.
            </li>
            <li>
              <b>3.</b> Uygulamanın gösterdiği 6 haneli kodu ve panel şifreni yaz.
            </li>
          </ol>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="6 haneli kod">
              <Input inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={e => setCode(e.target.value)} placeholder="123 456" />
            </Field>
            <Field label="Panel şifren">
              <Input type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} />
            </Field>
          </div>
          {err && (
            <p className="text-[13px] text-destructive" role="alert">
              {err}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setSetup(null)}>
              Vazgeç
            </Button>
            <Button type="submit" busy={busy} disabled={!code || !pw}>
              Doğrula ve aç
            </Button>
          </div>
        </div>
      </form>
    );

  return (
    <div className="grid gap-4">
      <p className="text-[13.5px] leading-relaxed text-secondary-foreground">
        {me.totp
          ? 'Girişte şifrenden sonra telefonundaki 6 haneli kod soruluyor. Telefonunu kaybedersen kurtarma kodlarından biriyle girebilirsin.'
          : 'Açınca girişte şifrenden sonra telefonundaki 6 haneli kod sorulur. Şifren çalınsa bile telefonun olmadan kimse giremez. Kurulum bir dakika sürer.'}
      </p>
      {err && (
        <p className="text-[13px] text-destructive" role="alert">
          {err}
        </p>
      )}
      <div className="flex justify-end">
        {me.totp ? (
          <Button variant="destructive-soft" onClick={disable}>
            Kapat
          </Button>
        ) : (
          <Button onClick={begin} busy={busy}>
            Kurulumu başlat
          </Button>
        )}
      </div>
    </div>
  );
}

/* ---------- geçiş anahtarları ---------- */
function PasskeyPanel({
  ask,
  list,
  reload,
  startAdding,
  onStarted,
}: {
  ask: AskFn;
  list: Passkey[] | null;
  reload: () => void;
  startAdding?: boolean;
  onStarted?: () => void;
}) {
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(!!startAdding);
  useEffect(() => {
    if (startAdding) onStarted?.();
  }, [startAdding]); // eslint-disable-line
  const supported = passkeySupported();

  const add = () =>
    ask({
      title: 'Bu cihaza geçiş anahtarı ekle',
      confirm: 'Devam et',
      desc: 'Şifreni yazınca cihazın parmak izi, yüz tanıma ya da PIN isteyecek.',
      run: async password => {
        const { options: o } = await api<{ options: any }>('passkey_reg_begin', { json: { password } });
        let cred: PublicKeyCredential;
        try {
          cred = (await navigator.credentials.create({
            publicKey: {
              challenge: unb64u(o.challenge),
              rp: o.rp,
              user: { id: unb64u(o.user.id), name: o.user.name, displayName: o.user.displayName },
              pubKeyCredParams: o.pubKeyCredParams,
              authenticatorSelection: o.authenticatorSelection,
              attestation: o.attestation,
              timeout: o.timeout,
              excludeCredentials: o.excludeCredentials.map((c: any) => ({ type: 'public-key', id: unb64u(c.id) })),
            },
          })) as PublicKeyCredential;
        } catch (e: any) {
          if (e?.name === 'InvalidStateError') throw new Error('Bu cihazda bu panel için zaten bir geçiş anahtarı var.');
          if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') throw new Error('İşlem iptal edildi ya da süre doldu.');
          throw e;
        }
        const r = cred.response as AuthenticatorAttestationResponse;
        if (typeof r.getPublicKey !== 'function' || typeof r.getAuthenticatorData !== 'function')
          throw new Error('Bu tarayıcı çok eski. Tarayıcını güncelleyip tekrar dene.');
        const pub = r.getPublicKey();
        if (!pub) throw new Error('Bu cihazın anahtar türü desteklenmiyor.');
        await api('passkey_reg_finish', {
          json: {
            id: cred.id,
            clientDataJSON: b64u(r.clientDataJSON),
            authenticatorData: b64u(r.getAuthenticatorData()),
            publicKey: b64u(pub),
            alg: r.getPublicKeyAlgorithm(),
            name: name.trim(),
          },
        });
        toast.success('Geçiş anahtarı eklendi. Giriş ekranında “Geçiş anahtarıyla gir” diyebilirsin.');
        setName('');
        setAdding(false);
        reload();
      },
    });
  const del = (k: Passkey) =>
    ask({
      title: `“${k.name}” silinsin mi?`,
      danger: true,
      confirm: 'Sil',
      desc: 'Bu cihazla şifresiz giriş artık çalışmaz. İstersen sonra yeniden ekleyebilirsin.',
      run: async password => {
        await api('passkey_delete', { json: { id: k.id, password } });
        toast.success('Geçiş anahtarı silindi.');
        reload();
      },
    });

  return (
    <div className="grid gap-3">
      {!supported && <Note tone="warning">Bu tarayıcı geçiş anahtarlarını desteklemiyor. Güncel Chrome, Safari, Edge ya da Firefox kullan.</Note>}
      {!list ? (
        <>
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </>
      ) : list.length === 0 ? (
        <p className="text-[13.5px] text-secondary-foreground">
          Henüz geçiş anahtarın yok. Eklediğinde bu cihazın kilidiyle şifresiz giriş yapabilirsin; sahte sitelerde çalışmaz, sızdırılamaz.
        </p>
      ) : (
        <ul className="grid gap-1.5">
          {list.map(k => (
            <li key={k.id} className="flex items-center gap-3 rounded-[8px] bg-foreground/[.035] px-3 py-2.5 dark:bg-white/[.05]">
              <Key size={18} className="shrink-0 text-muted-foreground" />
              <div className="grid min-w-0 flex-1 gap-0.5">
                <b className="truncate text-[13.5px] font-semibold">{k.name}</b>
                <span className="text-xs text-muted-foreground">
                  Eklendi {fmtTime.format(sqlDate(k.created_at))} · {k.last_used_at ? `son kullanım ${ago(sqlDate(k.last_used_at))}` : 'henüz kullanılmadı'}
                </span>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => del(k)}
                aria-label={`${k.name} sil`}
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {supported &&
        (adding ? (
          <form
            onSubmit={e => {
              e.preventDefault();
              add();
            }}
            className="flex flex-wrap items-end gap-2"
          >
            <Field label="Anahtarın adı" className="min-w-[200px] flex-1">
              <Input autoFocus maxLength={60} placeholder="Örneğin: MacBook, iPhone" value={name} onChange={e => setName(e.target.value)} />
            </Field>
            <Button variant="ghost" onClick={() => setAdding(false)}>
              Vazgeç
            </Button>
            <Button type="submit">
              <Fingerprint />
              Bu cihaza ekle
            </Button>
          </form>
        ) : (
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => setAdding(true)}>
              <Plus />
              Geçiş anahtarı ekle
            </Button>
          </div>
        ))}
    </div>
  );
}

/* ---------- oturumlar ---------- */
function SessionsPanel({ ask, list, reload }: { ask: AskFn; list: Sess[] | null; reload: () => void }) {
  const others = list ? list.filter(s => !s.current).length : 0;
  const revoke = async (s: Sess) => {
    try {
      await api('session_revoke', { json: { id: s.id } });
      toast.success('O cihazdan çıkış yapıldı.');
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const revokeAll = () =>
    ask({
      title: 'Diğer bütün cihazlardan çıkış yapılsın mı?',
      confirm: 'Çıkış yaptır',
      danger: true,
      password: false,
      desc: `${others} cihazdaki oturum kapanır. Bu cihazda açık kalırsın.`,
      run: async () => {
        const r = await api<{ revoked: number }>('session_revoke', { json: { others: true } });
        toast.success(`${r.revoked} cihazdan çıkış yapıldı.`);
        reload();
      },
    });
  if (!list)
    return (
      <div className="grid gap-2">
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </div>
    );
  return (
    <div className="grid gap-3">
      <ul className="grid gap-1.5">
        {list.map(s => (
          <li key={s.id} className="flex items-center gap-3 rounded-[8px] bg-foreground/[.035] px-3 py-2.5 dark:bg-white/[.05]">
            {/iPhone|Android|iPad/.test(s.device) ? (
              <DeviceMobile size={18} className="shrink-0 text-muted-foreground" />
            ) : (
              <Laptop size={18} className="shrink-0 text-muted-foreground" />
            )}
            <div className="grid min-w-0 flex-1 gap-0.5">
              <span className="flex items-center gap-2">
                <b className="truncate text-[13.5px] font-semibold">{s.device}</b>
                {s.current && (
                  <Badge tone="success" className="h-5">
                    bu cihaz
                  </Badge>
                )}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {SESS_METHOD[s.method] || s.method} · {s.ip} · {s.current ? 'şimdi' : ago(sqlDate(s.last_seen))}
              </span>
            </div>
            {!s.current && (
              <Button variant="ghost" size="sm" onClick={() => revoke(s)}>
                Çıkış yaptır
              </Button>
            )}
          </li>
        ))}
      </ul>
      {others > 0 && (
        <div className="flex justify-end">
          <Button variant="destructive-soft" onClick={revokeAll}>
            <SignOut />
            Diğer cihazlardan çık
          </Button>
        </div>
      )}
    </div>
  );
}
