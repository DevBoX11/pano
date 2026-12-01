import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshButton } from '@/components/ui/refresh';
import { toast } from 'sonner';
import {
  Archive,
  CheckCircle2,
  CircleAlert,
  Download,
  ExternalLink,
  Mail,
  Send,
  FileArchive,
  GitBranch,
  History,
  RefreshCw,
  Server,
  Tag,
  ShieldCheck,
  Unplug,
  Upload,
  Wrench,
} from 'lucide-react';
import { api, APP_NAME, SERVER_VERSION } from '@/lib/api';
import { useApp, type Check } from '@/lib/app';
import { useMotionPrefs } from '@/lib/motion';
import { ago, fmtSize } from '@/lib/labels';
import { cn, fmtTime } from '@/lib/utils';
import { Page, PageHeader } from '@/components/layout';
import { useConfirm } from '@/components/confirm';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Gauge } from '@/components/charts';
import { SettingsAccordion, SettingsGroup, SettingsRow } from '@/components/ui/settings';
import { Badge, Card, CardBody, CardFooter, CardHeader, Empty, Note, Skeleton } from '@/components/ui/misc';

type Audit = { id: string; ok: boolean; label: string; fix: string }[];
type Pending = { version: string; current: string; compare: number; released: string; changes: string[]; files: number };
type Backup = { name: string; version: string; created: string; size: number };
type Info = {
  version: string;
  name?: string;
  schema: number;
  php: string;
  framework: string;
  zip: boolean;
  curl: boolean;
  backups: Backup[];
  pending: Pending | null;
  security: Audit;
  github: { repo: string; token_hint: string; last: Check } | null;
};
const errMsg = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));
const reloadTo = (v: string) => setTimeout(() => location.replace(location.pathname + '?v=' + encodeURIComponent(v) + location.hash), 1400);

