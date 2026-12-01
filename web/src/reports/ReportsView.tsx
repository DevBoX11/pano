/*
 * Raporlar: rapor aracının gönderdiği günlük PDF raporlar ve onaylı değişiklikler.
 * Giriş yapan herkes görür; silmek yalnızca yöneticinin. PDF'ler yetki denetimli uçtan (report_file) açılır.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CaretDown, ClockCounterClockwise, Copy, DownloadSimple, FilePdf, GitCommit, Key, ListChecks, Trash, ArrowSquareOut } from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { useMotionPrefs } from '@/lib/motion';
import { fmtSize } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { Page, PageHeader } from '@/components/layout';
import { HelpLink } from '@/components/HelpDialog';
import { useMedia } from '@/components/shell';
import { useConfirm } from '@/components/confirm';
import { Button, buttonVariants } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { NativeSelect } from '@/components/ui/input';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from '@/components/ui/menu';
import { Badge, Card, Empty, Segmented, Skeleton } from '@/components/ui/misc';

type Topic = { name: string; items: string[] };
type Version = { id: number; version: number; title: string; size: number; created_at: string };
type Report = { id: number; date: string; title: string; topics: Topic[]; size: number; version: number; updated_at: string; versions: Version[] };
type Approval = { id: number; date: string; topic: string; summary: string; commit: string | null; created_at: string };
type Approvals = { items: Approval[]; topics: string[]; total: number; limited: boolean };
type Tab = 'reports' | 'approvals';

const LS_TAB = 'moganbox-reports-tab';
const errText = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));
const dayFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' });
const shortFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const day = (iso: string) => new Date(iso + 'T12:00:00');
const fileUrl = (id: number, v?: number, download?: boolean) =>
  'api.php?' + new URLSearchParams({ action: 'report_file', id: String(id), ...(v ? { v: String(v) } : {}), ...(download ? { download: '1' } : {}) });

export function ReportsView() {
  const [tab, setTab] = useState<Tab>(() => {
    try {
      return localStorage.getItem(LS_TAB) === 'approvals' ? 'approvals' : 'reports';
    } catch {
      return 'reports';
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(LS_TAB, tab);
    } catch {
      /* yok */
    }
  }, [tab]);
  const barTabs = useMedia('(min-width: 1280px)');
  const tabs: [Tab, string][] = [
    ['reports', 'Günlük raporlar'],
    ['approvals', 'Onaylı değişiklikler'],
  ];

  return (
    <Page>
      <PageHeader title="Raporlar" desc="Rapor aracının gönderdiği günlük raporlar ve onaylı değişiklikler.">
        {barTabs && <Segmented value={tab} onChange={setTab} className="mr-auto w-fit" options={tabs} />}
      </PageHeader>
      {!barTabs && <Segmented value={tab} onChange={setTab} className="w-fit" options={tabs} />}
      {tab === 'reports' ? <ReportsTab /> : <ApprovalsTab />}
    </Page>
  );
}

/* ---------------- Günlük raporlar ---------------- */

function NoKeyHint() {
  const { isAdmin, go } = useApp();
  return isAdmin ? (
    <div className="mt-3">
      <Button variant="outline" size="sm" onClick={() => go('proje')}>
        <Key />
        Rapor anahtarı oluştur
      </Button>
    </div>
  ) : null;
}

/** Yeni tasarım: rapor aracını bağlama adımları (impeccable eleştirisi #10). */
const KEY_STEPS = [
  "Proje ayarları → Program erişimi'nde rapor anahtarı oluştur",
  'Anahtarı rapor aracının ayarına yapıştır',
  'Araç günlük raporu ve onaylı değişiklikleri gönderir; burada görünür',
];
function useKeyAction() {
  const { isAdmin, go } = useApp();
  // Yalnız yeni tasarımın boş durumunda kullanılır; yanında yardım penceresini açan "Nasıl?" düğmesi
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
      {isAdmin && (
        <Button onClick={() => go('proje')}>
          <Key />
          Rapor anahtarı oluştur
        </Button>
      )}
      <HelpLink section="reports" />
    </div>
  );
}

