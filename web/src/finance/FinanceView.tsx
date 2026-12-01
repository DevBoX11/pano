import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  ArrowDownLeft,
  ArrowsLeftRight,
  CheckCircle,
  DotsThree,
  DownloadSimple,
  FunnelSimple,
  Hourglass,
  LockSimpleOpen,
  MagnifyingGlass,
  MicrosoftExcelLogo,
  FilePdf,
  PencilSimple,
  Plus,
  Receipt,
  SealCheck,
  Trash,
  XCircle,
} from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { cn, download, todayIso } from '@/lib/utils';
import { DatePicker } from '@/components/ui/date-picker';
import { Page, PageHeader } from '@/components/layout';
import { useConfirm } from '@/components/confirm';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { Empty, Note, Segmented, Skeleton } from '@/components/ui/misc';
import { Status as StatusSlot, StatusItem, useDesktop, useMedia } from '@/components/shell';
import { RailGroup, RailItem } from '@/components/workspace';
import { EntryInspector } from './EntryInspector';
import { AccountsPanel } from './AccountsPanel';
import { EntriesTable } from './EntriesTable';
import { downloadXlsx } from '@/lib/excel';
import { EntryDialog } from './EntryDialog';
import { RateStrip } from './RateStrip';
import { SummaryPanel } from './SummaryPanel';
import { entriesPdf, journalPdf, mizanPdf, voucherPdf } from './pdf';
import { AccountCards, CashHero, FilterBar, InstructionsPanel, InstructionsRail, Statement, SummaryStrip, wallets } from './bank';
import { useMotionPrefs } from '@/lib/motion';
import { pdfToast } from '@/lib/pdf';
import {
  activeFilters,
  balance,
  cashTrend,
  CASH_PREFIXES,
  groupByDay,
  instructionGroups,
  runningBalances,
  EMPTY_FILTER,
  entriesCsv,
  filterEntries,
  financeWorkbook,
  journalCsv,
  KIND_NAMES,
  money,
  periodRange,
  statusName,
  totals,
  TYPE_NAMES,
  TYPE_ORDER,
  type Entry,
  type FinData,
  type Filter,
  type Kind,
  type Status,
} from './model';

type Tab = 'overview' | 'entries' | 'instructions' | 'accounts' | 'summary';
const errText = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));
const LS_TAB = 'moganbox-fin-tab';

