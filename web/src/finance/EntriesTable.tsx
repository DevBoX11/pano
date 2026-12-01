/*
 * Kayıt listesi: TanStack Table (sıralama, sütun seçimi, satır seçimi) ve TanStack Virtual (çok kayıtta yalnızca görünen satırlar çizilir).
 * Görünüm panelin kendi tablosu; kütüphaneler yalnızca arkadaki işi yapar.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { CaretDown, CaretUp, CaretUpDown, Columns, MicrosoftExcelLogo, Paperclip, SealCheck, X } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { Status, StatusItem } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/input';
import { Menu, MenuCheckboxItem, MenuContent, MenuLabel, MenuTrigger } from '@/components/ui/menu';
import { AccountIcon, ApprovalStamp, KIND_TONE, StatusStamp } from './parts';
import { KIND_NAMES, money, totals, type Account, type Entry, type FinData } from './model';

const fmtDate = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDay = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });
const thisYear = String(new Date().getFullYear());
const LS_SORT = 'moganbox-fin-sort';
/** Onay sütunu varsayılan olarak gizli: onay damgası durum sütununda küçük mühürle görünür. */
const LS_COLS = 'moganbox-fin-cols2';
/** Bu sayıdan fazla kayıtta liste sanallaştırılır (yalnızca ekranda görünen satırlar çizilir). */
const VIRTUAL_FROM = 80;

const read = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* yok */
  }
};
/** Gelir artı, gider eksi, aktarım sıfır: tutara göre sıralama ve seçili toplam için */
const signed = (e: Entry) => (e.status === 'cancelled' ? 0 : e.kind === 'expense' ? -e.amount_try : e.kind === 'income' ? e.amount_try : 0);

const COL_NAMES: Record<string, string> = { date: 'Tarih', description: 'Açıklama', account: 'Hesap', amount: 'Tutar', status: 'Durum', stamp: 'Onay' };
const SORT_OPTIONS: [string, string][] = [
  ['date:desc', 'Tarih (yeni önce)'],
  ['date:asc', 'Tarih (eski önce)'],
  ['amount:desc', 'Tutar (büyük önce)'],
  ['amount:asc', 'Tutar (küçük önce)'],
  ['description:asc', 'Açıklama (A–Z)'],
  ['account:asc', 'Hesap kodu'],
];

type Props = {
  rows: Entry[];
  data: FinData;
  byCode: Map<string, Account>;
  fresh: Set<number>;
  onOpen: (e: Entry) => void;
  onTag: (tag: string) => void;
  actions: (e: Entry) => React.ReactNode;
  onExport: (rows: Entry[], label: string) => void;
  /** İnceleme panelinde açık kayıt (satır vurgulanır). */
  active?: number | null;
  /** Çift tıklama ve Enter: düzenleyiciyi açar. */
  onEdit?: (e: Entry) => void;
  /** Klavye: ↑/↓ inceleme panelindeki kaydı değiştirir, Esc kapatır. */
  onActivate?: (e: Entry | null) => void;
  /** Masaüstü çalışma alanı: tablo kalan yüksekliği doldurur, başlık satırı yapışık kalır. */
  fill?: boolean;
  /** Araç satırının solu (arama, süzgeç düğmesi). */
  bar?: React.ReactNode;
  /** Araç satırının altı (açılan süzgeç paneli). */
  under?: React.ReactNode;
};