function ReportsTab() {
  const { canDelete } = useApp();
  const { evo } = useMotionPrefs();
  const keyAction = useKeyAction();
  const [list, setList] = useState<Report[] | null>(null);
  const [err, setErr] = useState('');
  const [dlg, ask] = useConfirm();
  const load = useCallback(
    () =>
      api<{ reports: Report[] }>('reports')
        .then(r => {
          setList(r.reports);
          setErr('');
        })
        .catch(e => setErr(errText(e))),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  const remove = (r: Report) =>
    ask({
      title: `${shortFmt.format(day(r.date))} raporu silinsin mi?`,
      danger: true,
      confirm: 'Raporu sil',
      password: false,
      desc: `PDF ve ${r.versions.length ? `${r.versions.length} eski sürümü` : 'kayıt'} kalıcı olarak silinir. Veri yedeğin varsa oradan geri yüklenebilir.`,
      run: async () => {
        setList((await api<{ reports: Report[] }>('report_delete', { json: { id: r.id } })).reports);
        toast.success('Rapor silindi.');
      },
    });

  if (err)
    return (
      <Card className="p-6">
        <p className="text-[13px] text-destructive-fg">{err}</p>
      </Card>
    );
  if (!list)
    return (
      <div className="grid gap-2">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
    );
  if (!list.length)
    return evo ? (
      <Card>
        <Empty icon={FilePdf} title="Henüz rapor yok" steps={KEY_STEPS} action={keyAction}>
          Rapor aracı günlük PDF raporu gönderdiğinde burada tarih sırasıyla görünür.
        </Empty>
      </Card>
    ) : (
      <Card>
        <Empty icon={FilePdf} title="Henüz rapor yok">
          Rapor aracı günlük PDF raporu gönderdiğinde burada tarih sırasıyla görünür.
          <NoKeyHint />
        </Empty>
      </Card>
    );

  return (
    <div className="grid gap-2.5 lg:gap-2">
      {dlg}
      {list.map(r => (
        <ReportCard key={r.id} r={r} onDelete={canDelete ? () => remove(r) : undefined} />
      ))}
    </div>
  );
}

function ReportCard({ r, onDelete }: { r: Report; onDelete?: () => void }) {
  const [open, setOpen] = useState(false);
  const items = r.topics.reduce((n, t) => n + t.items.length, 0);
  return (
    <Card className="p-4 sm:p-5 lg:px-4 lg:py-3.5">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-[9px] bg-destructive/[.09] text-destructive-fg" aria-hidden>
          <FilePdf className="size-5" weight="duotone" />
        </span>
        <div className="min-w-0 flex-1 basis-[260px]">
          <div className="text-[12.5px] text-muted-foreground">
            <time dateTime={r.date}>{dayFmt.format(day(r.date))}</time>
            {r.version > 1 && <> · Sürüm {r.version}</>} · {fmtSize(r.size)}
          </div>
          <h2 className="mt-0.5 text-[15px] font-semibold leading-snug tracking-[-0.01em]">{r.title}</h2>
          {r.topics.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {r.topics.map(t => (
                <Badge key={t.name} tone="default">
                  {t.name}
                  {t.items.length > 0 && <span className="tabular-nums text-muted-foreground">{t.items.length}</span>}
                </Badge>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <a href={fileUrl(r.id)} target="_blank" rel="noopener" className={buttonVariants({ size: 'sm' })}>
            <ArrowSquareOut />
            Aç
          </a>
          <a href={fileUrl(r.id, 0, true)} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
            <DownloadSimple />
            İndir
          </a>
          {r.versions.length > 0 && (
            <Menu>
              <MenuTrigger asChild>
                <Button size="sm" variant="ghost" aria-label={`${r.versions.length} eski sürüm`}>
                  <ClockCounterClockwise />
                  {r.versions.length}
                </Button>
              </MenuTrigger>
              <MenuContent align="end">
                <MenuLabel>Eski sürümler</MenuLabel>
                {r.versions.map(v => (
                  <MenuItem key={v.id} onSelect={() => window.open(fileUrl(r.id, v.id), '_blank', 'noopener')}>
                    <FilePdf />
                    <span className="min-w-0 flex-1 truncate">
                      Sürüm {v.version} · {timeFmt.format(new Date(v.created_at))}
                    </span>
                  </MenuItem>
                ))}
              </MenuContent>
            </Menu>
          )}
          {onDelete && (
            <Button size="sm" variant="ghost" onClick={onDelete} aria-label="Raporu sil" title="Raporu sil">
              <Trash />
            </Button>
          )}
        </div>
      </div>
      {items > 0 && (
        <>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(o => !o)}
            className="mt-3 flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground hover:text-foreground"
          >
            <CaretDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} />
            {open ? 'Konuları gizle' : `Konuları göster (${items} madde)`}
          </button>
          {open && (
            <div className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {r.topics
                .filter(t => t.items.length)
                .map(t => (
                  <div key={t.name} className="min-w-0 rounded-[8px] bg-foreground/[.035] px-3 py-2.5">
                    <b className="text-[12.5px] font-semibold">{t.name}</b>
                    <ul className="mt-1 grid list-disc gap-0.5 pl-4 text-[13px]">
                      {t.items.map((it, i) => (
                        <li key={i} className="break-words">
                          {it}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
            </div>
          )}
        </>
      )}
    </Card>
  );
}

/* ---------------- Onaylı değişiklikler ---------------- */

function ApprovalsTab() {
  const { canDelete } = useApp();
  const { evo } = useMotionPrefs();
  const keyAction = useKeyAction();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [topic, setTopic] = useState('');
  const [data, setData] = useState<Approvals | null>(null);
  const [err, setErr] = useState('');
  const [dlg, ask] = useConfirm();
  const query = useMemo(() => ({ ...(from ? { from } : {}), ...(to ? { to } : {}), ...(topic ? { topic } : {}) }), [from, to, topic]);
  const load = useCallback(
    () =>
      api<Approvals>('approvals', { query })
        .then(r => {
          setData(r);
          setErr('');
        })
        .catch(e => setErr(errText(e))),
    [query],
  );
  useEffect(() => {
    load();
  }, [load]);
  const filtered = !!(from || to || topic);
  // Yeni tasarım: hiç kayıt yokken süzgeç çubuğu gizlenir (impeccable eleştirisi #10)
  const bare = evo && !filtered && !!data && data.total === 0;
  const copy = (c: string) =>
    navigator.clipboard?.writeText(c).then(
      () => toast.success('Commit kopyalandı.'),
      () => toast.error('Kopyalanamadı.'),
    );
  const remove = (a: Approval) =>
    ask({
      title: 'Bu kayıt silinsin mi?',
      danger: true,
      confirm: 'Sil',
      password: false,
      desc: `${shortFmt.format(day(a.date))} · ${a.topic}: ${a.summary}`,
      run: async () => {
        await api('approval_delete', { json: { id: a.id } });
        await load();
        toast.success('Kayıt silindi.');
      },
    });

  return (
    <Card className="overflow-hidden">
      {dlg}
      <div className={cn('flex flex-wrap items-end gap-2 border-b border-foreground/[.06] px-4 py-3', bare && 'hidden')}>
        <div className="grid gap-1 text-[12px] font-medium text-muted-foreground">
          <span aria-hidden>Tarih aralığı</span>
          <div className="flex items-center gap-1.5">
            <DatePicker compact value={from} onChange={setFrom} placeholder="Başlangıç" aria-label="Başlangıç tarihi" />
            <span aria-hidden>–</span>
            <DatePicker compact value={to} onChange={setTo} placeholder="Bitiş" aria-label="Bitiş tarihi" />
          </div>
        </div>
        <label className="grid gap-1 text-[12px] font-medium text-muted-foreground">
          Konu
          <NativeSelect id="approval-topic" value={topic} onChange={e => setTopic(e.target.value)} className="min-w-[160px] text-[13px] text-foreground">
            <option value="">Tüm konular</option>
            {(data?.topics || []).map(t => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </NativeSelect>
        </label>
        {filtered && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setFrom('');
              setTo('');
              setTopic('');
            }}
          >
            Süzgeci temizle
          </Button>
        )}
        <span className="ml-auto self-center text-[12.5px] tabular-nums text-muted-foreground">{data ? `${data.total} kayıt` : ''}</span>
      </div>

      {err ? (
        <p className="p-6 text-[13px] text-destructive-fg">{err}</p>
      ) : !data ? (
        <div className="grid gap-2 p-4">
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
        </div>
      ) : bare ? (
        <Empty icon={ListChecks} title="Henüz onaylı değişiklik yok" steps={KEY_STEPS} action={keyAction}>
          Rapor aracı onaylanan değişiklikleri gönderdiğinde burada listelenir.
        </Empty>
      ) : !data.items.length ? (
        <Empty icon={ListChecks} title={filtered ? 'Bu süzgece uyan kayıt yok' : 'Henüz onaylı değişiklik yok'}>
          {filtered ? 'Tarih aralığını genişlet ya da konuyu değiştir.' : 'Rapor aracı onaylanan değişiklikleri gönderdiğinde burada listelenir.'}
          {!filtered && <NoKeyHint />}
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="ui-table w-full min-w-[640px] text-[13px]">
            <thead>
              <tr>
                <th className="w-[120px]">Tarih</th>
                <th className="w-[140px]">Konu</th>
                <th>Açıklama</th>
                <th className="w-[120px]">Commit</th>
                {canDelete && <th className="w-[44px]" aria-label="Sil" />}
              </tr>
            </thead>
            <tbody>
              {data.items.map(a => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap tabular-nums">
                    <time dateTime={a.date}>{shortFmt.format(day(a.date))}</time>
                  </td>
                  <td>
                    <button type="button" className="text-left" onClick={() => setTopic(a.topic)} title="Bu konuya göre süz">
                      <Badge tone="info">{a.topic}</Badge>
                    </button>
                  </td>
                  <td className="break-words">{a.summary}</td>
                  <td>
                    {a.commit ? (
                      <button
                        type="button"
                        onClick={() => copy(a.commit!)}
                        title={`${a.commit} · kopyala`}
                        className="inline-flex items-center gap-1 rounded-[6px] px-1 py-0.5 font-mono text-[12.5px] hover:bg-foreground/[.06]"
                      >
                        <GitCommit className="size-3.5 text-muted-foreground" />
                        {a.commit.slice(0, 7)}
                        <Copy className="size-3 text-muted-foreground" />
                      </button>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  {canDelete && (
                    <td>
                      <Button size="sm" variant="ghost" onClick={() => remove(a)} aria-label="Kaydı sil" title="Kaydı sil">
                        <Trash />
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {data.limited && (
            <p className="px-4 py-3 text-[12.5px] text-muted-foreground">İlk 500 kayıt gösteriliyor. Daha eskileri için tarih aralığını daralt.</p>
          )}
        </div>
      )}
    </Card>
  );
}