export function FinanceView() {
  const { isAdmin, canDelete, me } = useApp();
  const [data, setData] = useState<FinData | null>(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<Tab>(() => {
    try {
      // Yeni tasarımda açılış sekmesi Genel (spec: Finans banka tarzı)
      return (localStorage.getItem(LS_TAB) as Tab) || (document.documentElement.hasAttribute('data-evo') ? 'overview' : 'entries');
    } catch {
      return 'entries';
    }
  });
  const { evo } = useMotionPrefs();
  // Eski görünümde yalnız üç sekme var
  const tabNow: Tab = !evo && (tab === 'overview' || tab === 'instructions') ? 'entries' : tab;
  const [f, setF] = useState<Filter>(EMPTY_FILTER);
  const [showFilters, setShowFilters] = useState(false);
  const [dialog, setDialog] = useState<{ entry: Entry | null; kind: Kind } | null>(null);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [selId, setSelId] = useState<number | null>(null);
  const [dlg, ask] = useConfirm();

  const load = useCallback(
    () =>
      api<FinData>('fin_load')
        .then(r => {
          setData(r);
          setErr('');
        })
        .catch(e => setErr(errText(e) || 'Finans verisi yüklenemedi.')),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    try {
      localStorage.setItem(LS_TAB, tab);
    } catch {
      /* yok */
    }
  }, [tab]);

  const shown = useMemo(() => (data ? filterEntries(data.entries, f, data.accounts) : []), [data, f]);
  const sum = useMemo(() => totals(shown), [shown]);
  const byCode = useMemo(() => new Map((data?.accounts || []).map(a => [a.code, a])), [data]);
  const kpi = useMemo(() => {
    if (!data) return null;
    const [from, to] = periodRange('month');
    const month = totals(data.entries.filter(e => e.date >= from && e.date <= to));
    const cash = data.accounts.filter(a => CASH_PREFIXES.includes(a.code)).reduce((s, a) => s + balance(data.accounts, a.code), 0);
    return {
      month,
      cash,
      pending: data.entries.filter(e => e.status === 'pending').length,
      unstamped: data.entries.filter(e => !e.stamped_at && e.status !== 'cancelled').length,
    };
  }, [data]);
  const setFilter = (p: Partial<Filter>) => setF(o => ({ ...o, ...p }));
  const nFilters = activeFilters(f);

  const mutate = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      await load();
    } catch (e) {
      toast.error(errText(e));
    }
  };
  const setStatus = (e: Entry, s: Status) => mutate(() => api('fin_entry_status', { json: { id: e.id, status: s } }), `Durum: ${statusName(s, e.kind)}`);
  const stamp = (e: Entry, on: boolean) =>
    mutate(
      async () => {
        await api('fin_stamp', { json: { id: e.id, on } });
        if (on) {
          setFresh(s => new Set(s).add(e.id));
          setTimeout(
            () =>
              setFresh(s => {
                const n = new Set(s);
                n.delete(e.id);
                return n;
              }),
            1200,
          );
        }
      },
      on ? `#${e.id} onaylandı ve kilitlendi.` : `#${e.id} onay damgası kaldırıldı, kayıt düzenlenebilir.`,
    );
  const remove = (e: Entry) =>
    ask({
      title: `#${e.id} silinsin mi?`,
      danger: true,
      confirm: 'Kaydı sil',
      password: false,
      desc: (
        <>
          “{e.description}” · {money(e.amount, e.currency)}. Yevmiye satırları ve ekli {e.files.length ? `${e.files.length} belge` : 'belgeler'} de silinir. Bu
          geri alınamaz.
        </>
      ),
      run: async () => {
        await api('fin_entry_delete', { json: { id: e.id } });
        toast.success('Kayıt silindi.');
        await load();
      },
    });
  const exportXlsx = (rows: Entry[], label: string) => {
    if (!data) return;
    const period = filterText(f, data) || 'Tüm kayıtlar';
    toast.promise(downloadXlsx(`panel-muhasebe-${todayIso()}`, financeWorkbook(rows, data.accounts, data.users, period)), {
      loading: 'Excel dosyası hazırlanıyor…',
      success: `${label} Excel'e aktarıldı (Kayıtlar, Yevmiye ve Hesap toplamları sayfaları).`,
      error: (e: Error) => e.message || 'Excel dosyası oluşturulamadı.',
    });
  };
  const exportCsv = (kind: 'entries' | 'journal') => {
    if (!data) return;
    const name = `panel-${kind === 'entries' ? 'kayitlar' : 'yevmiye'}-${todayIso()}.csv`;
    download(name, kind === 'entries' ? entriesCsv(shown, data.accounts, data.users) : journalCsv(shown, data.accounts), 'text/csv');
    toast.success(`${shown.length} kayıt dışa aktarıldı.`);
  };

  const openEntry = useCallback((e: Entry) => setSelId(id => (id === e.id ? null : e.id)), []);
  const tagFilter = useCallback((t: string) => setFilter({ q: t }), []);
  const entryActionsNow = (e: Entry) => (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`#${e.id} işlemleri`}>
          <DotsThree weight="bold" />
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuItem onSelect={() => setDialog({ entry: e, kind: e.kind })}>
          <PencilSimple />
          {e.stamped_at ? 'Görüntüle' : 'Düzenle'}
        </MenuItem>
        <MenuItem onSelect={() => pdfToast(() => voucherPdf(e, data!, me.user))}>
          <FilePdf />
          Fişi PDF indir
        </MenuItem>
        {!e.stamped_at && (
          <>
            <MenuSeparator />
            <MenuLabel>Durum damgası</MenuLabel>
            {(['paid', 'pending', 'cancelled'] as Status[]).map(s => {
              const I = s === 'paid' ? CheckCircle : s === 'pending' ? Hourglass : XCircle;
              return (
                <MenuItem key={s} disabled={e.status === s} onSelect={() => setStatus(e, s)}>
                  <I />
                  {statusName(s, e.kind)}
                </MenuItem>
              );
            })}
          </>
        )}
        {data?.can_stamp && (
          <>
            <MenuSeparator />
            {e.stamped_at ? (
              <MenuItem onSelect={() => stamp(e, false)}>
                <LockSimpleOpen />
                Onay damgasını kaldır
              </MenuItem>
            ) : (
              <MenuItem onSelect={() => stamp(e, true)}>
                <SealCheck />
                Onayla ve kilitle
              </MenuItem>
            )}
          </>
        )}
        {!e.stamped_at && canDelete && (
          <>
            <MenuSeparator />
            <MenuItem danger onSelect={() => remove(e)}>
              <Trash />
              Sil
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );

  // Satır menüsü her çizimde yeniden kurulur; tabloya sabit bir işlev verilir ki sütunlar her tuş vuruşunda baştan hesaplanmasın
  const actionsRef = useRef(entryActionsNow);
  actionsRef.current = entryActionsNow;
  const entryActions = useCallback((e: Entry) => actionsRef.current(e), []);
  const activate = useCallback((e: Entry | null) => setSelId(e ? e.id : null), []);

  /* ---------- yeni tasarım (banka görünümü) ---------- */
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const bank = useMemo(() => {
    if (!data || !evo) return null;
    const today = new Date();
    const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 30);
    const fromIso = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
    const groups = instructionGroups(data.entries);
    const attention = [...new Map([...groups.pay, ...groups.approve, ...groups.docs].map(e => [e.id, e])).values()].sort((a, b) =>
      a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1,
    );
    return {
      wallets: wallets(data),
      trend: cashTrend(data.entries, 30, today),
      recent: groupByDay(data.entries.filter(e => e.date >= fromIso)),
      groups,
      attention,
    };
  }, [data, evo]);
  const kindCounts = useMemo(() => {
    const c: Record<string, number> = { all: 0, expense: 0, income: 0, transfer: 0 };
    if (!data || !evo) return c;
    for (const e of filterEntries(data.entries, { ...f, kind: 'all' }, data.accounts)) {
      c.all++;
      c[e.kind]++;
    }
    return c;
  }, [data, evo, f]);
  const shownDays = useMemo(() => (evo ? groupByDay(shown) : []), [evo, shown]);
  const balances = useMemo(() => {
    const a = f.account && data ? data.accounts.find(x => x.code === f.account) : null;
    return a && (a.type === 'asset' || a.type === 'liability') ? runningBalances(data!.entries, a.code, a.type) : null;
  }, [data, f.account]);
  // Talimat düğmeleri: başarıda düğme onay animasyonunu gösterir, liste kısa bir süre sonra yenilenir (satır o zaman çıkar)
  const act = (fn: () => Promise<unknown>) => async () => {
    try {
      await fn();
      setTimeout(load, 1100);
    } catch (e) {
      toast.error(errText(e));
      throw e;
    }
  };

  const desk = useDesktop();
  const rail = useMedia('(min-width: 1400px)');
  // Sekmeler geniş pencerede araç çubuğunda, daha darda sayfanın içinde
  const barTabs = useMedia('(min-width: 1280px)');
  const workspace = desk && tabNow === 'entries';
  const selected = useMemo(() => (data && selId != null ? data.entries.find(e => e.id === selId) || null : null), [data, selId]);
  const edit = useCallback((e: Entry) => setDialog({ entry: e, kind: e.kind }), []);

  const tabs = (
    <Segmented
      value={tabNow}
      onChange={setTab}
      className={cn('w-fit', barTabs && 'mr-auto')}
      options={[
        ['entries', 'Kayıtlar'],
        ['accounts', 'Hesap planı'],
        ['summary', 'Özet ve mizan'],
      ]}
    />
  );

  const exportMenu = (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size="sm">
          <DownloadSimple />
          Dışa aktar
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuLabel>Görünen {shown.length} kayıt</MenuLabel>
        <MenuItem onSelect={() => exportXlsx(shown, `${shown.length} kayıt`)}>
          <MicrosoftExcelLogo />
          Muhasebe dosyası (Excel)
        </MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => exportCsv('entries')}>Kayıt listesi (CSV)</MenuItem>
        <MenuItem onSelect={() => exportCsv('journal')}>Yevmiye defteri (CSV)</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => data && pdfToast(() => entriesPdf(shown, data, filterText(f, data), me.user))}>
          <FilePdf />
          Kayıt listesi (PDF)
        </MenuItem>
        <MenuItem onSelect={() => data && pdfToast(() => journalPdf(shown, data, me.user))}>
          <FilePdf />
          Yevmiye defteri (PDF)
        </MenuItem>
      </MenuContent>
    </Menu>
  );

  const tableBar = (
    <>
      <div className="relative min-w-0 flex-1 sm:flex-none">
        <MagnifyingGlass className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground coarse:left-3.5 coarse:size-4" />
        <Input
          value={f.q}
          onChange={e => setFilter({ q: e.target.value })}
          placeholder="Açıklama, kişi, etiket, tutar"
          aria-label="Kayıtlarda ara"
          className="w-full pl-7 coarse:pl-10 sm:w-56 lg:w-60"
        />
      </div>
      {!(workspace && rail) && (
        <Button variant={showFilters || nFilters ? 'soft' : 'ghost'} size="sm" onClick={() => setShowFilters(v => !v)} aria-expanded={showFilters}>
          <FunnelSimple />
          Süz
          {nFilters > 0 && <span className="grid size-4 place-items-center rounded-full bg-primary text-[10px] text-primary-foreground">{nFilters}</span>}
        </Button>
      )}
      <span className="hidden whitespace-nowrap text-[12.5px] text-muted-foreground md:inline">
        {data ? (shown.length === data.entries.length ? `${data.entries.length} kayıt` : `${data.entries.length} kayıttan ${shown.length}`) : ''}
      </span>
      {exportMenu}
    </>
  );

  const filtersPanel = showFilters && data && !(workspace && rail) && (
    <Filters f={f} set={setFilter} data={data} onClear={() => setF({ ...EMPTY_FILTER, q: f.q })} />
  );
  const body =
    !data && !err ? (
      <div className="grid gap-2 p-3">
        {[0, 1, 2, 3, 4, 5].map(i => (
          <Skeleton key={i} className="h-7" />
        ))}
      </div>
    ) : data && !data.entries.length ? (
      <Empty icon={Receipt} title="Henüz kayıt yok" className="py-14">
        İlk harcamanı ekle; örneğin yapay zekâ aboneliği. Hesap kodu, TL karşılığı ve yevmiye satırları kendiliğinden oluşur.
        <div className="mt-4 flex justify-center gap-2">
          <Button onClick={() => setDialog({ entry: null, kind: 'expense' })}>
            <Plus weight="bold" />
            Gider ekle
          </Button>
        </div>
      </Empty>
    ) : data && !shown.length ? (
      <Empty icon={MagnifyingGlass} title="Bu süzgece uyan kayıt yok" className="py-12">
        <Button variant="secondary" className="mt-3" onClick={() => setF(EMPTY_FILTER)}>
          Süzgeci temizle
        </Button>
      </Empty>
    ) : (
      data && (
        <EntriesTable
          rows={shown}
          data={data}
          byCode={byCode}
          fresh={fresh}
          onOpen={openEntry}
          onEdit={edit}
          onTag={tagFilter}
          actions={entryActions}
          onExport={exportXlsx}
          active={selId}
          onActivate={workspace ? activate : undefined}
          fill={workspace}
          bar={tableBar}
          under={filtersPanel || null}
        />
      )
    );

  const entriesPane = (
    <section aria-label="Kayıtlar" className={cn('surface flex min-w-0 flex-col overflow-hidden', workspace && 'flex-1')}>
      {!(data && shown.length) && (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-foreground/[.06] px-3 py-2 sm:min-h-10 sm:py-1.5 lg:px-2.5">
          {tableBar}
        </div>
      )}
      {!(data && shown.length) && filtersPanel}
      {body}
      {data && shown.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-5 gap-y-1 border-t border-foreground/[.06] px-3 py-1.5 text-[12.5px] tabular-nums">
          <span className="mr-auto text-[11.5px] text-muted-foreground">Görünen kayıtlar, TL, iptaller hariç</span>
          <span>
            Gelir <b className="font-semibold text-success-fg">{money(sum.income)}</b>
          </span>
          <span>
            Gider <b className="font-semibold text-foreground">{money(sum.expense)}</b>
          </span>
          <span>
            Net <b className={cn('font-semibold', sum.net < 0 ? 'text-destructive-fg' : 'text-success-fg')}>{money(sum.net)}</b>
          </span>
        </div>
      )}
    </section>
  );

  const content = (
    <>
      <PageHeader title="Finans" desc="Gelir, gider ve hesaplar. Her kayıt arkada çift taraflı yevmiye olarak tutulur.">
        {barTabs && tabs}
        <Button variant="secondary" onClick={() => setDialog({ entry: null, kind: 'income' })}>
          <ArrowDownLeft />
          Gelir
        </Button>
        <Button variant="secondary" onClick={() => setDialog({ entry: null, kind: 'transfer' })} className="hidden sm:inline-flex">
          <ArrowsLeftRight />
          Aktarım
        </Button>
        <Button onClick={() => setDialog({ entry: null, kind: 'expense' })}>
          <Plus weight="bold" />
          Gider ekle
        </Button>
      </PageHeader>

      {data && (
        <StatusSlot>
          <StatusItem tone="ok">{data.entries.length} kayıt</StatusItem>
          {nFilters > 0 && (
            <StatusItem>
              {nFilters} süzgeç · {shown.length} görünüyor
            </StatusItem>
          )}
          {kpi && kpi.unstamped > 0 && <StatusItem tone="warn">{kpi.unstamped} kayıt onay bekliyor</StatusItem>}
        </StatusSlot>
      )}

      {err && (
        <Note tone="danger" title="Finans açılamadı">
          {err}{' '}
          <button className="underline" onClick={load}>
            Tekrar dene
          </button>
        </Note>
      )}

      {/* Özet şeridi: dört gösterge ve kur tek satırda */}
      <section aria-label="Özet" className="surface grid shrink-0 grid-cols-2 divide-foreground/[.07] sm:grid-cols-4 lg:flex lg:divide-x">
        <Kpi label="Bu ay gider" value={kpi ? money(kpi.month.expense) : null} />
        <Kpi label="Bu ay gelir" value={kpi ? money(kpi.month.income) : null} tone="text-success-fg" />
        <Kpi
          label="Kasa ve bankalar"
          value={kpi ? money(kpi.cash) : null}
          tone={kpi && kpi.cash < 0 ? 'text-destructive-fg' : undefined}
          hint="100, 102 ve 108 hesaplarının bakiyesi"
        />
        <Kpi
          label="Onay bekleyen"
          value={kpi ? `${kpi.unstamped} kayıt` : null}
          hint={kpi && kpi.pending ? `${kpi.pending} kaydın ödemesi ya da tahsilatı bekliyor` : 'Ödeme bekleyen kayıt yok'}
        />
        {data && (
          <div className="col-span-2 border-t border-foreground/[.07] sm:col-span-4 lg:flex lg:min-w-0 lg:flex-[1.6] lg:border-t-0">
            <RateStrip cell settings={data.rate_settings} canEdit={data.can_stamp} onSettings={s => setData(o => (o ? { ...o, rate_settings: s } : o))} />
          </div>
        )}
      </section>

      {kpi && kpi.cash < 0 && (
        <div
          role="note"
          className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-[8px] bg-info/[.09] py-1.5 pl-3 pr-1.5 text-[12.5px] text-foreground"
        >
          <b className="font-semibold">Kasa ve bankalar eksiye düştü.</b>
          <span className="text-muted-foreground">
            Açılış bakiyesini henüz girmediysen <b className="font-medium text-foreground">500 Sermaye</b> → bankan şeklinde bir aktarım ekle.
          </span>
          <Button variant="secondary" size="sm" className="ml-auto" onClick={() => setDialog({ entry: null, kind: 'transfer' })}>
            <ArrowsLeftRight />
            Açılış bakiyesi gir
          </Button>
        </div>
      )}

      {!barTabs && tabs}

      {tabNow === 'entries' &&
        (workspace ? (
          <div className="flex min-h-0 flex-1 gap-2">
            {rail && data && <FilterRail f={f} set={setFilter} data={data} onClear={() => setF({ ...EMPTY_FILTER, q: f.q })} />}
            {entriesPane}
            <EntryInspector
              entry={selected}
              data={data!}
              byCode={byCode}
              fresh={!!selected && fresh.has(selected.id)}
              onClose={() => setSelId(null)}
              onEdit={edit}
              onStatus={setStatus}
              onStamp={stamp}
              onPdf={e => pdfToast(() => voucherPdf(e, data!, me.user))}
              more={entryActions}
            />
          </div>
        ) : (
          <>
            {entriesPane}
            {data && (
              <EntryInspector
                entry={selected}
                data={data}
                byCode={byCode}
                fresh={!!selected && fresh.has(selected.id)}
                onClose={() => setSelId(null)}
                onEdit={e => {
                  setSelId(null);
                  edit(e);
                }}
                onStatus={setStatus}
                onStamp={stamp}
                onPdf={e => pdfToast(() => voucherPdf(e, data, me.user))}
                more={entryActions}
              />
            )}
          </>
        ))}

      {tabNow === 'accounts' && data && (
        <AccountsPanel
          data={data}
          isAdmin={isAdmin}
          onChanged={load}
          onFilter={code => {
            setF({ ...EMPTY_FILTER, account: code });
            setShowFilters(true);
            setTab('entries');
          }}
        />
      )}
      {tabNow === 'summary' && data && <SummaryPanel data={data} by={me.user} />}
      {tabNow !== 'entries' && !data && !err && <Skeleton className="h-64" />}

      {data && dialog && (
        <EntryDialog
          open
          entry={dialog.entry}
          kind={dialog.kind}
          data={data}
          onClose={() => setDialog(null)}
          onSaved={() => load()}
          onStamped={id => {
            setFresh(s => new Set(s).add(id));
            setTimeout(
              () =>
                setFresh(s => {
                  const n = new Set(s);
                  n.delete(id);
                  return n;
                }),
              1500,
            );
          }}
        />
      )}
      {dlg}
    </>
  );

  if (evo) {
    const toEntries = (p: Partial<Filter>) => {
      setF({ ...EMPTY_FILTER, ...p });
      setTab('entries');
    };
    const evoTabs = (
      <Segmented
        value={tabNow}
        onChange={setTab}
        className={cn('w-fit', barTabs && 'mr-auto')}
        options={[
          ['overview', 'Genel'],
          ['entries', 'Hareketler'],
          ['instructions', bank && bank.attention.length ? `Talimatlar · ${bank.attention.length}` : 'Talimatlar'],
          ['accounts', 'Hesap planı'],
          ['summary', 'Raporlar'],
        ]}
      />
    );
    const inspector = data && (
      <EntryInspector
        entry={selected}
        data={data}
        byCode={byCode}
        fresh={!!selected && fresh.has(selected.id)}
        onClose={() => setSelId(null)}
        onEdit={e => {
          if (!workspace) setSelId(null);
          edit(e);
        }}
        onStatus={setStatus}
        onStamp={stamp}
        onPdf={e => pdfToast(() => voucherPdf(e, data, me.user))}
        more={entryActions}
      />
    );
    const periodLabel =
      filterText({ ...EMPTY_FILTER, period: f.period, from: f.from, to: f.to }, data || ({ accounts: [] } as unknown as FinData)) || 'Tüm zamanlar';
    const pick = {
      has: (id: number) => picked.has(id),
      toggle: (id: number) =>
        setPicked(o => {
          const n = new Set(o);
          if (n.has(id)) n.delete(id);
          else n.add(id);
          return n;
        }),
    };
    const pickedRows = shown.filter(e => picked.has(e.id));
    const evoContent = (
      <>
        <PageHeader title="Finans" desc="Hesaplar, hareketler ve talimatlar. Her kayıt arkada çift taraflı yevmiye olarak tutulur.">
          {barTabs && evoTabs}
          <Button variant="secondary" onClick={() => setDialog({ entry: null, kind: 'income' })}>
            <ArrowDownLeft />
            Tahsilat
          </Button>
          <Button variant="secondary" onClick={() => setDialog({ entry: null, kind: 'transfer' })} className="hidden sm:inline-flex">
            <ArrowsLeftRight />
            Aktarım
          </Button>
          <Button onClick={() => setDialog({ entry: null, kind: 'expense' })}>
            <Plus weight="bold" />
            Ödeme talimatı
          </Button>
        </PageHeader>
        {data && (
          <StatusSlot>
            <StatusItem tone="ok">{data.entries.length} kayıt</StatusItem>
            {bank && bank.attention.length > 0 && <StatusItem tone="warn">{bank.attention.length} talimat işlem bekliyor</StatusItem>}
          </StatusSlot>
        )}
        {err && (
          <Note tone="danger" title="Finans açılamadı">
            {err}{' '}
            <button className="underline" onClick={load}>
              Tekrar dene
            </button>
          </Note>
        )}
        {!barTabs && <div className="-mx-4 overflow-x-auto px-4 scrollbar-thin sm:mx-0 sm:px-0">{evoTabs}</div>}

        {tabNow === 'overview' &&
          (data && bank ? (
            <div className="grid gap-2.5">
              <div className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 scrollbar-thin sm:mx-0 sm:px-0 [&>*]:min-w-[190px] [&>*]:flex-1">
                <CashHero data={data} trend={bank.trend} />
                <AccountCards list={bank.wallets} onOpen={code => toEntries({ account: code })} />
              </div>
              {kpi && kpi.cash < 0 && (
                <div role="note" className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[10px] bg-info/[.09] py-1.5 pl-3 pr-1.5 text-[12.5px]">
                  <b className="font-semibold">Kasa ve bankalar eksiye düştü.</b>
                  <span className="text-muted-foreground">
                    Açılış bakiyesini henüz girmediysen <b className="font-medium text-foreground">500 Sermaye</b> → bankan şeklinde bir aktarım ekle.
                  </span>
                  <Button variant="secondary" size="sm" className="ml-auto" onClick={() => setDialog({ entry: null, kind: 'transfer' })}>
                    <ArrowsLeftRight />
                    Açılış bakiyesi gir
                  </Button>
                </div>
              )}
              <div className="grid gap-2.5 lg:grid-cols-[minmax(0,1fr)_340px]">
                <section aria-labelledby="fin-moves" className="surface min-w-0 overflow-hidden rounded-[12px]">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                    <h2 id="fin-moves" className="text-[15px] font-semibold">
                      Hesap hareketleri
                    </h2>
                    <span className="text-[11.5px] text-muted-foreground">Son 30 gün · tüm hesaplar</span>
                    <span className="ml-auto hidden text-[12.5px] text-muted-foreground sm:inline">
                      Bu ay gelir <b className="font-semibold tabular-nums text-success-fg">+{money(kpi?.month.income || 0)}</b> · gider{' '}
                      <b className="font-semibold tabular-nums text-foreground">−{money(kpi?.month.expense || 0)}</b>
                    </span>
                    <Button size="sm" variant="ghost" className="ml-auto sm:ml-0" onClick={() => setTab('entries')}>
                      Tümü
                    </Button>
                  </div>
                  {bank.recent.length ? (
                    <div className="max-h-[560px] overflow-y-auto scrollbar-thin">
                      <Statement days={bank.recent} byCode={byCode} onOpen={e => setSelId(e.id)} active={selId} caption="Son 30 günün hesap hareketleri" />
                    </div>
                  ) : (
                    <Empty icon={Receipt} title="Son 30 günde hareket yok" className="py-12">
                      İlk ödeme talimatını ya da tahsilatı ekle.
                    </Empty>
                  )}
                </section>
                <InstructionsRail list={bank.attention} onOpen={e => setSelId(e.id)} onAll={() => setTab('instructions')} onPack={() => setTab('summary')} />
              </div>
              <div className="surface overflow-hidden rounded-[12px]">
                <RateStrip cell settings={data.rate_settings} canEdit={data.can_stamp} onSettings={st => setData(o => (o ? { ...o, rate_settings: st } : o))} />
              </div>
              {inspector}
            </div>
          ) : (
            !err && <Skeleton className="h-64" />
          ))}

        {tabNow === 'entries' && data && (
          <div className="flex min-h-0 flex-1 gap-2.5">
            <section aria-label="Hareketler" className="surface flex min-w-0 flex-1 flex-col overflow-hidden rounded-[12px]">
              <FilterBar f={f} set={setFilter} data={data} counts={kindCounts} onClear={() => setF({ ...EMPTY_FILTER, q: f.q })} trailing={exportMenu} />
              <SummaryStrip
                count={shown.length}
                sum={sum}
                label={periodLabel}
                attention={{
                  approve: shown.filter(e => !e.stamped_at && e.status !== 'cancelled' && e.kind !== 'transfer').length,
                  docs: shown.filter(e => !e.files.length && e.status !== 'cancelled' && e.kind !== 'transfer').length,
                }}
                onAttention={w => setFilter(w === 'approve' ? { stamp: 'off' } : { files: 'without' })}
              />
              {pickedRows.length > 0 && (
                <div className="flex items-center gap-2 border-b border-foreground/[.06] bg-primary/[.06] px-4 py-1.5 text-[12.5px]">
                  <b className="font-semibold">{pickedRows.length} kayıt seçili</b>
                  <Button size="sm" variant="ghost" onClick={() => exportXlsx(pickedRows, `${pickedRows.length} seçili kayıt`)}>
                    <MicrosoftExcelLogo />
                    Excel'e aktar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>
                    Seçimi kaldır
                  </Button>
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
                {!data.entries.length ? (
                  <Empty icon={Receipt} title="Henüz kayıt yok" className="py-14">
                    İlk ödeme talimatını ekle; örneğin yapay zekâ aboneliği. Hesap kodu, TL karşılığı ve yevmiye satırları kendiliğinden oluşur.
                  </Empty>
                ) : !shown.length ? (
                  <Empty icon={MagnifyingGlass} title="Bu süzgece uyan hareket yok" className="py-12">
                    <Button variant="secondary" className="mt-3" onClick={() => setF(EMPTY_FILTER)}>
                      Süzgeci temizle
                    </Button>
                  </Empty>
                ) : (
                  <Statement
                    days={shownDays}
                    byCode={byCode}
                    balances={balances}
                    active={selId}
                    onOpen={openEntry}
                    selection={pick}
                    caption={`Hareketler: ${shown.length} kayıt`}
                  />
                )}
              </div>
            </section>
            {workspace && !selected ? (
              <aside
                aria-label="Hareket ayrıntısı"
                className="surface hidden w-[340px] shrink-0 place-items-center rounded-[12px] px-6 text-center min-[1600px]:grid"
              >
                <span className="grid gap-1 text-[12.5px] text-muted-foreground">
                  <Receipt className="mx-auto size-6 opacity-60" />
                  Ayrıntısını, belgelerini ve yevmiye satırlarını görmek için bir hareket seç.
                </span>
              </aside>
            ) : (
              inspector
            )}
          </div>
        )}

        {tabNow === 'instructions' && data && bank && (
          <>
            <InstructionsPanel
              groups={bank.groups}
              canStamp={data.can_stamp}
              byCode={byCode}
              onOpen={e => setSelId(e.id)}
              onPaid={e => act(() => api('fin_entry_status', { json: { id: e.id, status: 'paid' } }))()}
              onStamp={e => act(() => api('fin_stamp', { json: { id: e.id, on: true } }))()}
              onEdit={edit}
            />
            {inspector}
          </>
        )}

        {tabNow === 'accounts' && data && <AccountsPanel data={data} isAdmin={isAdmin} onChanged={load} onFilter={code => toEntries({ account: code })} />}
        {tabNow === 'summary' && data && (
          <>
            <section aria-labelledby="fin-pack" className="surface flex flex-wrap items-center gap-3 rounded-[12px] px-4 py-3">
              <div className="grid min-w-0 flex-1 gap-0.5">
                <h2 id="fin-pack" className="text-[15px] font-semibold">
                  Muhasebeci paketi
                </h2>
                <span className="text-[12.5px] text-muted-foreground">
                  Seçilen ayın Excel çalışma kitabı ve yevmiye defteri, yanında güncel mizan; tek tıkla üç dosya.
                </span>
              </div>
              <AccountantPack data={data} by={me.user} onXlsx={(rows, label) => exportXlsx(rows, label)} />
            </section>
            <SummaryPanel data={data} by={me.user} />
          </>
        )}
        {tabNow !== 'entries' && !data && !err && <Skeleton className="h-64" />}

        {data && dialog && (
          <EntryDialog
            open
            entry={dialog.entry}
            kind={dialog.kind}
            data={data}
            onClose={() => setDialog(null)}
            onSaved={() => load()}
            onStamped={id => {
              setFresh(st => new Set(st).add(id));
              setTimeout(
                () =>
                  setFresh(st => {
                    const n = new Set(st);
                    n.delete(id);
                    return n;
                  }),
                1500,
              );
            }}
          />
        )}
        {dlg}
      </>
    );
    return workspace ? <div className="flex h-full flex-col gap-2.5 p-3">{evoContent}</div> : <Page wide>{evoContent}</Page>;
  }

  return workspace ? <div className="flex h-full flex-col gap-2 p-3">{content}</div> : <Page wide>{content}</Page>;
}

/** Muhasebeci paketi: seçilen ay için Excel (kayıtlar, yevmiye, hesap toplamları), mizan PDF ve yevmiye PDF. */
function AccountantPack({ data, by, onXlsx }: { data: FinData; by?: string; onXlsx: (rows: Entry[], label: string) => void }) {
  const [which, setWhich] = useState<'month' | 'prev'>('prev');
  const fmt = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' });
  const [from, to] = periodRange(which);
  const label = fmt.format(new Date(from + 'T12:00:00'));
  const rows = data.entries.filter(e => e.date >= from && e.date <= to);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        value={which}
        onChange={setWhich}
        options={[
          ['prev', 'Geçen ay'],
          ['month', 'Bu ay'],
        ]}
      />
      <Button
        onAction={async () => {
          onXlsx(rows, `${label} (${rows.length} kayıt)`);
          await pdfToast(() => mizanPdf(data, by));
          await pdfToast(() => journalPdf(rows, data, by));
        }}
        done="Hazırlandı"
      >
        <DownloadSimple />
        {label} paketini indir
      </Button>
    </div>
  );
}