export function EntriesTable({ rows, data, byCode, fresh, onOpen, onTag, actions, onExport, active, onEdit, onActivate, fill, bar, under }: Props) {
  const [sorting, setSorting] = useState<SortingState>(() => read(LS_SORT, [{ id: 'date', desc: true }]));
  const [cols, setCols] = useState<VisibilityState>(() => read(LS_COLS, { stamp: false }));
  const [sel, setSel] = useState<RowSelectionState>({});
  // Dar alanda (süzgeç rayı ve inceleme paneli açıkken) hesap adı gizlenir, yalnızca kodu kalır
  const box = useRef<HTMLDivElement | null>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([en]) => setNarrow(en.contentRect.width > 0 && en.contentRect.width < 780));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => write(LS_SORT, sorting), [sorting]);
  useEffect(() => write(LS_COLS, cols), [cols]);
  // Süzgeç değişince görünmeyen kayıtlar seçili kalmasın
  useEffect(() => {
    const ids = new Set(rows.map(e => String(e.id)));
    setSel(s => (Object.keys(s).every(k => ids.has(k)) ? s : Object.fromEntries(Object.entries(s).filter(([k]) => ids.has(k)))));
  }, [rows]);

  const columns = useMemo<ColumnDef<Entry>[]>(
    () => [
      {
        id: 'select',
        enableSorting: false,
        enableHiding: false,
        header: ({ table }) => (
          <input
            type="checkbox"
            aria-label="Görünen bütün kayıtları seç"
            className="size-4 cursor-pointer accent-primary"
            checked={table.getIsAllRowsSelected()}
            ref={el => {
              if (el) el.indeterminate = table.getIsSomeRowsSelected();
            }}
            onChange={table.getToggleAllRowsSelectedHandler()}
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            aria-label={`#${row.original.id} kaydını seç`}
            className="size-4 cursor-pointer accent-primary"
            checked={row.getIsSelected()}
            onChange={row.getToggleSelectedHandler()}
          />
        ),
      },
      {
        id: 'date',
        accessorFn: e => `${e.date}#${String(e.id).padStart(9, '0')}`,
        header: 'Tarih',
        cell: ({ row: { original: e } }) => (
          <span
            className="flex items-baseline gap-1.5 whitespace-nowrap tabular-nums"
            title={`#${e.id} · ${KIND_NAMES[e.kind]} · ${fmtDate.format(new Date(e.date))}`}
          >
            <span className="text-foreground">{(e.date.startsWith(thisYear) ? fmtDay : fmtDate).format(new Date(e.date))}</span>
            <span className="text-[11.5px] text-muted-foreground">#{e.id}</span>
          </span>
        ),
      },
      {
        id: 'description',
        accessorFn: e => e.description.toLocaleLowerCase('tr-TR'),
        sortingFn: (a, b, id) => String(a.getValue(id)).localeCompare(String(b.getValue(id)), 'tr-TR'),
        header: 'Açıklama',
        cell: ({ row: { original: e } }) => (
          <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
            <span className={cn('max-w-full shrink-0 truncate font-medium text-foreground', e.status === 'cancelled' && 'line-through')}>{e.description}</span>
            <span className="flex min-w-0 shrink items-center gap-1.5 overflow-hidden text-[11.5px] text-muted-foreground">
              {e.party && <span className="truncate">{e.party}</span>}
              {e.project && <span className="rounded-[5px] bg-foreground/[.05] px-1.5 dark:bg-white/[.07]">{e.project}</span>}
              {e.tags.map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onTag(t)}
                  className="rounded-[5px] bg-primary/[.1] px-1.5 text-accent-foreground hover:bg-primary/[.18]"
                >
                  {t}
                </button>
              ))}
              {e.files.length > 0 && (
                <span className="inline-flex items-center gap-0.5" title={`${e.files.length} belge`}>
                  <Paperclip className="size-3.5" />
                  {e.files.length}
                </span>
              )}
            </span>
          </div>
        ),
      },
      {
        id: 'account',
        accessorFn: e => e.account_code,
        header: 'Hesap',
        cell: ({ row: { original: e } }) => {
          const a = byCode.get(e.account_code),
            p = byCode.get(e.pay_code);
          return (
            <div
              className="flex min-w-0 max-w-[200px] items-center gap-2"
              title={`${e.account_code} ${a?.name || ''} · ${e.kind === 'income' ? 'giden hesap' : 'ödeyen hesap'}: ${e.pay_code} ${p?.name || ''}`}
            >
              {a && <AccountIcon icon={a.icon} type={a.type} size="sm" className="size-5 rounded-[5px] [&_svg]:size-3" />}
              <span className="truncate text-[13px] text-foreground">
                <b className="font-semibold tabular-nums">{e.account_code}</b>
                {!narrow && <> {a?.name}</>}
              </span>
            </div>
          );
        },
      },
      {
        id: 'amount',
        accessorFn: signed,
        header: 'Tutar',
        meta: { right: true },
        cell: ({ row: { original: e } }) => (
          <div className="flex items-baseline justify-end gap-1.5 whitespace-nowrap text-right tabular-nums">
            {e.currency !== 'TRY' && <span className="hidden text-[11.5px] text-muted-foreground 2xl:inline">{money(e.amount_try)}</span>}
            <b className={cn('font-semibold', KIND_TONE[e.kind])}>
              {e.kind === 'expense' ? '−' : e.kind === 'income' ? '+' : ''}
              {money(e.amount, e.currency)}
            </b>
            <span className="sr-only">
              {[
                e.currency !== 'TRY' ? `${money(e.amount_try)} · kur ${e.rate.toLocaleString('tr-TR')}` : '',
                e.paid_try != null ? `bankadan ${money(e.paid_try)}` : '',
                e.vat_rate ? (e.vat_mode === 'reverse' ? `sorumlu KDV %${e.vat_rate}` : e.currency === 'TRY' ? `KDV %${e.vat_rate}` : '') : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>
        ),
      },
      {
        id: 'status',
        accessorFn: e => e.status,
        header: 'Durum',
        cell: ({ row: { original: e } }) => (
          <span className="flex items-center gap-1">
            <StatusStamp status={e.status} kind={e.kind} className="h-5 px-1.5 text-[11.5px] [&_svg]:size-3" />
            {e.stamped_at && (
              <span
                title={`Onaylı ve kilitli · ${data.users[String(e.stamped_by)] || 'yönetici'}`}
                className={cn('text-success-fg', fresh.has(e.id) && 'animate-pop-in')}
              >
                <SealCheck weight="fill" className="size-4" aria-hidden />
                <span className="sr-only">Onaylı</span>
              </span>
            )}
          </span>
        ),
      },
      {
        id: 'stamp',
        accessorFn: e => (e.stamped_at ? 1 : 0),
        header: 'Onay',
        cell: ({ row: { original: e } }) =>
          e.stamped_at ? (
            <ApprovalStamp e={e} users={data.users} compact isNew={fresh.has(e.id)} />
          ) : (
            <span className="text-[11.5px] text-muted-foreground" title={data.can_stamp ? 'Onaylamak için kayda tıkla' : undefined}>
              Onaysız
            </span>
          ),
      },
      {
        id: 'actions',
        enableSorting: false,
        enableHiding: false,
        header: () => <span className="sr-only">İşlemler</span>,
        cell: ({ row }) => actions(row.original),
      },
    ],
    [byCode, data.users, data.can_stamp, fresh, onTag, actions, narrow],
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting, columnVisibility: cols, rowSelection: sel },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setCols,
    onRowSelectionChange: setSel,
    getRowId: e => String(e.id),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    enableSortingRemoval: false,
  });
  const sorted = table.getRowModel().rows;
  const picked = table.getSelectedRowModel().rows.map(r => r.original);
  const pickedSum = useMemo(() => totals(picked), [picked]);

  // Sanal liste: çok kayıtta yalnızca kaydırma alanında görünen satırlar çizilir
  const scroller = useRef<HTMLDivElement | null>(null);
  const virtual = sorted.length > VIRTUAL_FROM;
  const v = useVirtualizer({ count: sorted.length, getScrollElement: () => scroller.current, estimateSize: () => 34, overscan: 12, enabled: virtual });
  const items = virtual ? v.getVirtualItems() : [];
  const padTop = virtual && items.length ? items[0].start : 0;
  const padBottom = virtual && items.length ? v.getTotalSize() - items[items.length - 1].end : 0;
  const visibleRows = virtual ? items.map(i => sorted[i.index]) : sorted;

  /** Masaüstü klavye düzeni: ↑/↓ seçili kaydı değiştirir (görünür alana kaydırır), Enter düzenler, Esc paneli kapatır. */
  const moveWithKeys = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onActivate || ev.target !== ev.currentTarget) return;
    const i = sorted.findIndex(r => r.original.id === active);
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      const next = ev.key === 'ArrowDown' ? Math.min(sorted.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
      const r = sorted[next];
      if (!r) return;
      onActivate(r.original);
      if (virtual) v.scrollToIndex(next, { align: 'auto' });
      else ev.currentTarget.querySelector(`[data-row="${r.original.id}"]`)?.scrollIntoView({ block: 'nearest' });
    } else if (ev.key === 'Enter' && i >= 0 && onEdit) {
      ev.preventDefault();
      onEdit(sorted[i].original);
    } else if (ev.key === 'Escape' && active != null) {
      ev.preventDefault();
      onActivate(null);
    }
  };
  const nCols = table.getVisibleLeafColumns().length;

  const sortKey = sorting[0] ? `${sorting[0].id}:${sorting[0].desc ? 'desc' : 'asc'}` : 'date:desc';

  return (
    <>
      {picked.length > 0 && (
        <Status>
          <StatusItem>
            {picked.length} seçili · net {money(pickedSum.net)}
          </StatusItem>
        </Status>
      )}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-foreground/[.06] px-3 py-2 sm:min-h-10 sm:py-1.5 lg:px-2.5">
        {bar}
        <label className="flex items-center gap-2 text-[12.5px] text-muted-foreground sm:hidden">
          Sırala
          <NativeSelect
            value={sortKey}
            onChange={e => {
              const [id, dir] = e.target.value.split(':');
              setSorting([{ id, desc: dir === 'desc' }]);
            }}
            className="w-48"
            aria-label="Kayıtları sırala"
          >
            {SORT_OPTIONS.map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
          </NativeSelect>
        </label>
        <Menu>
          <MenuTrigger asChild>
            <Button variant="ghost" size="sm" className={cn('hidden sm:inline-flex', !picked.length && 'sm:ml-auto')}>
              <Columns />
              Sütunlar
            </Button>
          </MenuTrigger>
          <MenuContent align="start">
            <MenuLabel>Görünen sütunlar</MenuLabel>
            {table
              .getAllLeafColumns()
              .filter(c => c.getCanHide())
              .map(c => (
                <MenuCheckboxItem key={c.id} checked={c.getIsVisible()} onCheckedChange={on => c.toggleVisibility(!!on)} onSelect={e => e.preventDefault()}>
                  {COL_NAMES[c.id]}
                </MenuCheckboxItem>
              ))}
          </MenuContent>
        </Menu>
        {picked.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[7px] bg-primary/[.08] py-0.5 pl-2.5 pr-0.5 text-[12.5px] tabular-nums sm:order-first sm:ml-0 lg:order-none lg:ml-auto"
            role="status"
          >
            <b className="font-semibold">{picked.length} kayıt seçili</b>
            {pickedSum.income > 0 && <span className="text-success-fg">+{money(pickedSum.income)}</span>}
            {pickedSum.expense > 0 && <span>−{money(pickedSum.expense)}</span>}
            <span>
              Net <b className={cn('font-semibold', pickedSum.net < 0 ? 'text-destructive-fg' : 'text-success-fg')}>{money(pickedSum.net)}</b>
            </span>
            <Button size="sm" variant="secondary" onClick={() => onExport(picked, `${picked.length} seçili kayıt`)}>
              <MicrosoftExcelLogo />
              Excel
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label="Seçimi temizle" onClick={() => setSel({})}>
              <X />
            </Button>
          </div>
        )}
      </div>

      {under}
      <ul className="grid sm:hidden">
        {sorted.map(({ original: e }) => {
          const a = byCode.get(e.account_code);
          return (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => onOpen(e)}
                className={cn(
                  'grid w-full gap-2 border-b border-foreground/[.06] px-5 py-3.5 text-left active:bg-foreground/[.03]',
                  e.status === 'cancelled' && 'opacity-55',
                )}
              >
                <span className="flex items-start gap-3">
                  {a && <AccountIcon icon={a.icon} type={a.type} />}
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <b className={cn('truncate text-[13px] font-semibold text-foreground', e.status === 'cancelled' && 'line-through')}>{e.description}</b>
                    <span className="truncate text-[12.5px] text-muted-foreground">
                      {fmtDate.format(new Date(e.date))} · {e.account_code} {a?.name}
                    </span>
                  </span>
                  <span className="grid shrink-0 justify-items-end gap-0.5 tabular-nums">
                    <b className={cn('text-[13px] font-semibold', KIND_TONE[e.kind])}>
                      {e.kind === 'expense' ? '−' : e.kind === 'income' ? '+' : ''}
                      {money(e.amount, e.currency)}
                    </b>
                    {e.currency !== 'TRY' && <span className="text-[11.5px] text-muted-foreground">{money(e.amount_try)}</span>}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2 pl-11">
                  <StatusStamp status={e.status} kind={e.kind} />
                  {e.stamped_at && <ApprovalStamp e={e} users={data.users} compact isNew={fresh.has(e.id)} />}
                  {e.files.length > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[12.5px] text-muted-foreground">
                      <Paperclip className="size-3.5" />
                      {e.files.length}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div
        ref={el => {
          scroller.current = el;
          box.current = el;
        }}
        tabIndex={virtual || fill ? 0 : undefined}
        role={virtual || fill ? 'region' : undefined}
        aria-label={virtual || fill ? 'Kayıt tablosu' : undefined}
        aria-describedby={onActivate ? 'fin-table-keys' : undefined}
        onKeyDown={onActivate ? moveWithKeys : undefined}
        className={cn(
          'hidden overflow-x-auto sm:block',
          fill ? 'min-h-0 flex-1 overflow-y-auto scrollbar-thin' : virtual && 'max-h-[72vh] overflow-y-auto',
          'focus-visible:shadow-[inset_0_0_0_2px_hsl(var(--ring)/.45)]',
        )}
      >
        {onActivate && (
          <span id="fin-table-keys" className="sr-only">
            Yukarı ve aşağı ok tuşlarıyla kayıt seç, Enter ile düzenle, Esc ile paneli kapat.
          </span>
        )}
        <table className="ui-table min-w-[620px]" aria-rowcount={sorted.length + 1}>
          <thead className={cn((virtual || fill) && 'sticky top-0 z-10 bg-[hsl(var(--card))]')}>
            {table.getHeaderGroups().map(hg => (
              <tr key={hg.id}>
                {hg.headers.map(h => {
                  const c = h.column;
                  const dir = c.getIsSorted();
                  const right = (c.columnDef.meta as { right?: boolean } | undefined)?.right;
                  return (
                    <th
                      key={h.id}
                      className={cn(
                        c.id === 'select' && 'w-9',
                        c.id === 'description' && 'w-full min-w-[180px] max-w-0',
                        c.id === 'date' && 'w-[88px]',
                        c.id === 'status' && 'w-[104px]',
                        c.id === 'stamp' && 'w-[84px]',
                        c.id === 'actions' && 'w-0',
                        right && 'text-right',
                      )}
                      aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : c.getCanSort() ? 'none' : undefined}
                    >
                      {c.getCanSort() ? (
                        <button
                          type="button"
                          onClick={c.getToggleSortingHandler()}
                          className={cn('inline-flex items-center gap-1 rounded hover:text-foreground', right && 'flex-row-reverse', dir && 'text-foreground')}
                        >
                          {flexRender(c.columnDef.header, h.getContext())}
                          {dir === 'asc' ? (
                            <CaretUp className="size-3" />
                          ) : dir === 'desc' ? (
                            <CaretDown className="size-3" />
                          ) : (
                            <CaretUpDown className="size-3 opacity-40" />
                          )}
                        </button>
                      ) : (
                        flexRender(c.columnDef.header, h.getContext())
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {padTop > 0 && (
              <tr aria-hidden>
                <td colSpan={nCols} style={{ height: padTop, padding: 0, border: 0 }} />
              </tr>
            )}
            {visibleRows.map((r, i) => {
              const e = r.original;
              return (
                <tr
                  key={r.id}
                  data-row={e.id}
                  data-index={virtual ? items[i].index : undefined}
                  ref={virtual ? v.measureElement : undefined}
                  aria-rowindex={(virtual ? items[i].index : i) + 2}
                  aria-selected={active === e.id || undefined}
                  className={cn(
                    'cursor-pointer',
                    e.status === 'cancelled' && 'opacity-55',
                    r.getIsSelected() && 'bg-primary/[.05]',
                    active === e.id && '!bg-primary/[.11] shadow-[inset_2px_0_0_hsl(var(--primary))]',
                  )}
                  onClick={ev => {
                    if (!(ev.target as HTMLElement).closest('button,a,input,[role=menu]')) onOpen(e);
                  }}
                  onDoubleClick={ev => {
                    if (onEdit && !(ev.target as HTMLElement).closest('button,a,input,[role=menu]')) onEdit(e);
                  }}
                >
                  {r.getVisibleCells().map(c => (
                    <td key={c.id} className={cn(c.column.id === 'actions' && 'text-right', c.column.id === 'description' && 'min-w-[180px] max-w-0')}>
                      {flexRender(c.column.columnDef.cell, c.getContext())}
                    </td>
                  ))}
                </tr>
              );
            })}
            {padBottom > 0 && (
              <tr aria-hidden>
                <td colSpan={nCols} style={{ height: padBottom, padding: 0, border: 0 }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
