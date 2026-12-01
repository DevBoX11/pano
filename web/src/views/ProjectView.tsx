import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Crown as PhCrown, FolderSimple } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Archive, Bot, Plug, Crown, Download, FolderPen, HardDrive, KeyRound, ScrollText, UserMinus, UserPlus, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import type { Level, Module } from '@/lib/access';
import { Page, PageHeader } from '@/components/layout';
import { useConfirm } from '@/components/confirm';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Avatar, Badge, Note, Skeleton } from '@/components/ui/misc';
import { SettingsAccordion, SettingsGroup, SettingsRow } from '@/components/ui/settings';
import { AiCard } from './AiSettings';
import { ReportKeysCard } from './ReportKeys';
import { DataBackupCard } from './SystemView';
import { fmtUsage } from './ProjectsView';
import { ProjectAiConnections } from './AiConnections';
import { ago, logLabel } from '@/lib/labels';
import { fmtBytes } from '@/lib/utils';
import { useMotionPrefs } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { IconTile } from '@/components/icon-tile';

type Member = {
  user_id: number;
  username: string;
  full_name: string | null;
  email: string | null;
  owner: boolean;
  perms: Record<Module, Level>;
  last_login_at: string | null;
};
type Data = { members: Member[]; modules: { key: Module; label: string }[]; mail_ready: boolean };

const LEVELS: [Level, string][] = [
  ['none', 'Yok'],
  ['view', 'Görür'],
  ['edit', 'Düzenler'],
  ['delete', 'Siler'],
];
const errMsg = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));
/** Yeni tasarım: tam yetki (Siler) sade kalır, altındaki seviyeler renkle ayrışır. */
const LEVEL_TONE: Record<Level, string> = {
  delete: '',
  edit: 'bg-primary/[.07] text-accent-foreground evodark:bg-primary/[.16]',
  view: 'bg-primary/[.07] text-accent-foreground evodark:bg-primary/[.16]',
  none: 'text-muted-foreground',
};
/** Yeni tasarım: boş girişte "Ekle" soluk değil, okunur gri; yazınca asıl düğme rengine döner. */
const CALM_DISABLED =
  'evo:disabled:bg-none evo:disabled:bg-foreground/[.07] evo:disabled:text-secondary-foreground evo:disabled:opacity-100 evo:disabled:shadow-none evodark:disabled:bg-white/[.1]';

