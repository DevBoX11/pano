import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshButton } from '@/components/ui/refresh';
import { SEARCH } from '@/components/ui/filter';
import { ScrollText, Search } from 'lucide-react';
import { api } from '@/lib/api';
import { ago, logLabel, type Tone } from '@/lib/labels';
import { cn, fmtTime } from '@/lib/utils';
import { Page, PageHeader } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge, Empty, Segmented, Skeleton } from '@/components/ui/misc';
import { SettingsAccordion, SettingsGroup, SettingsRow } from '@/components/ui/settings';
import { Bars, Legend } from '@/components/charts';
import { logsByDay, AUTH_EVENTS } from '@/lib/stats';
import {
  Archive,
  ArrowCounterClockwise,
  ChartBar,
  CloudArrowDown,
  Envelope,
  FilePdf,
  FileText,
  Fingerprint,
  FloppyDisk,
  FolderPlus,
  Gear,
  GithubLogo,
  Image,
  Key,
  LinkSimple,
  LockOpen,
  Money,
  PencilSimpleLine,
  Plug,
  Robot,
  ShieldCheck,
  ShieldWarning,
  SignIn,
  SignOut,
  Snowflake,
  Trash,
  UserGear,
  UserMinus,
  UserPlus,
  type Icon as PhIcon,
} from '@phosphor-icons/react';
import { useApp } from '@/lib/app';
import { useMotionPrefs } from '@/lib/motion';
import { pdfToast } from '@/lib/pdf';
import { logsPdf } from '@/lib/exports';

type Log = { created_at: string; event: string; ip: string; user_agent: string; detail: string; username: string | null };
const SHOW_DETAIL = [
  'save',
  'update',
  'rollback',
  'gh_connect',
  'restore',
  'doc_restore',
  'user_add',
  'user_update',
  'user_delete',
  'share_create',
  'backup_restore',
  'login_ok',
  'passkey_add',
  'session_revoke',
  'sec_fix',
  'password_change',
  'password_reset',
  'email_change',
  'mail_settings',
  'mail_test',
  'mail_fail',
];

function device(ua: string) {
  const os = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'Mac'
          : /Windows/.test(ua)
            ? 'Windows'
            : /Linux/.test(ua)
              ? 'Linux'
              : 'Bilinmeyen cihaz';
  const br = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : '';
  return br ? `${os} · ${br}` : os;
}
const fmtClock = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' });
const fmtDay = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
const TONE_BADGE: Record<Tone, 'success' | 'danger' | 'default' | 'muted'> = { success: 'success', danger: 'danger', info: 'default', muted: 'muted' };
type Group = [string, { l: Log; i: number }[]];
type Filter = 'all' | 'auth' | 'change' | 'danger';
const AUTH = AUTH_EVENTS;