function Kpi({ label, value, hint, tone }: { label: string; value: string | null; hint?: string; tone?: string }) {
  return (
    <div className="grid min-w-0 content-center gap-0.5 px-3.5 py-2 lg:flex-1" title={hint}>
      <span className="truncate text-[11.5px] text-muted-foreground">{label}</span>
      {value === null ? (
        <Skeleton className="h-5 w-24" />
      ) : (
        <b className={cn('whitespace-nowrap text-[15px] font-semibold leading-tight tracking-[-0.02em] tabular-nums', tone)}>{value}</b>
      )}
    </div>
  );
}

/** Masaüstü: kayıtların solundaki süzgeç rayı. Sayılar bütün kayıtlar üzerindendir. */
function FilterRail({ f, set, data, onClear }: { f: Filter; set: (p: Partial<Filter>) => void; data: FinData; onClear: () => void }) {
  // Sayılar bir kez hesaplanır (her tıklamada bütün kayıtlar yeniden taranmaz)
  const counts = useMemo(() => {
    const c = new Map<string, number>();
    const add = (k: string) => c.set(k, (c.get(k) || 0) + 1);
    for (const e of data.entries) {
      add('kind:' + e.kind);
      add('status:' + e.status);
      add('currency:' + e.currency);
      add(e.stamped_at ? 'stamp:on' : 'stamp:off');
      if (!e.files.length) add('files:without');
    }
    return c;
  }, [data.entries]);
  const count = (k: string, v: string) => counts.get(k + ':' + v) || 0;
  const accounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of data.entries) m.set(e.account_code, (m.get(e.account_code) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [data.entries]);
  const byCode = useMemo(() => new Map(data.accounts.map(a => [a.code, a])), [data.accounts]);
  const toggle = <K extends keyof Filter>(k: K, v: Filter[K], off: Filter[K]) => set({ [k]: f[k] === v ? off : v } as Partial<Filter>);
  const n = activeFilters(f) - (f.q.trim() ? 1 : 0);
  return (
    <aside aria-label="Süzgeçler" className="side-pane flex w-[212px] shrink-0 flex-col overflow-y-auto rounded-[10px] pb-2 scrollbar-thin">
      <div className="flex items-center justify-between px-3.5 pb-0.5 pt-2.5">
        <h2 className="text-[13px] font-semibold">Süzgeçler</h2>
        {n > 0 && (
          <button type="button" onClick={onClear} className="text-[12.5px] text-primary hover:underline">
            Temizle ({n})
          </button>
        )}
      </div>
      <RailGroup title="Dönem">
        {(
          [
            ['all', 'Tüm zamanlar'],
            ['month', 'Bu ay'],
            ['prev', 'Geçen ay'],
            ['quarter', 'Bu çeyrek'],
            ['year', 'Bu yıl'],
            ['custom', 'Tarih aralığı…'],
          ] as [Filter['period'], string][]
        ).map(([v, l]) => (
          <RailItem key={v} active={f.period === v} onClick={() => set({ period: v })}>
            {l}
          </RailItem>
        ))}
        {f.period === 'custom' && (
          <div className="grid gap-1 px-1 pt-1">
            <DatePicker compact aria-label="Başlangıç" value={f.from} onChange={v => set({ from: v })} />
            <DatePicker compact aria-label="Bitiş" value={f.to} onChange={v => set({ to: v })} />
          </div>
        )}
      </RailGroup>
      <RailGroup title="Tür">
        {(['expense', 'income', 'transfer'] as Kind[]).map(k => (
          <RailItem key={k} active={f.kind === k} onClick={() => toggle('kind', k, 'all')} count={count('kind', k)}>
            {KIND_NAMES[k]}
          </RailItem>
        ))}
      </RailGroup>
      {accounts.length > 0 && (
        <RailGroup title="Hesaplar">
          {accounts.map(([code, c]) => (
            <RailItem key={code} active={f.account === code} onClick={() => toggle('account', code, '')} count={c} title={byCode.get(code)?.name}>
              <b className="w-[46px] shrink-0 font-semibold tabular-nums">{code}</b>
              <span className="truncate font-normal">{byCode.get(code)?.name}</span>
            </RailItem>
          ))}
          {f.account && !accounts.some(([c]) => c === f.account) && (
            <RailItem active onClick={() => set({ account: '' })}>
              <b className="w-[46px] shrink-0 font-semibold tabular-nums">{f.account}</b>
              <span className="truncate font-normal">{byCode.get(f.account)?.name}</span>
            </RailItem>
          )}
        </RailGroup>
      )}
      <RailGroup title="Durum">
        {(['paid', 'pending', 'cancelled'] as Status[]).map(st => (
          <RailItem key={st} active={f.status === st} onClick={() => toggle('status', st, 'all')} count={count('status', st)}>
            {st === 'paid' ? 'Ödendi / tahsil' : statusName(st, 'expense')}
          </RailItem>
        ))}
      </RailGroup>
      <RailGroup title="Onay ve belge">
        <RailItem active={f.stamp === 'off'} onClick={() => toggle('stamp', 'off', 'all')} count={count('stamp', 'off')}>
          Onaysız
        </RailItem>
        <RailItem active={f.stamp === 'on'} onClick={() => toggle('stamp', 'on', 'all')} count={count('stamp', 'on')}>
          Onaylı
        </RailItem>
        <RailItem active={f.files === 'without'} onClick={() => toggle('files', 'without', 'all')} count={count('files', 'without')}>
          Belgesi eksik
        </RailItem>
      </RailGroup>
      <RailGroup title="Para birimi">
        {(['TRY', 'USD', 'EUR'] as const).map(c => (
          <RailItem key={c} active={f.currency === c} onClick={() => toggle('currency', c, 'all')} count={count('currency', c)}>
            {c === 'TRY' ? 'TL' : c}
          </RailItem>
        ))}
      </RailGroup>
    </aside>
  );
}