/** Proje ayarları (yalnızca proje sahibi): ad, ekip ve yetkiler, yapay zekâ ve rapor anahtarları. */
export function ProjectView() {
  const { me, setMe } = useApp();
  const { evo } = useMotionPrefs();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [name, setName] = useState(me.project?.name || '');
  const [who, setWho] = useState('');
  const [dlg, ask] = useConfirm();
  const [usage, setUsage] = useState<{ quota_bytes: number; used_bytes: number } | null>(null);
  const [logs, setLogs] = useState<{ created_at: string | null; event: string; username: string | null; detail: string | null }[] | null>(null);
  const loadUsage = () =>
    api<{ quota_bytes: number; used_bytes: number }>('project_usage')
      .then(setUsage)
      .catch(() => {});
  const loadLogs = () =>
    api<{ logs: NonNullable<typeof logs> }>('project_logs')
      .then(r => setLogs(r.logs))
      .catch(() => setLogs([]));
  const load = useCallback(
    () =>
      api<Data>('members')
        .then(r => {
          setData(r);
          setErr('');
        })
        .catch(e => setErr(errMsg(e))),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  // Yeni tasarımda alan başlıkta görünür: açılışta yüklenir
  // Yeni tasarımda alan ve kayıtlar başlıkta görünür: açılışta yüklenir (son olay, son yedek)
  useEffect(() => {
    if (evo) {
      loadUsage();
      loadLogs();
    }
  }, [evo]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastLog = logs?.find(l => l.created_at);
  const lastBackup = logs?.find(l => l.event === 'backup_download' && l.created_at);

  const saving = useRef(false);
  const skipBlur = useRef(false);
  const saveName = async () => {
    const next = name.trim();
    if (!next) return setName(me.project?.name || '');
    if (next === me.project?.name || saving.current) return;
    saving.current = true;
    try {
      await api('project_rename', { json: { name: next } });
      if (me.project) setMe({ ...me, project: { ...me.project, name: next } });
      toast.success('Projenin adı kaydedildi.');
    } catch (x) {
      toast.error(errMsg(x));
    } finally {
      saving.current = false;
    }
  };
  const rename = (e: React.FormEvent) => {
    e.preventDefault();
    saveName();
  };
  /** Önemli işlem: "Ekle" düğmesi yürütür. Yeni tasarımda onay düğmede görünür; kutu onay görününce boşalır. */
  const add = async () => {
    const w = who.trim();
    await api('member_add', { json: { who: w } });
    if (evo) toast.success(w.includes('@') ? `Şifre belirleme bağlantısı gönderildi: ${w}` : `${w} şimdilik her modülü yalnızca görür.`);
    else toast.success(w.includes('@') ? `${w} eklendi; şifre belirleme bağlantısı gönderildi.` : `${w} projeye eklendi. Şimdilik her modülü yalnızca görür.`);
    load();
    if (evo) setTimeout(() => setWho(''), 900);
    else setWho('');
  };
  const update = async (m: Member, patch: { perms?: Record<Module, Level>; owner?: boolean }) => {
    try {
      await api('member_update', { json: { user_id: m.user_id, ...patch } });
      toast.success(
        patch.owner === undefined
          ? `${m.full_name || m.username}: yetkiler kaydedildi.`
          : patch.owner
            ? `${m.username} artık proje sahibi.`
            : `${m.username} artık üye.`,
      );
      load();
    } catch (x) {
      toast.error(errMsg(x));
    }
  };
  const remove = (m: Member) =>
    ask({
      title: `${m.full_name || m.username} projeden çıkarılsın mı?`,
      danger: true,
      confirm: 'Projeden çıkar',
      password: false,
      desc: 'Kişinin hesabı silinmez; yalnızca bu projeye erişimi kalkar. Yaptığı işler projede kalır.',
      run: async () => {
        await api('member_remove', { json: { user_id: m.user_id } });
        toast.success(`${m.username} projeden çıkarıldı.`);
        load();
      },
    });

  const owners = data?.members.filter(m => m.owner).map(m => m.full_name || m.username) ?? [];
  const dirty = !!name.trim() && name.trim() !== me.project?.name;
  const aiRows = (
    <>
      <SettingsRow id="ai" icon={Bot} tone="info" title="Araştırma ajanı" status="Benzer oyunları web'de araştırır">
        <AiCard ask={ask} />
      </SettingsRow>
      <SettingsRow id="ai-grants" icon={Plug} tone="teal" title="Asistan bağlantıları" status="Ekibin Claude ya da ChatGPT bağlantıları">
        <ProjectAiConnections ask={ask} />
      </SettingsRow>
    </>
  );
  const reportRow = (
    <SettingsRow
      id="report-keys"
      icon={KeyRound}
      tone="primary"
      title="Rapor anahtarları"
      status="Rapor aracının PDF rapor ve onaylı değişiklik göndermesi için"
    >
      <ReportKeysCard ask={ask} />
    </SettingsRow>
  );
  // Yeni tasarım: ayar sayfaları (Proje, Hesabım, Sistem) aynı ortalanmış sütunda
  const Column = evo ? SettingsColumn : Fragment;

  return (
    <Page>
      <PageHeader title="Proje ayarları" desc="Projenin adı, ekibin ve kimin neyi yapabileceği." />
      <Column>
        {evo && (
          <section aria-label="Proje özeti" className="flex items-center gap-3.5 px-1 pt-1">
            <IconTile icon={FolderSimple} tone="pink" />
            <div className="grid min-w-0 flex-1 gap-1">
              <form onSubmit={rename} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <input
                  aria-label="Proje adı"
                  value={name}
                  maxLength={80}
                  onChange={e => setName(e.target.value)}
                  onBlur={() => {
                    if (skipBlur.current) skipBlur.current = false;
                    else saveName();
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Escape') {
                      skipBlur.current = true;
                      setName(me.project?.name || '');
                      e.currentTarget.blur();
                    }
                  }}
                  title="Adı değiştirmek için yaz; Enter ile kaydet"
                  className="-mx-1.5 h-8 w-full min-w-0 max-w-[420px] rounded-[7px] border border-transparent bg-transparent px-1.5 text-[15px] font-semibold tracking-[-0.01em] text-foreground outline-none transition-[background-color,box-shadow,border-color] duration-200 hover:bg-foreground/[.05] focus-visible:border-ring/50 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-ring/15 evodark:hover:bg-white/[.08] evodark:focus-visible:bg-white/[.06]"
                />
                {dirty && <span className="text-[11.5px] text-muted-foreground">Enter ile kaydet · Esc ile vazgeç</span>}
              </form>
              <dl className="flex flex-wrap gap-x-4 gap-y-0.5 text-[12.5px] text-muted-foreground">
                <div className="flex min-w-0 gap-1.5">
                  <dt>{owners.length > 1 ? 'Sahipler' : 'Sahip'}</dt>
                  <dd className="truncate text-foreground">{data ? owners.join(', ') || '—' : '…'}</dd>
                </div>
                <div className="flex gap-1.5">
                  <dt>Ekip</dt>
                  <dd className="tabular-nums text-foreground">{data ? `${data.members.length} kişi` : '…'}</dd>
                </div>
                <div className="flex gap-1.5">
                  <dt>Alan</dt>
                  <dd className="tabular-nums text-foreground">{usage ? fmtUsage(usage.used_bytes, usage.quota_bytes) : 'hesaplanıyor…'}</dd>
                </div>
              </dl>
            </div>
          </section>
        )}
        {me.project?.frozen && (
          <Note tone="warning" title="Proje donduruldu">
            Sistem yöneticisi bu projeyi dondurdu. Herkes okuyabilir, kimse değiştiremez.
          </Note>
        )}
        <SettingsAccordion defaultOpen="team">
          {!evo && (
            <SettingsGroup title="Proje">
              <SettingsRow id="name" icon={FolderPen} tone="pink" title="Proje adı" value={me.project?.name}>
                <form onSubmit={rename} className="flex flex-wrap items-center gap-2">
                  <Input aria-label="Proje adı" value={name} maxLength={80} onChange={e => setName(e.target.value)} className="max-w-[320px]" />
                  <Button type="submit" size="sm" disabled={!name.trim() || name.trim() === me.project?.name}>
                    Kaydet
                  </Button>
                </form>
              </SettingsRow>
            </SettingsGroup>
          )}

          <SettingsGroup
            help="team"
            title="Ekip"
            footer={
              // Yeni tasarım: yetki tablosu yokken (tek kişilik ekip) seviye açıklaması da yok
              evo && (!data || data.members.length < 2)
                ? undefined
                : 'Yok: modül menüde görünmez. Görür: bakar ve indirir. Düzenler: ekler ve değiştirir ama silemez. Siler: siler ve eski sürüme döner. Proje sahibi her şeyi yapar.'
            }
          >
            <SettingsRow id="team" icon={Users} tone="teal" title="Üyeler" value={data ? `${data.members.length} kişi` : undefined}>
              <div className="grid gap-4">
                <form onSubmit={e => e.preventDefault()} className="flex flex-wrap items-center gap-2">
                  <Input
                    aria-label="Eklenecek kişi"
                    value={who}
                    onChange={e => setWho(e.target.value)}
                    placeholder="kullanıcı adı ya da e-posta"
                    autoComplete="off"
                    className="max-w-[320px]"
                  />
                  <Button type="submit" size="sm" onAction={add} done="Eklendi" disabled={!who.trim()} className={CALM_DISABLED}>
                    <UserPlus />
                    Ekle
                  </Button>
                </form>
                {data && !data.mail_ready && (
                  <p className="text-xs text-muted-foreground">E-posta gönderimi kapalı: yalnızca hesabı olan kişileri kullanıcı adıyla ekleyebilirsin.</p>
                )}
                {err && <p className="text-[13px] text-destructive">{err}</p>}
                {!data && !err ? (
                  <Skeleton className="h-24" />
                ) : evo && data && data.members.length === 1 ? (
                  // Yeni tasarım: tek kişilik ekipte boş yetki tablosu yerine tek satır
                  <div className="grid gap-2">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={data.members[0].full_name || data.members[0].username} />
                      <div className="grid min-w-0 gap-0.5">
                        <b className="truncate text-[13px] font-semibold">
                          {data.members[0].full_name || data.members[0].username}
                          {data.members[0].user_id === me.id && <span className="ml-1.5 text-xs font-normal text-muted-foreground">sen</span>}
                        </b>
                        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                          <PhCrown weight="fill" className="size-3.5" aria-hidden />
                          Sahip · bütün modüller
                        </span>
                      </div>
                    </div>
                    <p className="text-[12.5px] text-muted-foreground">
                      {data.members[0].user_id === me.id ? 'Ekipte yalnız sen varsın.' : 'Ekipte tek kişi var.'} Üye ekleyince modül yetkileri burada görünür.
                    </p>
                  </div>
                ) : (
                  data && (
                    <div className="overflow-x-auto">
                      <table className="ui-table">
                        <thead>
                          <tr>
                            <th>Kişi</th>
                            {data.modules.map(m => (
                              <th key={m.key}>{m.label}</th>
                            ))}
                            <th className="w-0" />
                          </tr>
                        </thead>
                        <tbody>
                          {data.members.map(m => (
                            <tr key={m.user_id}>
                              <td>
                                <div className="flex items-center gap-2.5">
                                  <Avatar name={m.full_name || m.username} />
                                  <div className="grid gap-0.5">
                                    <b className="whitespace-nowrap text-[13px] font-semibold">
                                      {m.full_name || m.username}
                                      {m.user_id === me.id && <span className="ml-1.5 text-xs font-normal text-muted-foreground">sen</span>}
                                    </b>
                                    <span className="whitespace-nowrap text-xs text-muted-foreground">@{m.username}</span>
                                  </div>
                                  {m.owner && !evo && <Badge tone="info">Sahip</Badge>}
                                </div>
                              </td>
                              {m.owner && evo ? (
                                <td colSpan={data.modules.length}>
                                  <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                                    <PhCrown weight="fill" className="size-3.5" aria-hidden />
                                    Sahip · bütün modüller
                                  </span>
                                </td>
                              ) : (
                                data.modules.map(mod => (
                                  <td key={mod.key}>
                                    {m.owner ? (
                                      <span className="text-xs text-muted-foreground">Hepsi</span>
                                    ) : (
                                      <NativeSelect
                                        aria-label={`${m.username}: ${mod.label}`}
                                        value={m.perms[mod.key]}
                                        onChange={e => update(m, { perms: { ...m.perms, [mod.key]: e.target.value as Level } })}
                                        className={evo ? cn('h-7 w-auto min-w-[84px] pr-6', LEVEL_TONE[m.perms[mod.key]]) : 'h-8 min-w-[104px]'}
                                      >
                                        {LEVELS.map(([v, l]) => (
                                          <option key={v} value={v}>
                                            {l}
                                          </option>
                                        ))}
                                      </NativeSelect>
                                    )}
                                  </td>
                                ))
                              )}
                              <td>
                                <div className="flex gap-1">
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={m.owner ? `${m.username}: sahipliği al` : `${m.username}: sahip yap`}
                                    title={m.owner ? 'Sahipliği al' : 'Sahip yap'}
                                    onClick={() => update(m, { owner: !m.owner })}
                                  >
                                    <Crown />
                                  </Button>
                                  {/* Yeni tasarım: kendi satırında "projeden çıkar" yok */}
                                  {!(evo && m.user_id === me.id) && (
                                    <Button
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label={`${m.username}: projeden çıkar`}
                                      title="Projeden çıkar"
                                      className="hover:text-destructive"
                                      onClick={() => remove(m)}
                                    >
                                      <UserMinus />
                                    </Button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                )}
              </div>
            </SettingsRow>
          </SettingsGroup>

          <SettingsGroup title="Veri" help="backup" footer="Alan; görsellerin, finans belgelerinin ve rapor PDF'lerinin (eski sürümler dahil) toplamıdır.">
            <SettingsRow
              id="usage"
              icon={HardDrive}
              tone="orange"
              title="Alan"
              value={
                evo
                  ? usage
                    ? fmtUsage(usage.used_bytes, usage.quota_bytes)
                    : 'hesaplanıyor…'
                  : usage
                    ? `${fmtBytes(usage.used_bytes)} / ${fmtBytes(usage.quota_bytes)}`
                    : undefined
              }
              alert={!!usage && usage.used_bytes / Math.max(1, usage.quota_bytes) >= 0.9}
              action={
                usage ? (
                  // Yeni tasarım: doluluk satırda da görünür (asıl ölçü satır açılınca, erişilebilir adıyla)
                  <span aria-hidden className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-foreground/[.08] sm:block evodark:bg-white/[.1]">
                    <span
                      className={cn('block h-full rounded-full', usage.used_bytes / Math.max(1, usage.quota_bytes) >= 0.9 ? 'bg-warning' : 'bg-primary')}
                      style={{ width: `${Math.max(usage.used_bytes ? 4 : 0, Math.min(100, (usage.used_bytes / Math.max(1, usage.quota_bytes)) * 100))}%` }}
                    />
                  </span>
                ) : undefined
              }
              onOpen={loadUsage}
            >
              {usage ? (
                <div className="grid gap-2">
                  <div
                    role="progressbar"
                    aria-label="Kullanılan alan"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round((usage.used_bytes / Math.max(1, usage.quota_bytes)) * 100)}
                    className="h-2 overflow-hidden rounded-full bg-foreground/[.08]"
                  >
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.min(100, (usage.used_bytes / Math.max(1, usage.quota_bytes)) * 100)}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">Daha fazla alan için sistem yöneticisine yaz.</p>
                </div>
              ) : (
                <Skeleton className="h-6" />
              )}
            </SettingsRow>
            <SettingsRow
              id="backup"
              icon={Archive}
              tone="warning"
              title="Proje yedeği"
              status={evo ? (lastBackup?.created_at ? `Son yedek: ${ago(new Date(lastBackup.created_at))}` : 'Elle alınır') : 'İndir ya da geri yükle'}
              action={
                // Yeni tasarım: satır içinde de aynı indirme (asıl düğme satır açılınca)
                <a
                  href="api.php?action=backup_download"
                  download
                  onClick={() => setTimeout(loadLogs, 4000)}
                  className={buttonVariants({ size: 'sm', variant: 'outline' })}
                >
                  <Download />
                  İndir
                </a>
              }
            >
              <DataBackupCard ask={ask} />
            </SettingsRow>
            <SettingsRow
              id="logs"
              icon={ScrollText}
              tone="info"
              title="Kayıtlar"
              status={
                evo && lastLog?.created_at ? (
                  <>
                    {/* Erişilebilir ad "Kayıtlar Bu projede…" ile başlamaya devam eder */}
                    <span className="sr-only">Bu projede son 100 olay · </span>
                    Son olay: {ago(new Date(lastLog.created_at))}
                  </>
                ) : (
                  'Bu projede son 100 olay'
                )
              }
              onOpen={loadLogs}
            >
              {logs ? (
                logs.length ? (
                  <ul className="grid gap-1.5">
                    {logs.map((l, i) => (
                      <li key={i} className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                        <span className="text-xs tabular-nums text-muted-foreground">{l.created_at ? ago(new Date(l.created_at)) : ''}</span>
                        <b className="font-medium">{logLabel(l.event)[0]}</b>
                        <span className="text-muted-foreground">
                          {l.username ? `${l.username}` : ''}
                          {l.detail ? ` · ${l.detail}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-muted-foreground">Henüz kayıt yok.</p>
                )
              ) : (
                <Skeleton className="h-16" />
              )}
            </SettingsRow>
          </SettingsGroup>

          {evo ? (
            // Yeni tasarım: tek satırlık "Program erişimi" grubu Yapay zekâ kartına katıldı
            <SettingsGroup
              title="Yapay zekâ ve program erişimi"
              footer="Gemini ve Tavily anahtarları bu projeye aittir; anahtar yoksa araştırma kapalıdır. Rapor anahtarı yalnızca bu projeye rapor ve onaylı değişiklik gönderir; panele giriş yapmaz."
            >
              {aiRows}
              {reportRow}
            </SettingsGroup>
          ) : (
            <>
              <SettingsGroup title="Yapay zekâ" footer="Bu projenin kendi Gemini ve Tavily anahtarları. Anahtar yoksa araştırma kapalıdır.">
                {aiRows}
              </SettingsGroup>

              <SettingsGroup title="Program erişimi" footer="Rapor anahtarı yalnızca bu projeye rapor ve onaylı değişiklik gönderir; panele giriş yapmaz.">
                {reportRow}
              </SettingsGroup>
            </>
          )}
        </SettingsAccordion>
      </Column>
      {dlg}
    </Page>
  );
}

/** Yeni tasarım: Proje ayarları, Hesabım ve Sistem aynı genişlikte ortalanmış sütun. */
function SettingsColumn({ children }: { children?: React.ReactNode }) {
  return <div className="mx-auto grid w-full max-w-[720px] gap-8 lg:max-w-[820px] lg:gap-5">{children}</div>;
}