export function SystemView() {
  const { setUpdate, update, me } = useApp();
  // Yeni tasarım: "her şey yolunda" rozetleri sakin (gri); renk yalnız dikkat isteyen durumda
  const { evo } = useMotionPrefs();
  const [info, setInfo] = useState<Info | null>(null);
  const [err, setErr] = useState('');
  const [dlg, ask] = useConfirm();
  const load = useCallback(
    async (pending?: Pending | null, fresh?: Check) => {
      try {
        const r = await api<Info>('sys_info');
        if (pending !== undefined) r.pending = pending;
        if (fresh !== undefined && r.github) r.github.last = fresh;
        setInfo(r);
        setErr('');
        if (r.github?.last) setUpdate(r.github.last);
      } catch (e) {
        setErr(errMsg(e));
      }
    },
    [setUpdate],
  );
  useEffect(() => {
    load();
  }, [load]);

  if (err && !info)
    return (
      <Page>
        <PageHeader title="Sistem ve güncelleme" />
        <Note tone="danger" icon={CircleAlert} title="Bilgiler alınamadı">
          {err}
        </Note>
      </Page>
    );
  const sec = info?.security || [];
  const ok = sec.filter(s => s.ok).length;
  const dataRow = (
    <SettingsRow
      id="data"
      icon={Archive}
      tone="warning"
      title="Tam yedek"
      status="Bütün projeler; her proje ayrı bir zip dosyası"
      action={
        <a href="api.php?action=full_backup" download className={buttonVariants({ size: 'sm', variant: 'outline' })}>
          <Download />
          İndir
        </a>
      }
    >
      <div className="grid gap-3">
        <p className="text-[13px] text-muted-foreground">
          Felaket kurtarma içindir. İçindeki her proje zip'i, o projenin Proje ayarları → Veri yedeği bölümünden geri yüklenebilir. Tam yedek bütün projelerin
          içeriğini taşır; güvenli bir yerde sakla.
        </p>
        <a href="api.php?action=full_backup" download className={cn(buttonVariants(), 'w-fit')}>
          <Download />
          Tam yedeği indir
        </a>
      </div>
    </SettingsRow>
  );
  const nameRow = (
    <SettingsRow
      id="name"
      icon={Tag}
      tone="primary"
      title="Panel adı"
      status="Giriş sayfasında, menüde, e-postalarda ve PDF'lerde"
      value={info?.name || APP_NAME}
    >
      <AppNameForm current={info?.name || APP_NAME} />
    </SettingsRow>
  );
  const serverRow = info && (
    <SettingsRow
      id="server"
      icon={Server}
      tone="muted"
      title="Sunucu bilgileri"
      status={`PHP ${info.php} · ${info.framework}`}
      value={evo ? `Veritabanı sürümü ${info.schema}` : `Şema ${info.schema}`}
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[13px]">
        <dt className="text-muted-foreground">Panel sürümü</dt>
        <dd>v{info.version}</dd>
        <dt className="text-muted-foreground">Altyapı</dt>
        <dd>{info.framework}</dd>
        <dt className="text-muted-foreground">PHP</dt>
        <dd>{info.php}</dd>
        <dt className="text-muted-foreground">Veritabanı şeması</dt>
        <dd>{info.schema}</dd>
        <dt className="text-muted-foreground">Zip eklentisi</dt>
        <dd>{info.zip ? 'Açık' : <span className="text-destructive">Kapalı</span>}</dd>
        <dt className="text-muted-foreground">cURL eklentisi</dt>
        <dd>{info.curl ? 'Açık' : <span className="text-destructive">Kapalı</span>}</dd>
      </dl>
    </SettingsRow>
  );

  return (
    <Page>
      <PageHeader title="Sistem ve güncelleme" desc="Güncellemeler, yedekler, güvenlik ve e-posta ayarları.">
        <RefreshButton onClick={() => load()} />
      </PageHeader>

      {info && info.version !== SERVER_VERSION && (
        <Note tone="warning" icon={CircleAlert} title="Sayfa eski">
          Tarayıcındaki sayfa v{SERVER_VERSION}, sunucudaki v{info.version}.{' '}
          <button className="font-semibold underline" onClick={() => location.reload()}>
            Sayfayı yenile
          </button>
          .
        </Note>
      )}
      {info && !info.zip && (
        <Note tone="danger" icon={CircleAlert} title="Zip eklentisi kapalı">
          Güncelleme ve yedek için hPanel &gt; PHP Yapılandırması &gt; PHP Eklentileri bölümünden “zip” eklentisini aç.
        </Note>
      )}

      {!info ? (
        <div className="mx-auto grid w-full max-w-[760px] gap-3 evo:max-w-[720px] lg:max-w-[820px] lg:evo:max-w-[820px]">
          <Skeleton className="h-16" />
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      ) : (
        <SettingsAccordion key={info.pending ? 'pending' : 'normal'} defaultOpen={info.pending || update?.newer ? 'update' : null}>
          <div className="mx-auto grid w-full max-w-[760px] gap-8 evo:max-w-[720px] lg:max-w-[820px] lg:gap-5 lg:evo:max-w-[820px]">
            <SettingsGroup title="Panel">{nameRow}</SettingsGroup>

            <SettingsGroup title="Güncelleme" footer="Her güncellemeden önce panelin bir kopyası otomatik alınır; sorun olursa tek tıkla geri dönebilirsin.">
              <SettingsRow
                id="update"
                icon={info.pending ? FileArchive : GitBranch}
                tone={info.pending ? 'pink' : 'info'}
                title={info.pending ? `v${info.pending.version} kurulmaya hazır` : 'Güncelleme'}
                status={info.pending ? `${info.pending.files} dosya kontrol edildi` : info.github ? `GitHub: ${info.github.repo}` : 'GitHub bağlı değil'}
                value={
                  info.pending ? (
                    <Badge tone="success" dot>
                      Hazır
                    </Badge>
                  ) : update?.newer ? (
                    <Badge tone="success" dot>
                      v{update.latest} çıktı
                    </Badge>
                  ) : (
                    <span>v{info.version}</span>
                  )
                }
              >
                {info.pending ? (
                  <PendingCard
                    p={info.pending}
                    ask={ask}
                    onCancel={async () => {
                      try {
                        await api('update_cancel', { json: {} });
                      } catch {
                        /* yok say */
                      }
                      load(null);
                    }}
                  />
                ) : (
                  <GithubCard info={info} ask={ask} reload={load} />
                )}
              </SettingsRow>
              {!info.pending && (
                <SettingsRow id="upload" icon={Upload} tone="orange" title="Zip dosyasıyla güncelle" status="GitHub olmadan, indirdiğin paketi yükleyerek">
                  <UploadCard disabled={!info.zip} onPending={p => load(p)} open />
                </SettingsRow>
              )}
              <SettingsRow
                id="backups"
                icon={History}
                tone="teal"
                title="Sürüm yedekleri"
                status="Önceki bir sürüme geri dön"
                value={`${info.backups.length} yedek`}
              >
                <BackupsCard backups={info.backups} ask={ask} />
              </SettingsRow>
            </SettingsGroup>

            <SettingsGroup title="Güvenlik ve e-posta">
              <SettingsRow
                id="audit"
                icon={ShieldCheck}
                tone={ok === sec.length ? 'success' : 'warning'}
                alert={ok !== sec.length}
                title="Güvenlik denetimi"
                status={
                  ok === sec.length
                    ? 'Bütün kontroller tamam'
                    : evo
                      ? `${ok}/${sec.length} kontrol tamam · ${sec.length - ok} öneri`
                      : `${sec.length - ok} öneri var`
                }
                value={
                  ok === sec.length ? (
                    <Badge tone={evo ? 'muted' : 'success'} dot>
                      {ok}/{sec.length}
                    </Badge>
                  ) : evo ? null : (
                    <Badge tone="warning" dot>
                      {ok}/{sec.length}
                    </Badge>
                  )
                }
                action={
                  ok === sec.length
                    ? undefined
                    : ({ open }) => (
                        <Button size="sm" variant="outline" onClick={open}>
                          Gör
                        </Button>
                      )
                }
              >
                <AuditCard sec={info.security} onFixed={s => setInfo(i => i && { ...i, security: s })} />
              </SettingsRow>
              <SettingsRow
                id="mail"
                icon={Mail}
                tone="primary"
                title="E-posta gönderimi"
                status="Şifre sıfırlama ve güvenlik uyarıları"
                value={
                  me.mail_ready ? (
                    <Badge tone={evo ? 'muted' : 'success'} dot>
                      Hazır
                    </Badge>
                  ) : (
                    <Badge tone="muted">Ayarlanmadı</Badge>
                  )
                }
                action={
                  me.mail_ready
                    ? undefined
                    : ({ open }) => (
                        <Button size="sm" variant="outline" onClick={open}>
                          Ayarla
                        </Button>
                      )
                }
              >
                <MailCard ask={ask} />
              </SettingsRow>
            </SettingsGroup>

            {evo ? (
              // Yeni tasarım: tek satırlık "Veri" ve "Sunucu" grupları tek kartta
              <SettingsGroup title="Veri ve sunucu">
                {dataRow}
                {serverRow}
              </SettingsGroup>
            ) : (
              <>
                <SettingsGroup title="Veri">{dataRow}</SettingsGroup>

                <SettingsGroup title="Sunucu">{serverRow}</SettingsGroup>
              </>
            )}
          </div>
        </SettingsAccordion>
      )}
      {dlg}
    </Page>
  );
}