function Filters({ f, set, data, onClear }: { f: Filter; set: (p: Partial<Filter>) => void; data: FinData; onClear: () => void }) {
  const groups = TYPE_ORDER.map(t => [t, data.accounts.filter(a => a.type === t)] as const).filter(([, l]) => l.length);
  return (
    <div className="grid shrink-0 gap-2 border-b border-foreground/[.06] bg-foreground/[.02] px-3 py-2.5 dark:bg-white/[.02]">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          value={f.kind}
          onChange={v => set({ kind: v })}
          options={[
            ['all', 'Hepsi'],
            ['expense', 'Gider'],
            ['income', 'Gelir'],
            ['transfer', 'Aktarım'],
          ]}
        />
        <NativeSelect aria-label="Dönem" value={f.period} onChange={e => set({ period: e.target.value as Filter['period'] })} className="w-auto">
          <option value="all">Tüm zamanlar</option>
          <option value="month">Bu ay</option>
          <option value="prev">Geçen ay</option>
          <option value="quarter">Bu çeyrek</option>
          <option value="year">Bu yıl</option>
          <option value="custom">Tarih aralığı…</option>
        </NativeSelect>
        {f.period === 'custom' && (
          <>
            <DatePicker compact aria-label="Başlangıç" value={f.from} onChange={v => set({ from: v })} className="w-[150px]" />
            <span className="text-muted-foreground">–</span>
            <DatePicker compact aria-label="Bitiş" value={f.to} onChange={v => set({ to: v })} className="w-[150px]" />
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect aria-label="Hesap" value={f.account} onChange={e => set({ account: e.target.value })} className="w-auto max-w-[280px]">
          <option value="">Tüm hesaplar</option>
          {groups.map(([t, l]) => (
            <optgroup key={t} label={TYPE_NAMES[t]}>
              {l.map(a => (
                <option key={a.code} value={a.code}>
                  {' '.repeat(a.code.split('.').length * 2 - 2)}
                  {a.code} · {a.name}
                </option>
              ))}
            </optgroup>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Durum" value={f.status} onChange={e => set({ status: e.target.value as Filter['status'] })} className="w-auto">
          <option value="all">Her durum</option>
          <option value="paid">Ödendi / tahsil edildi</option>
          <option value="pending">Bekliyor</option>
          <option value="cancelled">İptal</option>
        </NativeSelect>
        <NativeSelect aria-label="Onay" value={f.stamp} onChange={e => set({ stamp: e.target.value as Filter['stamp'] })} className="w-auto">
          <option value="all">Onaylı ve onaysız</option>
          <option value="on">Yalnız onaylı</option>
          <option value="off">Yalnız onaysız</option>
        </NativeSelect>
        <NativeSelect aria-label="Para birimi" value={f.currency} onChange={e => set({ currency: e.target.value as Filter['currency'] })} className="w-auto">
          <option value="all">Her para birimi</option>
          <option value="TRY">TL</option>
          <option value="USD">USD</option>
          <option value="EUR">EUR</option>
        </NativeSelect>
        <NativeSelect aria-label="Belge" value={f.files} onChange={e => set({ files: e.target.value as Filter['files'] })} className="w-auto">
          <option value="all">Belgeli ve belgesiz</option>
          <option value="with">Belgesi olan</option>
          <option value="without">Belgesi eksik</option>
        </NativeSelect>
        {activeFilters(f) > 0 && (
          <Button variant="ghost" size="sm" onClick={onClear}>
            Temizle
          </Button>
        )}
      </div>
    </div>
  );
}

/** Süzgecin kısa anlatımı (PDF'in başına yazılır). */
function filterText(f: Filter, data: FinData) {
  const out: string[] = [];
  const period: Record<string, string> = { month: 'Bu ay', prev: 'Geçen ay', quarter: 'Bu çeyrek', year: 'Bu yıl' };
  if (f.period === 'custom') out.push(`${f.from || '…'} – ${f.to || '…'}`);
  else if (period[f.period]) out.push(period[f.period]);
  if (f.kind !== 'all') out.push(KIND_NAMES[f.kind]);
  if (f.account) out.push(`Hesap ${f.account} ${data.accounts.find(a => a.code === f.account)?.name || ''}`.trim());
  if (f.status !== 'all') out.push({ paid: 'Ödendi / tahsil edildi', pending: 'Bekliyor', cancelled: 'İptal' }[f.status]);
  if (f.stamp !== 'all') out.push(f.stamp === 'on' ? 'Yalnız onaylı' : 'Yalnız onaysız');
  if (f.currency !== 'all') out.push(f.currency);
  if (f.files !== 'all') out.push(f.files === 'with' ? 'Belgeli' : 'Belgesi eksik');
  if (f.q.trim()) out.push(`Arama: “${f.q.trim()}”`);
  return out.join(' · ');
}