export function LogsView() {
  const { me } = useApp();
  const { evo } = useMotionPrefs();
  const [logs, setLogs] = useState<Log[] | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [f, setF] = useState<Filter>('all');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setBusy(true);
    api<{ logs: Log[] }>('logs')
      .then(r => {
        setLogs(r.logs);
        setErr('');
      })
      .catch(e => setErr(e?.message === 'auth' ? '' : e?.message || String(e)))
      .finally(() => setBusy(false));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(
    () =>
      (logs || []).filter(l => {
        if (f === 'auth' && !AUTH.includes(l.event)) return false;
        if (f === 'change' && AUTH.includes(l.event)) return false;
        if (f === 'danger' && logLabel(l.event)[1] !== 'danger') return false;
        if (!q) return true;
        const s = [logLabel(l.event)[0], l.username, l.ip, l.detail, device(l.user_agent || '')].join(' ').toLocaleLowerCase('tr');
        return s.includes(q.toLocaleLowerCase('tr'));
      }),
    [logs, q, f],
  );
  const days = useMemo(() => logsByDay(logs || [], 14), [logs]);
  const groups = useMemo(() => {
    const out: Group[] = [];
    const today = new Date();
    const key = (d: Date) => d.toDateString();
    const yest = new Date(today);
    yest.setDate(today.getDate() - 1);
    shown.forEach((l, i) => {
      const d = new Date(l.created_at);
      const name = key(d) === key(today) ? 'Bugün' : key(d) === key(yest) ? 'Dün' : fmtDay.format(d);
      const last = out[out.length - 1];
      if (last && last[0] === name) last[1].push({ l, i });
      else out.push([name, [{ l, i }]]);
    });
    return out;
  }, [shown]);
  const nAuth = (logs || []).filter(l => AUTH.includes(l.event)).length,
    nWarn = (logs || []).filter(l => logLabel(l.event)[1] === 'danger').length;

  return (
    <Page>
      <PageHeader title="Kayıtlar" desc="Paneldeki son 100 olay. Tanımadığın bir giriş görürsen şifreni değiştir.">
        <Button variant="outline" disabled={!shown.length} onClick={() => pdfToast(() => logsPdf(shown, device, me.user))}>
          <FilePdf />
          PDF
        </Button>
        <RefreshButton onClick={load} busy={busy} />
      </PageHeader>
      <div className="mx-auto grid w-full max-w-[760px] gap-6 lg:max-w-[920px] lg:gap-4">
        <SettingsAccordion>
          <SettingsGroup>
            <SettingsRow
              id="chart"
              icon={ChartBar}
              tone="teal"
              title="Son 14 gün"
              status={logs ? `${nAuth} giriş ve hesap olayı · ${logs.length - nAuth} değişiklik · ${nWarn} uyarı` : 'Yükleniyor…'}
              value={
                logs && nWarn > 0 ? (
                  <Badge tone="danger" dot>
                    {nWarn} uyarı
                  </Badge>
                ) : null
              }
            >
              <div className="grid gap-3">
                <Legend
                  series={[
                    { label: 'Giriş', color: 'primary' },
                    { label: 'Değişiklik', color: 'teal' },
                    { label: 'Uyarı', color: 'danger' },
                  ]}
                />
                {!logs ? (
                  <Skeleton className="h-[180px]" />
                ) : (
                  <Bars
                    stacked
                    height={180}
                    data={days}
                    x="gun"
                    series={[
                      { key: 'giris', label: 'Giriş', color: 'primary' },
                      { key: 'degisiklik', label: 'Değişiklik', color: 'teal' },
                      { key: 'uyari', label: 'Uyarı', color: 'danger' },
                    ]}
                  />
                )}
              </div>
            </SettingsRow>
          </SettingsGroup>
        </SettingsAccordion>

        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            value={f}
            onChange={setF}
            options={[
              ['all', 'Tümü'],
              ['auth', 'Giriş'],
              ['change', 'Değişiklik'],
              ['danger', 'Uyarı'],
            ]}
          />
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground evo:left-2.5 evo:size-3.5" />
            <Input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Kayıtlarda ara"
              className={cn('h-10 pl-10', SEARCH, 'evo:pl-8')}
              aria-label="Kayıtlarda ara"
            />
          </div>
        </div>

        {err && <p className="text-[13px] text-destructive">{err}</p>}
        {!logs && !err ? (
          <div className="grid gap-2">
            {[0, 1, 2, 3].map(i => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : logs && shown.length === 0 ? (
          <Empty icon={ScrollText} title={logs.length ? 'Eşleşen kayıt yok' : 'Henüz kayıt yok'} />
        ) : evo ? (
          logs && <LogTable groups={groups} />
        ) : (
          logs && (
            <SettingsAccordion>
              <div className="grid gap-6">
                {groups.map(([day, items]) => (
                  <SettingsGroup key={day} title={`${day} · ${items.length} olay`}>
                    {items.map(({ l, i }) => {
                      const [label, tone] = logLabel(l.event);
                      const detail = l.event === 'login_fail' && l.detail ? `denenen ad: ${l.detail}` : SHOW_DETAIL.includes(l.event) ? l.detail : '';
                      const d = new Date(l.created_at);
                      const kind = tone === 'danger' ? [ShieldWarning, 'danger'] : AUTH.includes(l.event) ? [SignIn, 'primary'] : [PencilSimpleLine, 'teal'];
                      return (
                        <SettingsRow
                          key={i}
                          id={`l${i}`}
                          icon={kind[0] as React.ElementType}
                          tone={kind[1] as 'danger'}
                          title={<span className={cn(tone === 'danger' && 'text-destructive')}>{label}</span>}
                          status={[l.username || 'Bilinmeyen', device(l.user_agent || ''), detail].filter(Boolean).join(' · ')}
                          value={<span className="tabular-nums">{fmtClock.format(d)}</span>}
                        >
                          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[13px]">
                            <dt className="text-muted-foreground">Olay</dt>
                            <dd>
                              <Badge tone={TONE_BADGE[tone]} dot>
                                {label}
                              </Badge>
                            </dd>
                            <dt className="text-muted-foreground">Kullanıcı</dt>
                            <dd>{l.username || '—'}</dd>
                            {detail && (
                              <>
                                <dt className="text-muted-foreground">Ayrıntı</dt>
                                <dd className="break-words">{detail}</dd>
                              </>
                            )}
                            <dt className="text-muted-foreground">Cihaz</dt>
                            <dd>{device(l.user_agent || '')}</dd>
                            <dt className="text-muted-foreground">IP adresi</dt>
                            <dd className="font-mono text-[12px]">{l.ip || '—'}</dd>
                            <dt className="text-muted-foreground">Zaman</dt>
                            <dd>
                              {fmtTime.format(d)} · {ago(d)}
                            </dd>
                          </dl>
                        </SettingsRow>
                      );
                    })}
                  </SettingsGroup>
                ))}
              </div>
            </SettingsAccordion>
          )
        )}
      </div>
    </Page>
  );
}

/** Yeni tasarım: kayıtlı ayrıntı her olayda görünür (hangi proje, hangi kullanıcı…); yoksa olay teşhis edilemez. */
function detailOf(l: Log) {
  return l.event === 'login_fail' && l.detail ? `denenen ad: ${l.detail}` : l.detail || '';
}

/** Yeni tasarım: olay türüne göre simge (kalem her şey için değil). */
const EXACT_ICON: Record<string, PhIcon> = {
  login_ok: SignIn,
  login_fail: ShieldWarning,
  logout: SignOut,
  setup: UserPlus,
  reauth: ShieldCheck,
  reauth_fail: ShieldWarning,
  password_change: Key,
  password_reset: Key,
  reset_request: Key,
  reset_sent: Envelope,
  email_change: Envelope,
  mail_settings: Gear,
  mail_test: Envelope,
  mail_fail: Envelope,
  totp_on: ShieldCheck,
  totp_off: LockOpen,
  passkey_add: Fingerprint,
  passkey_delete: Fingerprint,
  session_revoke: SignOut,
  sec_fix: ShieldCheck,
  save: FloppyDisk,
  upload: Image,
  update: CloudArrowDown,
  rollback: ArrowCounterClockwise,
  restore: ArrowCounterClockwise,
  doc_restore: ArrowCounterClockwise,
  gh_connect: GithubLogo,
  gh_disconnect: GithubLogo,
  project_create: FolderPlus,
  project_rename: Gear,
  project_update: Gear,
  project_freeze: Snowflake,
  project_unfreeze: Snowflake,
  project_owner_add: UserGear,
  member_add: UserPlus,
  member_update: UserGear,
  member_remove: UserMinus,
  user_add: UserPlus,
  user_update: UserGear,
  user_delete: UserMinus,
  share_create: LinkSimple,
  share_revoke: LinkSimple,
  backup_download: Archive,
  full_backup_download: Archive,
  backup_restore: ArrowCounterClockwise,
  ai_key_set: Key,
  ai_key_removed: Key,
  ai_connect: Plug,
  ai_revoke: Plug,
  report_key_create: Key,
  report_key_revoke: Key,
  report_key_fail: ShieldWarning,
  report_add: FileText,
  approval_add: FileText,
  fin_rate_settings: Gear,
  fin_account: Gear,
};
function eventIcon(event: string): PhIcon {
  if (EXACT_ICON[event]) return EXACT_ICON[event];
  if (/_delete$|_remove/.test(event)) return Trash;
  if (event.startsWith('fin_')) return Money;
  if (event.startsWith('ai_')) return Robot;
  return AUTH.includes(event) ? SignIn : PencilSimpleLine;
}

/** Yeni tasarım (evo): ardışık aynı olay (olay + kişi + cihaz) tek satırda "×n" olur. */
type Run = { key: string; items: Log[] };
function runs(items: { l: Log; i: number }[]): Run[] {
  const out: Run[] = [];
  let sig = '';
  for (const { l, i } of items) {
    const next = [l.event, l.username || '', device(l.user_agent || '')].join('\u0000');
    const last = out[out.length - 1];
    if (last && next === sig) last.items.push(l);
    else out.push({ key: `l${i}`, items: [l] });
    sig = next;
  }
  return out;
}

const COLS = 'grid grid-cols-[44px_minmax(0,1fr)_minmax(0,9rem)] items-center gap-x-3 sm:grid-cols-[48px_minmax(0,1fr)_minmax(0,9rem)_minmax(0,10rem)]';

function LogTable({ groups }: { groups: Group[] }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const toggle = (k: string) =>
    setOpen(prev => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  return (
    <section aria-label="Olay kaydı" className="ui-card overflow-hidden">
      <div aria-hidden className={cn(COLS, 'h-7 border-b border-foreground/[.08] px-3.5 text-[11.5px] font-medium text-muted-foreground')}>
        <span>Saat</span>
        <span>Olay</span>
        <span>Kişi</span>
        <span className="hidden sm:block">Cihaz</span>
      </div>
      {groups.map(([day, items]) => (
        <div key={day} role="group" aria-label={`${day}, ${items.length} olay`}>
          <h2 className="flex h-8 items-baseline gap-2 border-b border-foreground/[.06] bg-foreground/[.025] px-3.5 pt-[7px] text-[12.5px] font-semibold text-foreground">
            {day}
            <span className="font-normal tabular-nums text-muted-foreground">{items.length} olay</span>
          </h2>
          <ul>
            {runs(items).map(r => (
              <LogRow key={r.key} id={r.key} run={r.items} open={open.has(r.key)} onToggle={() => toggle(r.key)} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function LogRow({ id, run, open, onToggle }: { id: string; run: Log[]; open: boolean; onToggle: () => void }) {
  const l = run[0];
  const [label, tone] = logLabel(l.event);
  const danger = tone === 'danger';
  const Icon = eventIcon(l.event);
  const detail = detailOf(l);
  // Ardışık tekrarlarda ayrıntı hepsinde aynıysa satırda gösterilir
  const rowDetail = run.every(x => detailOf(x) === detail) ? detail : '';
  const dev = device(l.user_agent || '');
  const d = new Date(l.created_at);
  const n = run.length;
  return (
    <li className="border-b border-foreground/[.06] last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-d`}
        onClick={onToggle}
        className={cn(
          COLS,
          'min-h-9 w-full px-3.5 py-1.5 text-left outline-none hover:bg-foreground/[.035] focus-visible:bg-foreground/[.05] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
          open && 'bg-foreground/[.035]',
        )}
      >
        <time dateTime={l.created_at} className="text-[12.5px] tabular-nums text-muted-foreground">
          {fmtClock.format(d)}
        </time>
        <span className="flex min-w-0 items-center gap-2 text-[13px] text-foreground">
          {/* Tek uyarı işareti: kırmızı simge (ekran okuyucuya "Uyarı") */}
          <Icon size={16} weight={danger ? 'fill' : 'regular'} aria-hidden className={cn('shrink-0', danger ? 'text-destructive' : 'text-muted-foreground')} />
          {danger && <span className="sr-only">Uyarı:</span>}
          <span className="shrink-0">{label}</span>
          {n > 1 && (
            <Badge tone="muted" className="tabular-nums" aria-label={`${n} kez`}>
              ×{n}
            </Badge>
          )}
          {rowDetail && (
            <span className="min-w-0 truncate text-[12.5px] text-muted-foreground">
              <span aria-hidden>· </span>
              {rowDetail}
            </span>
          )}
        </span>
        <span className="truncate text-[12.5px] text-secondary-foreground">{l.username || 'Bilinmeyen'}</span>
        <span className="hidden truncate text-[12.5px] text-muted-foreground sm:block">{dev}</span>
      </button>
      {open && (
        <div id={`${id}-d`} className="pb-3 pl-[calc(0.875rem+44px+0.75rem)] pr-3.5 pt-1 sm:pl-[calc(0.875rem+48px+0.75rem)]">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-[12.5px]">
            <dt className="text-muted-foreground">Kullanıcı</dt>
            <dd>{l.username || '—'}</dd>
            <dt className="text-muted-foreground">Cihaz</dt>
            <dd>{dev}</dd>
            {n === 1 ? (
              <>
                {detail && (
                  <>
                    <dt className="text-muted-foreground">Ayrıntı</dt>
                    <dd className="break-words">{detail}</dd>
                  </>
                )}
                <dt className="text-muted-foreground">IP adresi</dt>
                <dd className="font-mono text-[12px]">{l.ip || '—'}</dd>
                <dt className="text-muted-foreground">Zaman</dt>
                <dd>
                  {fmtTime.format(d)} · {ago(d)}
                </dd>
              </>
            ) : (
              <>
                <dt className="text-muted-foreground">Tekrar</dt>
                <dd>
                  <ul className="grid gap-0.5">
                    {run.map((x, k) => {
                      const xd = new Date(x.created_at);
                      const xs = detailOf(x);
                      return (
                        <li key={k} className="flex min-w-0 flex-wrap gap-x-3">
                          <span className="tabular-nums">{fmtTime.format(xd)}</span>
                          <span className="font-mono text-[12px] text-muted-foreground">{x.ip || '—'}</span>
                          {xs && <span className="break-words text-muted-foreground">{xs}</span>}
                        </li>
                      );
                    })}
                  </ul>
                </dd>
              </>
            )}
          </dl>
        </div>
      )}
    </li>
  );
}