type AskFn = ReturnType<typeof useConfirm>[1];

/* ---------- bekleyen güncelleme ---------- */
function PendingCard({ p, ask, onCancel }: { p: Pending; ask: AskFn; onCancel: () => void }) {
  const rel =
    p.compare > 0 ? (['Yeni sürüm', 'success'] as const) : p.compare === 0 ? (['Aynı sürüm', 'info'] as const) : (['Daha eski sürüm', 'warning'] as const);
  const apply = () =>
    ask({
      title: `v${p.version} kurulsun mu?`,
      confirm: 'Güncellemeyi uygula',
      desc: 'Şu anki sürüm önce otomatik yedeklenir. Panon, belgen, görevlerin, hesabın ve ayarların etkilenmez.',
      run: async password => {
        const r = await api<{ version: string; files: number }>('update_apply', { json: { password } });
        toast.success(`v${r.version} yüklendi (${r.files} dosya). Sayfa yenileniyor…`);
        reloadTo(r.version);
      },
    });
  return (
    <Card className="border-primary/30">
      <CardHeader title="Bekleyen güncelleme" sub={`${p.files} dosya kontrol edildi, hepsi sağlam.`} icon={FileArchive} tone="pink">
        <Badge tone={rel[1]} dot>
          {rel[0]}
        </Badge>
      </CardHeader>
      <CardBody className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-full bg-foreground/[.07] px-3 py-1 font-mono text-sm dark:bg-white/[.1]">v{p.current}</span>
          <span className="text-muted-foreground">→</span>
          <span className="rounded-full bg-primary/[.12] px-3 py-1 font-mono text-sm font-semibold text-primary">v{p.version}</span>
          {p.released && <span className="text-xs text-muted-foreground">Yayın: {p.released}</span>}
        </div>
        {p.changes.length > 0 && (
          <ul className="grid gap-1.5 text-[13px]">
            {p.changes.map((c, i) => (
              <li key={i} className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" />
                <span>{c}</span>
              </li>
            ))}
          </ul>
        )}
        {p.compare < 0 && (
          <Note tone="warning" icon={CircleAlert}>
            Bu zip yüklü olandan daha eski. Eski bir sürüme dönmek istiyorsan aşağıdaki yedekleri kullanman daha güvenli.
          </Note>
        )}
      </CardBody>
      <CardFooter>
        <Button variant="outline" onClick={onCancel}>
          Vazgeç
        </Button>
        <Button onClick={apply}>
          <Download />
          Güncellemeyi uygula
        </Button>
      </CardFooter>
    </Card>
  );
}

/* ---------- GitHub ---------- */
function GithubCard({ info, ask, reload }: { info: Info; ask: AskFn; reload: (p?: Pending | null, c?: Check) => void }) {
  const { setUpdate } = useApp();
  const gh = info.github;
  const [repo, setRepo] = useState('');
  const [token, setToken] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<'' | 'check' | 'dl'>('');

  if (!gh) {
    const connect = () => {
      if (!repo.trim() || !token.trim()) {
        setErr('Depo adını ve tokenı yaz.');
        return;
      }
      setErr('');
      ask({
        title: 'GitHub bağlansın mı?',
        confirm: 'Bağla',
        run: async password => {
          const r = await api<{ check: Check }>('gh_connect', { json: { repo, token: token.trim(), password } });
          setToken('');
          setUpdate(r.check);
          toast.success('GitHub bağlandı.');
          reload(undefined, r.check);
        },
      });
    };
    return (
      <Card>
        <CardHeader
          title="GitHub ile otomatik güncelleme"
          sub="Panel, özel deponu sadece okuyabilen bir token ile yeni sürümleri kendisi bulur."
          icon={GitBranch}
          tone="info"
        >
          <Badge tone="muted">Bağlı değil</Badge>
        </CardHeader>
        <form
          onSubmit={e => {
            e.preventDefault();
            connect();
          }}
        >
          <CardBody className="grid gap-5 md:grid-cols-2">
            <ol className="grid content-start gap-2.5 text-[13px] text-secondary-foreground">
              {[
                <>
                  GitHub’da{' '}
                  <a
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    href="https://github.com/settings/personal-access-tokens/new"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    yeni token sayfasını
                    <ExternalLink className="size-3" />
                  </a>{' '}
                  aç.
                </>,
                <>
                  Ad: <b>{APP_NAME}</b>. Süre: 1 yıl.
                </>,
                <>
                  Repository access: <b>Only select repositories</b> → panelin deposu.
                </>,
                <>
                  Permissions → Repository permissions → <b>Contents: Read-only</b>.
                </>,
                <>
                  <b>Generate token</b> de, çıkan tokenı kopyalayıp yandaki kutuya yapıştır.
                </>,
              ].map((x, i) => (
                <li key={i} className="flex gap-3">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-semibold text-primary">{i + 1}</span>
                  <span>{x}</span>
                </li>
              ))}
            </ol>
            <div className="grid content-start gap-4">
              <Field label="Depo">
                <Input value={repo} onChange={e => setRepo(e.target.value)} spellCheck={false} autoCapitalize="none" placeholder="kullanıcı/depo" />
              </Field>
              <Field label="Token">
                <Input
                  type="password"
                  value={token}
                  onChange={e => setToken(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="github_pat_…"
                />
              </Field>
              {err && (
                <p className="text-[13px] text-destructive" role="alert">
                  {err}
                </p>
              )}
              <p className="text-xs text-muted-foreground">Token sadece senin veritabanında şifreli saklanır, tarayıcıya geri gönderilmez.</p>
            </div>
          </CardBody>
          <CardFooter>
            <Button type="submit">
              <GitBranch />
              Bağla
            </Button>
          </CardFooter>
        </form>
      </Card>
    );
  }

  const c = gh.last;
  const check = async () => {
    setBusy('check');
    setErr('');
    try {
      const r = await api<{ check: Check }>('gh_check', { json: {} });
      setUpdate(r.check);
      reload(undefined, r.check);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy('');
    }
  };
  const download = async () => {
    setBusy('dl');
    setErr('');
    try {
      const r = await api<{ pending: Pending }>('gh_download', { json: {} });
      reload(r.pending);
    } catch (e) {
      setErr(errMsg(e));
      setBusy('');
    }
  };
  const disconnect = () =>
    ask({
      title: 'GitHub bağlantısı kaldırılsın mı?',
      danger: true,
      confirm: 'Kaldır',
      desc: 'Token silinir. Güncellemeleri zip dosyasıyla elle yapabilirsin.',
      run: async password => {
        await api('gh_disconnect', { json: { password } });
        setUpdate(null);
        toast.success('GitHub bağlantısı kaldırıldı.');
        reload();
      },
    });
  return (
    <Card>
      <CardHeader
        title="GitHub ile otomatik güncelleme"
        sub={
          <>
            <b className="font-medium text-foreground">{gh.repo}</b> · token {gh.token_hint}
          </>
        }
        icon={GitBranch}
        tone="info"
      >
        <Badge tone="success" dot>
          Bağlı
        </Badge>
      </CardHeader>
      <CardBody className="grid gap-4">
        {!c ? (
          <p className="text-[13px] text-muted-foreground">Henüz denetlenmedi.</p>
        ) : !c.latest ? (
          <p className="text-[13px] text-muted-foreground">Depoda henüz yayın yok · {c.checked ? ago(new Date(c.checked)) : ''}</p>
        ) : !c.newer ? (
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-full bg-success/10 text-success">
              <CheckCircle2 className="size-5" />
            </span>
            <div className="grid gap-0.5">
              <b className="text-sm font-semibold">Güncelsin</b>
              <span className="text-xs text-muted-foreground">
                v{c.current} · son denetim {c.checked ? ago(new Date(c.checked)) : ''}
              </span>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 rounded-[10px] bg-success/[.09] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="grid gap-0.5">
                <b className="text-sm font-semibold">Yeni sürüm: v{c.latest}</b>
                <span className="text-xs text-muted-foreground">
                  Şu an v{c.current}
                  {c.published ? ` · yayın ${fmtTime.format(new Date(c.published))}` : ''}
                </span>
              </div>
              {c.asset_id ? (
                <Button onClick={download} busy={busy === 'dl'}>
                  <Download />
                  {busy === 'dl' ? 'İndiriliyor ve doğrulanıyor…' : `v${c.latest} sürümünü indir`}
                </Button>
              ) : (
                <Badge tone="danger">Yayında panel zip dosyası yok</Badge>
              )}
            </div>
            {c.notes && (
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-[8px] bg-card/70 p-3 font-sans text-xs leading-relaxed text-secondary-foreground scrollbar-thin">
                {c.notes}
              </pre>
            )}
          </div>
        )}
        {err && (
          <p className="text-[13px] text-destructive" role="alert">
            {err}
          </p>
        )}
      </CardBody>
      <CardFooter className="justify-between">
        <Button variant="ghost" size="sm" onClick={disconnect} className="text-muted-foreground">
          <Unplug />
          Bağlantıyı kaldır
        </Button>
        <Button variant="outline" onClick={check} busy={busy === 'check'}>
          <RefreshCw />
          Şimdi denetle
        </Button>
      </CardFooter>
    </Card>
  );
}

/* ---------- zip ile elle güncelleme ---------- */
function UploadCard({ disabled, onPending, open }: { disabled: boolean; onPending: (p: Pending) => void; open: boolean }) {
  const [show, setShow] = useState(open);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const send = async (f?: File) => {
    if (!f) return;
    if (!/\.zip$/i.test(f.name)) {
      setErr('Bir .zip dosyası seç (örneğin moganbox-panel-v4.31.0.zip).');
      return;
    }
    setBusy(true);
    setErr('');
    const fd = new FormData();
    fd.append('file', f);
    try {
      const r = await api<{ pending: Pending }>('update_upload', { body: fd });
      onPending(r.pending);
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader title="Zip dosyasıyla elle güncelle" sub="GitHub olmadan da güncelleyebilirsin." icon={Upload} tone="orange">
        {!show && (
          <Button variant="outline" size="sm" onClick={() => setShow(true)}>
            Göster
          </Button>
        )}
      </CardHeader>
      {show && (
        <CardBody className="grid gap-3">
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => input.current?.click()}
            onDragOver={e => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={e => {
              e.preventDefault();
              setOver(false);
              send(e.dataTransfer.files[0]);
            }}
            className={cn(
              'grid place-items-center gap-2 rounded-[10px] border-2 border-dashed border-foreground/15 px-6 py-8 text-center transition-colors hover:border-primary/50 hover:bg-accent/40 disabled:opacity-60',
              over && 'border-primary bg-accent/60',
            )}
          >
            <span className="grid size-11 place-items-center rounded-full bg-accent text-primary">
              {busy ? <RefreshCw className="size-5 animate-spin" /> : <Upload className="size-5" />}
            </span>
            <b className="text-sm font-semibold">{busy ? 'Dosyalar kontrol ediliyor…' : 'Yeni sürümün zip dosyasını buraya bırak'}</b>
            <span className="text-xs text-muted-foreground">ya da seçmek için tıkla</span>
          </button>
          <input
            ref={input}
            type="file"
            accept=".zip,application/zip"
            hidden
            onChange={e => {
              send(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {err && (
            <p className="text-[13px] text-destructive" role="alert">
              {err}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Zip içindeki her dosya kontrol edilir. Güncellemeden önce mevcut sürüm otomatik yedeklenir. Verilerin etkilenmez.
          </p>
        </CardBody>
      )}
    </Card>
  );
}

/* ---------- sürüm yedekleri ---------- */
function BackupsCard({ backups, ask }: { backups?: Backup[]; ask: AskFn }) {
  const { evo } = useMotionPrefs();
  const back = (b: Backup) =>
    ask({
      title: `v${b.version} sürümüne dönülsün mü?`,
      danger: true,
      confirm: 'Onayla ve dön',
      desc: 'Şu anki sürüm önce yedeklenir. Panon, belgen ve görsellerin etkilenmez.',
      run: async password => {
        const r = await api<{ version: string }>('rollback', { json: { name: b.name, password } });
        toast.success(`v${r.version} sürümüne dönüldü. Sayfa yenileniyor…`);
        reloadTo(r.version);
      },
    });
  return (
    <Card>
      <CardHeader title="Sürüm yedekleri" sub="Her güncellemeden önce otomatik alınır; son 6 yedek saklanır." icon={History} tone="teal" />
      {!backups ? (
        <CardBody className="grid gap-3">
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </CardBody>
      ) : backups.length === 0 ? (
        <Empty icon={Archive} title="Henüz yedek yok">
          İlk güncellemede otomatik yedek alınır.
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Sürüm</th>
                <th>Tarih</th>
                <th>Boyut</th>
                <th className="w-0" />
              </tr>
            </thead>
            <tbody>
              {backups.map(b => (
                <tr key={b.name}>
                  <td>
                    {evo ? (
                      <span className="whitespace-nowrap text-[13px] font-medium tabular-nums">v{b.version}</span>
                    ) : (
                      <Badge tone="muted" className="font-mono">
                        v{b.version}
                      </Badge>
                    )}
                  </td>
                  <td className="whitespace-nowrap">{b.created ? fmtTime.format(new Date(b.created)) : '—'}</td>
                  <td className="whitespace-nowrap text-muted-foreground">{fmtSize(b.size)}</td>
                  <td className="text-right">
                    <Button variant="ghost" size="sm" onClick={() => back(b)}>
                      <History />
                      Bu sürüme dön
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/* ---------- güvenlik denetimi ---------- */
function AuditCard({ sec, onFixed }: { sec?: Audit; onFixed: (s: Audit) => void }) {
  const [busy, setBusy] = useState(false);
  const fixable = sec?.some(s => !s.ok && (s.id === 'install' || s.id === 'config'));
  const fix = async () => {
    setBusy(true);
    try {
      const r = await api<{ done: string[]; security: Audit }>('sec_fix', { json: {} });
      onFixed(r.security);
      toast.success(r.done.length ? r.done.join(', ') + '.' : 'Değiştirilecek bir şey bulunamadı.');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader title="Güvenlik denetimi" sub="Sunucu ve hesap ayarlarının kontrolü" icon={ShieldCheck} tone="success">
        {fixable && (
          <Button size="sm" onClick={fix} busy={busy}>
            <Wrench />
            Düzelt
          </Button>
        )}
      </CardHeader>
      {!sec ? (
        <CardBody className="grid gap-3">
          {[0, 1, 2, 3].map(i => (
            <Skeleton key={i} className="h-6" />
          ))}
        </CardBody>
      ) : (
        <ul className="divide-y">
          <li className="grid justify-items-center px-5 py-5">
            {(() => {
              const ok = sec.filter(x => x.ok).length,
                pct = sec.length ? (ok / sec.length) * 100 : 0;
              return (
                <Gauge value={pct} size={180} color={pct === 100 ? 'success' : pct >= 70 ? 'warning' : 'danger'} label={`${ok}/${sec.length} denetim tamam`} />
              );
            })()}
          </li>
          {[...sec]
            .sort((a, b) => Number(a.ok) - Number(b.ok))
            .map(s => (
              <li key={s.id} className="flex gap-3 px-5 py-3 lg:px-6">
                {s.ok ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                ) : (
                  <CircleAlert className="mt-0.5 size-4 shrink-0 text-[hsl(38_90%_42%)] dark:text-warning" />
                )}
                <div className="grid gap-0.5">
                  <span className={cn('text-[13px]', !s.ok && 'font-medium')}>{s.label}</span>
                  {!s.ok && s.fix && <span className="text-xs leading-relaxed text-muted-foreground">{s.fix}</span>}
                </div>
              </li>
            ))}
        </ul>
      )}
    </Card>
  );
}

/* ---------- veri yedeği ---------- */
/** Proje yedeği (etkin proje): Proje ayarlarında gösterilir. */
export function DataBackupCard({ ask }: { ask: AskFn }) {
  const [file, setFile] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const restore = () => {
    if (!file) return;
    ask({
      title: 'Yedekten geri yüklensin mi?',
      danger: true,
      confirm: 'Geri yükle',
      desc: (
        <>
          Yedek bu projeye yüklenir; aynı panolar ve belgeler güncellenir, şimdiki halleri önce sürüm geçmişine kaydedilir. Başka projenin yedeği yeni kayıtlar
          olarak eklenir.
          <br />
          <b className="text-foreground">{file.name}</b>
        </>
      ),
      run: async password => {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('password', password);
        const r = await api<{ boards: number; docs?: number; images: number; finance?: number }>('backup_restore', { body: fd });
        toast.success(`${r.boards} pano, ${r.docs || 0} belge, ${r.images} görsel${r.finance ? ` ve ${r.finance} finans kaydı` : ''} geri yüklendi.`);
        setFile(null);
      },
    });
  };
  return (
    <Card>
      <CardHeader title="Proje yedeği" sub="Bu projenin panoları, belgeleri, görevleri, finansı, raporları ve görselleri" icon={Archive} tone="warning" />
      <CardBody className="grid gap-4">
        <p className="text-[13px] text-muted-foreground">Arada bir indirip bilgisayarında sakla. Sunucuya bir şey olursa buradan geri yükleyebilirsin.</p>
        <a href="api.php?action=backup_download" download className={cn(buttonVariants(), 'w-fit')}>
          <Download />
          Yedeği indir
        </a>
        <div className="grid gap-2 border-t pt-4">
          <b className="text-[13px] font-semibold">Yedekten geri yükle</b>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
              <FileArchive />
              {file ? 'Başka dosya seç' : 'Zip dosyası seç'}
            </Button>
            {file && (
              <span className="min-w-0 truncate text-xs text-muted-foreground">
                {file.name} · {fmtSize(file.size)}
              </span>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept=".zip,application/zip"
            hidden
            onChange={e => {
              setFile(e.target.files?.[0] || null);
              e.target.value = '';
            }}
          />
          {file && (
            <Button variant="destructive-soft" size="sm" className="w-fit" onClick={restore}>
              Geri yükle
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

/* ---------- e-posta (SMTP) ---------- */
type MailSettings = { host: string; port: number; user: string; from_name: string; url: string; has_pass: boolean; ready: boolean; url_guess?: string };
function MailCard({ ask }: { ask: AskFn }) {
  const { me, setMe } = useApp();
  const [m, setM] = useState<MailSettings | null>(null);
  const [f, setF] = useState({ host: 'smtp.hostinger.com', port: 465, user: '', pass: '', from_name: APP_NAME, url: '' });
  const [to, setTo] = useState('');
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(false);
  const adopt = (x: MailSettings) => {
    setM(x);
    setF({ host: x.host, port: x.port, user: x.user, pass: '', from_name: x.from_name, url: x.url || x.url_guess || '' });
  };
  useEffect(() => {
    api<{ mail: MailSettings }>('mail_get')
      .then(r => {
        adopt(r.mail);
        setEdit(!r.mail.ready);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!to && me.email) setTo(me.email);
  }, [me.email, to]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF(v => ({ ...v, [k]: k === 'port' ? Number(e.target.value) : e.target.value }));

  const { evo } = useMotionPrefs();
  /** Önemli işlemler: düğme yürütür, hata formun altında yazılır. Yeni tasarımda onay düğmede görünür, form ardından kapanır. */
  const fail = (x: Error) => setErr(x.message);
  const save = async () => {
    setErr('');
    const r = await api<{ mail: MailSettings }>('mail_save', { json: f });
    const finish = () => {
      adopt(r.mail);
      setEdit(false);
      setMe({ ...me, mail_ready: r.mail.ready });
      toast.success(evo ? 'Şimdi bir deneme e-postası gönder.' : 'E-posta ayarları kaydedildi. Şimdi bir deneme e-postası gönder.');
    };
    if (evo) setTimeout(finish, 900);
    else finish();
  };
  const test = async () => {
    setErr('');
    const r = await api<{ to: string }>('mail_test', { json: { to } });
    toast.success(
      evo
        ? `${r.to} adresinin gelen kutusuna (ve gereksiz klasörüne) bak.`
        : `Deneme e-postası gönderildi: ${r.to}. Gelen kutunu (ve gereksiz klasörünü) kontrol et.`,
    );
  };
  const remove = () =>
    ask({
      title: 'E-posta ayarları kaldırılsın mı?',
      danger: true,
      confirm: 'Kaldır',
      password: false,
      desc: 'Şifre sıfırlama bağlantıları ve güvenlik uyarıları gönderilemez hâle gelir.',
      run: async () => {
        await api('mail_clear', { json: {} });
        const r = await api<{ mail: MailSettings }>('mail_get');
        adopt(r.mail);
        setEdit(true);
        setMe({ ...me, mail_ready: false });
        toast.success('E-posta ayarları kaldırıldı.');
      },
    });
  return (
    <Card>
      <CardHeader title="E-posta gönderimi" sub="Şifre sıfırlama bağlantıları ve güvenlik uyarıları bu hesaptan gider." icon={Mail} tone="primary">
        {m &&
          (m.ready ? (
            <Badge tone="success" dot>
              Hazır
            </Badge>
          ) : (
            <Badge tone="muted">Ayarlanmadı</Badge>
          ))}
      </CardHeader>
      {!m ? (
        <CardBody>
          <Skeleton className="h-24" />
        </CardBody>
      ) : edit ? (
        <form onSubmit={e => e.preventDefault()}>
          <CardBody className="grid gap-4">
            <p className="text-[13px] leading-relaxed text-secondary-foreground">
              Barındırma panelinde (Hostinger'da hPanel &gt; <b>E-postalar</b>) bir e-posta hesabı aç (örneğin <b>bildirim@alanadi.com</b>). Aşağıya o adresi ve
              şifresini yaz.
            </p>
            <div className="grid gap-4 sm:grid-cols-[1fr_110px]">
              <Field label="SMTP sunucusu">
                <Input value={f.host} onChange={set('host')} spellCheck={false} autoCapitalize="none" />
              </Field>
              <Field label="Port">
                <Input type="number" value={f.port} onChange={set('port')} />
              </Field>
            </div>
            <Field label="E-posta adresi (kullanıcı adı)">
              <Input type="email" value={f.user} onChange={set('user')} autoComplete="off" placeholder="bildirim@alanadi.com" />
            </Field>
            <Field label="E-posta hesabının şifresi">
              <Input
                type="password"
                value={f.pass}
                onChange={set('pass')}
                autoComplete="new-password"
                placeholder={m.has_pass ? 'Değiştirmeyeceksen boş bırak' : ''}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Gönderen adı">
                <Input value={f.from_name} onChange={set('from_name')} />
              </Field>
              <Field label="Panel adresi">
                <Input value={f.url} onChange={set('url')} spellCheck={false} autoCapitalize="none" placeholder="https://panel.alanadi.com" />
              </Field>
            </div>
            <p className="text-xs text-muted-foreground">
              Şifre veritabanında şifrelenerek saklanır, tarayıcıya geri gönderilmez. Panel adresi e-postadaki bağlantılarda kullanılır.
            </p>
            {err && (
              <p className="text-[13px] text-destructive" role="alert">
                {err}
              </p>
            )}
          </CardBody>
          <CardFooter>
            {m.ready && (
              <Button
                variant="ghost"
                onClick={() => {
                  adopt(m);
                  setEdit(false);
                  setErr('');
                }}
              >
                Vazgeç
              </Button>
            )}
            <Button type="submit" onAction={save} done="Kaydedildi" onFail={fail}>
              <Mail />
              Kaydet
            </Button>
          </CardFooter>
        </form>
      ) : (
        <>
          <CardBody className="grid gap-4">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
              <dt className="text-muted-foreground">Gönderen</dt>
              <dd className="truncate font-medium">
                {m.from_name} &lt;{m.user}&gt;
              </dd>
              <dt className="text-muted-foreground">Sunucu</dt>
              <dd className="truncate">
                {m.host}:{m.port}
              </dd>
              <dt className="text-muted-foreground">Panel adresi</dt>
              <dd className="truncate">{m.url}</dd>
            </dl>
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Deneme e-postası gönder" className="min-w-[200px] flex-1">
                <Input type="email" value={to} onChange={e => setTo(e.target.value)} placeholder="senin@adresin.com" />
              </Field>
              <Button variant="secondary" disabled={!to} onAction={test} done="Gönderildi" onFail={fail}>
                <Send />
                Gönder
              </Button>
            </div>
            {err && (
              <p className="text-[13px] text-destructive" role="alert">
                {err}
              </p>
            )}
            {!me.email && <p className="text-xs text-muted-foreground">Şifre sıfırlama ve uyarılar için kendi adresini Hesabım sayfasından ekle.</p>}
          </CardBody>
          <CardFooter>
            <Button variant="destructive-soft" onClick={remove}>
              Kaldır
            </Button>
            <Button variant="outline" onClick={() => setEdit(true)}>
              Düzenle
            </Button>
          </CardFooter>
        </>
      )}
    </Card>
  );
}

/* ---------- Panel adı ---------- */
function AppNameForm({ current }: { current: string }) {
  const [name, setName] = useState(current);
  const [err, setErr] = useState('');
  const clean = name.trim().replace(/\s+/g, ' ');
  /** Ad kaydedilince sayfa yenilenir: menü, sekme başlığı ve PDF'ler yeni adı açılışta okur. */
  const save = async () => {
    setErr('');
    await api('app_name_save', { json: { name: clean } });
    setTimeout(() => location.reload(), 700);
  };
  return (
    <form onSubmit={e => e.preventDefault()} className="grid gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Panel adı" className="min-w-[220px] flex-1">
          <Input id="app-name" value={name} maxLength={40} onChange={e => setName(e.target.value)} placeholder="Stüdyo Paneli" />
        </Field>
        <Button
          type="submit"
          onAction={save}
          done="Kaydedildi"
          onFail={x => setErr(x?.message === 'auth' ? '' : x?.message || String(x))}
          disabled={!clean || clean === current}
        >
          Kaydet
        </Button>
      </div>
      {err && <p className="text-[13px] text-destructive-fg">{err}</p>}
      <p className="text-[12.5px] text-muted-foreground">
        En çok 40 karakter. Kaydedince sayfa yenilenir; iki adımlı doğrulama uygulamasında eklenmiş hesaplar eski adla görünmeye devam eder.
      </p>
    </form>
  );
}
