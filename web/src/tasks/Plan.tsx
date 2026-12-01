import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  MicrosoftExcelLogo,
  ArrowUUpLeft,
  Bug,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  ChartBar,
  CheckCircle,
  Circle,
  ClockClockwise,
  Flag,
  Lightning,
  Lock,
  Plus,
  Scissors,
  Trash,
  Warning,
} from '@phosphor-icons/react';
import { Bars, type Serie } from '@/components/charts';
import {
  active,
  COLS,
  discOf,
  DISCS,
  discSplit,
  forecast,
  gateDone,
  isBug,
  msProgress,
  openBug,
  pointsOf,
  PRIO,
  SIZES,
  velocity,
  type Board,
  type Col,
  type Disc,
  type Size,
  type Task,
} from '@/lib/tasks';
import { cn, daysUntil, fmtDay, isDate, isoDay, todayIso, uid } from '@/lib/utils';
import { DatePicker } from '@/components/ui/date-picker';
import { downloadXlsx } from '@/lib/excel';
import { Button } from '@/components/ui/button';
import { Badge, Card, Note, Progress } from '@/components/ui/misc';
import { BlockedTag, DiscTag, matches, SizePill, type Filters } from './parts';

type Upd = (fn: (d: Board) => void, touched?: string) => void;
type Common = { b: Board; f: Filters; ms: string; update: Upd; readOnly: boolean; onOpen: (id: string) => void; onMove: (t: Task, c: Col) => void };
const sel = 'h-8 rounded-[9px] border-0 bg-foreground/[.05] px-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60';

/* ---------------- Liste ---------------- */

type SortKey = 'order' | 'title' | 'size' | 'due' | 'prio' | 'col';
export function ListView({ b, f, ms, update, readOnly, onOpen, onMove }: Common) {
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: 'order', dir: 1 });
  const set = (t: Task, fn: (x: Task) => void) =>
    update(d => {
      const x = d.tasks.find(y => y.id === t.id);
      if (x) fn(x);
    }, t.id);
  const groups = useMemo(() => {
    const cmp = (a: Task, c: Task) => {
      const v =
        sort.k === 'title'
          ? a.title.localeCompare(c.title, 'tr')
          : sort.k === 'size'
            ? pointsOf(a) - pointsOf(c)
            : sort.k === 'due'
              ? (a.due || '9999').localeCompare(c.due || '9999')
              : sort.k === 'prio'
                ? c.prio - a.prio
                : sort.k === 'col'
                  ? COLS.findIndex(x => x[0] === a.col) - COLS.findIndex(x => x[0] === c.col)
                  : 0;
      return v * sort.dir;
    };
    return [...b.milestones, { id: '', title: 'Kilometre taşı yok', due: '' }]
      .filter(m => !ms || m.id === ms)
      .map(m => ({ m, list: b.tasks.filter(t => active(t) && t.ms === m.id && matches(t, f)).sort(cmp) }))
      .filter(g => g.list.length);
  }, [b, f, ms, sort]);
  const th = (k: SortKey, label: string, cls = '') => (
    <th className={cls}>
      <button
        type="button"
        onClick={() => setSort(s => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : 1 }))}
        className="inline-flex items-center gap-1 font-medium hover:text-foreground"
      >
        {label}
        {sort.k === k && (sort.dir === 1 ? <CaretDown className="size-3" /> : <CaretUp className="size-3" />)}
      </button>
    </th>
  );
  if (!groups.length) return <Card className="py-14 text-center text-[14px] text-muted-foreground">Filtreye uyan görev yok.</Card>;
  const toExcel = () =>
    toast.promise(
      downloadXlsx(`panel-gorevler-${todayIso()}`, [
        {
          name: 'Görevler',
          title: 'Görev listesi',
          columns: [
            { header: 'Kilometre taşı', key: 'ms', width: 18 },
            { header: 'Görev', key: 'title', width: 44 },
            { header: 'Tür', key: 'kind', width: 8 },
            { header: 'Disiplin', key: 'disc', width: 12 },
            { header: 'Boyut', key: 'size', width: 7 },
            { header: 'Puan', key: 'pts', fmt: 'int', width: 7, sum: true },
            { header: 'Bitiş', key: 'due', fmt: 'date', width: 12 },
            { header: 'Öncelik', key: 'prio', fmt: 'int', width: 9 },
            { header: 'Durum', key: 'col', width: 12 },
            { header: 'Engel', key: 'blocked', width: 24 },
            { header: 'Harcanan (dk)', key: 'spent', fmt: 'int', width: 12, sum: true },
          ],
          rows: groups.flatMap(({ m, list }) =>
            list.map(t => ({
              ms: m.title,
              title: t.title,
              kind: t.kind === 'bug' ? 'Hata' : 'Görev',
              disc: discOf(t.disc)?.[1] || '',
              size: t.size || '',
              pts: pointsOf(t),
              due: t.due || null,
              prio: t.prio,
              col: COLS.find(x => x[0] === t.col)?.[1] || t.col,
              blocked: t.blocked ? t.blocked.note || 'Engelli' : '',
              spent: t.spent || null,
            })),
          ),
        },
      ]),
      { loading: 'Excel hazırlanıyor…', success: "Görevler Excel'e aktarıldı.", error: (e: Error) => e.message },
    );
  return (
    <Card className="overflow-hidden">
      <div className="flex justify-end border-b border-foreground/[.06] px-3 py-1.5">
        <Button size="sm" variant="ghost" onClick={toExcel}>
          <MicrosoftExcelLogo />
          Excel'e aktar
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="ui-table w-full min-w-[860px] text-[13.5px]">
          <thead>
            <tr>
              {th('title', 'Görev', 'w-full')}
              <th>Disiplin</th>
              {th('size', 'Boyut')}
              {th('due', 'Tarih')}
              {th('prio', 'Öncelik')}
              {th('col', 'Durum')}
            </tr>
          </thead>
          {groups.map(({ m, list }) => {
            const p = m.id ? msProgress(b, m.id) : null;
            return (
              <tbody key={m.id || 'none'}>
                <tr className="bg-foreground/[.025]">
                  <td colSpan={6} className="!py-2 font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <Flag weight="fill" className="size-3.5 text-primary" />
                      {m.title || 'Adsız'}
                      <span className="font-normal text-muted-foreground">
                        {list.length} görev{p ? ` · %${p.ppct} (puan)` : ''}
                        {m.due ? ` · ${fmtDay(m.due)}` : ''}
                      </span>
                    </span>
                  </td>
                </tr>
                {list.map(t => (
                  <tr key={t.id} data-row={t.id}>
                    <td className="max-w-0">
                      <button type="button" onClick={() => onOpen(t.id)} className="flex w-full min-w-0 items-center gap-2 text-left">
                        {isBug(t) && <Bug weight="fill" className="size-3.5 shrink-0 text-destructive" />}
                        <span className={cn('truncate font-medium', t.col === 'done' && 'text-muted-foreground line-through')}>{t.title || 'Adsız görev'}</span>
                        <BlockedTag b={b} t={t} />
                      </button>
                    </td>
                    <td>
                      <select
                        className={sel}
                        disabled={readOnly}
                        value={t.disc || ''}
                        aria-label="Disiplin"
                        onChange={e =>
                          set(t, x => {
                            if (e.target.value) x.disc = e.target.value as Disc;
                            else delete x.disc;
                          })
                        }
                      >
                        <option value="">—</option>
                        {DISCS.map(([d, n]) => (
                          <option key={d} value={d}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        className={cn(sel, 'font-semibold')}
                        disabled={readOnly}
                        value={t.size || ''}
                        aria-label="Boyut"
                        onChange={e =>
                          set(t, x => {
                            if (e.target.value) x.size = e.target.value as Size;
                            else delete x.size;
                          })
                        }
                      >
                        <option value="">—</option>
                        {SIZES.map(([s]) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <DatePicker
                        compact
                        className="w-[150px]"
                        danger={!!t.due && t.due < todayIso() && t.col !== 'done'}
                        disabled={readOnly}
                        value={t.due}
                        aria-label="Bitiş tarihi"
                        onChange={v =>
                          set(t, x => {
                            x.due = isDate(v) ? v : '';
                          })
                        }
                      />
                    </td>
                    <td>
                      <select
                        className={sel}
                        disabled={readOnly}
                        value={t.prio}
                        aria-label="Öncelik"
                        onChange={e =>
                          set(t, x => {
                            x.prio = +e.target.value as 0 | 1 | 2;
                          })
                        }
                      >
                        {PRIO.map(([v, n]) => (
                          <option key={v} value={v}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select className={sel} disabled={readOnly} value={t.col} aria-label="Durum" onChange={e => onMove(t, e.target.value as Col)}>
                        {COLS.map(([c, n]) => (
                          <option key={c} value={c}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      </div>
    </Card>
  );
}

/* ---------------- Takvim ---------------- */

const MONTH = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' });
const DOW = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
export function CalendarView({ b, f, ms, update, readOnly, onOpen }: Common) {
  const [off, setOff] = useState(0);
  const [over, setOver] = useState('');
  const first = new Date(new Date().getFullYear(), new Date().getMonth() + off, 1);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
  const td = todayIso();
  const byDay = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of b.tasks) if (active(t) && t.due && matches(t, f, ms)) m.set(t.due, [...(m.get(t.due) || []), t]);
    return m;
  }, [b, f, ms]);
  const msDays = new Map(b.milestones.filter(m => m.due).map(m => [m.due, m]));
  const move = (id: string, day: string) =>
    update(d => {
      const x = d.tasks.find(y => y.id === id);
      if (x) x.due = day;
    }, id);
  const undated = b.tasks.filter(t => active(t) && !t.due && t.col !== 'done' && matches(t, f, ms)).length;
  const monthDays = days.filter(d => d.getMonth() === first.getMonth());

  const chip = (t: Task) => (
    <button
      key={t.id}
      type="button"
      draggable={!readOnly}
      onDragStart={e => e.dataTransfer.setData('text/x-task', t.id)}
      onClick={() => onOpen(t.id)}
      className={cn(
        'flex w-full min-w-0 items-center gap-1 rounded-[7px] px-1.5 py-0.5 text-left text-[11.5px] font-medium',
        t.col === 'done'
          ? 'bg-success/[.1] text-muted-foreground line-through'
          : t.due < td
            ? 'bg-destructive/[.12] text-destructive'
            : 'bg-primary/[.1] text-foreground',
      )}
      style={t.disc && t.col !== 'done' && t.due >= td ? { boxShadow: `inset 2px 0 0 hsl(${discOf(t.disc)![2]} 65% 52%)` } : undefined}
    >
      {isBug(t) && <Bug weight="fill" className="size-3 shrink-0" />}
      <span className="truncate">{t.title || 'Adsız'}</span>
    </button>
  );

  return (
    <Card className="p-3 sm:p-4">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="mr-auto pl-1 text-[17px] font-semibold capitalize">{MONTH.format(first)}</h2>
        <span className="hidden text-[12.5px] text-muted-foreground sm:inline">
          {undated ? `${undated} görevin tarihi yok · ` : ''}Görevi başka güne sürükle
        </span>
        <Button variant="ghost" size="icon-sm" aria-label="Önceki ay" onClick={() => setOff(o => o - 1)}>
          <CaretLeft />
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setOff(0)}>
          Bugün
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Sonraki ay" onClick={() => setOff(o => o + 1)}>
          <CaretRight />
        </Button>
      </div>
      <div className="hidden grid-cols-7 gap-px overflow-hidden rounded-[8px] bg-foreground/[.07] sm:grid">
        {DOW.map(d => (
          <div key={d} className="bg-card px-2 py-1.5 text-[11.5px] font-semibold text-muted-foreground">
            {d}
          </div>
        ))}
        {days.map(d => {
          const iso = isoDay(d),
            list = byDay.get(iso) || [],
            m = msDays.get(iso),
            inMonth = d.getMonth() === first.getMonth();
          return (
            <div
              key={iso}
              data-day={iso}
              onDragOver={e => {
                if (!readOnly) {
                  e.preventDefault();
                  setOver(iso);
                }
              }}
              onDragLeave={() => setOver(o => (o === iso ? '' : o))}
              onDrop={e => {
                e.preventDefault();
                setOver('');
                const id = e.dataTransfer.getData('text/x-task');
                if (id) move(id, iso);
              }}
              className={cn(
                'grid min-h-[104px] content-start gap-1 bg-card p-1.5',
                !inMonth && 'bg-card/60 text-muted-foreground',
                over === iso && 'bg-primary/[.08]',
              )}
            >
              <div className="flex items-center gap-1">
                <span
                  className={cn(
                    'grid size-6 place-items-center rounded-full text-[12px] font-semibold tabular-nums',
                    iso === td && 'bg-primary text-primary-foreground',
                  )}
                >
                  {d.getDate()}
                </span>
                {m && (
                  <span className="flex min-w-0 items-center gap-1 truncate rounded-full bg-warning/[.18] px-1.5 text-[10.5px] font-semibold text-warning-foreground">
                    <Flag weight="fill" className="size-3 shrink-0" />
                    <span className="truncate">{m.title}</span>
                  </span>
                )}
              </div>
              {list.slice(0, 4).map(chip)}
              {list.length > 4 && <span className="px-1.5 text-[11px] text-muted-foreground">+{list.length - 4} görev</span>}
            </div>
          );
        })}
      </div>
      {/* Telefonda ajanda */}
      <div className="grid gap-2 sm:hidden">
        {monthDays
          .filter(d => byDay.has(isoDay(d)) || msDays.has(isoDay(d)))
          .map(d => {
            const iso = isoDay(d),
              m = msDays.get(iso);
            return (
              <div key={iso} className="grid gap-1 rounded-[12px] bg-foreground/[.03] p-2.5">
                <div className={cn('text-[12.5px] font-semibold', iso === td && 'text-primary')}>
                  {fmtDay(iso)}
                  {m && <span className="ml-2 text-warning-foreground">⚑ {m.title}</span>}
                </div>
                {(byDay.get(iso) || []).map(chip)}
              </div>
            );
          })}
        {!monthDays.some(d => byDay.has(isoDay(d)) || msDays.has(isoDay(d))) && (
          <p className="py-8 text-center text-[13px] text-muted-foreground">Bu ay tarihli görev yok.</p>
        )}
      </div>
    </Card>
  );
}

/* ---------------- Kapsam ---------------- */

export function ScopeView({ b, update, readOnly, onOpen }: Common) {
  const later = b.tasks.filter(t => t.scope === 'later'),
    cut = b.tasks.filter(t => t.scope === 'cut');
  const restore = (t: Task) => {
    update(d => {
      const x = d.tasks.find(y => y.id === t.id);
      if (x) {
        delete x.scope;
        delete x.scopeNote;
      }
    }, t.id);
    toast.success('Tahtaya geri alındı.');
  };
  const pts = (l: Task[]) => l.reduce((s, t) => s + pointsOf(t), 0);
  const avg = forecast(b, b.milestones[b.milestones.length - 1]?.id || '').avg;
  const saved = pts(cut) + pts(later);
  const list = (title: string, icon: React.ElementType, tone: string, items: Task[], empty: string) => {
    const I = icon;
    return (
      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2">
          <span className={cn('grid size-8 place-items-center rounded-[10px]', tone)}>
            <I weight="fill" className="size-4" />
          </span>
          <h3 className="text-[15px] font-semibold">{title}</h3>
          <span className="ml-auto text-[12.5px] tabular-nums text-muted-foreground">
            {items.length} görev · {pts(items)} puan
          </span>
        </div>
        <div className="grid gap-1.5">
          {items.map(t => (
            <div key={t.id} className="group flex items-center gap-2 rounded-[12px] bg-foreground/[.035] px-3 py-2">
              <button type="button" onClick={() => onOpen(t.id)} className="grid min-w-0 flex-1 gap-0.5 text-left">
                <span className={cn('truncate text-[14px] font-medium', t.scope === 'cut' && 'text-muted-foreground line-through')}>
                  {t.title || 'Adsız görev'}
                </span>
                {t.scopeNote && <span className="truncate text-[12px] text-muted-foreground">{t.scopeNote}</span>}
              </button>
              <DiscTag d={t.disc} />
              <SizePill s={t.size} />
              {!readOnly && (
                <Button size="sm" variant="ghost" onClick={() => restore(t)}>
                  <ArrowUUpLeft />
                  Geri al
                </Button>
              )}
            </div>
          ))}
          {!items.length && <p className="py-5 text-center text-[13px] text-muted-foreground">{empty}</p>}
        </div>
      </Card>
    );
  };
  return (
    <div className="grid gap-4">
      <Note tone={saved ? 'success' : 'info'} icon={Scissors} title={saved ? `Kapsamdan ${saved} puanlık iş çıkardın` : 'Kesmek de üretimdir'}>
        {saved ? (
          <>
            Bu,{' '}
            {avg > 0 ? (
              <>
                senin hızınla yaklaşık <b>{Math.max(1, Math.round(saved / avg))} hafta</b>
              </>
            ) : (
              'birkaç hafta'
            )}{' '}
            demek. Tek kişilik projeyi bitirtecek olan en önemli karar, neyi yapmayacağındır.
          </>
        ) : (
          <>Görevin menüsünde ya da penceresinde "Sonraya at" ve "Kes" var. Kesilen iş silinmez; burada durur, istersen geri alırsın.</>
        )}
      </Note>
      <div className="grid gap-4 lg:grid-cols-2">
        {list('Sonraya', ClockClockwise, 'bg-info/[.12] text-info', later, 'Güzel ama şimdi değil dediğin işler burada durur.')}
        {list('Kesildi', Scissors, 'bg-destructive/[.11] text-destructive', cut, 'Bu oyunda olmayacak işler burada durur.')}
      </div>
    </div>
  );
}

/* ---------------- İlerleme ---------------- */

const VERDICT = {
  ok: ['Hedefe yetişiyor', 'success'],
  risk: ['Gecikme riski', 'warning'],
  late: ['Bu hızla yetişmiyor', 'danger'],
  nodata: ['Tahmin için veri yok', 'muted'],
  done: ['Görevler bitti', 'success'],
} as const;
const short = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });

export function ProgressView({ b, update, readOnly, onScope }: Common & { onScope: () => void }) {
  const weeks = velocity(b, 8);
  const chart = weeks.map((w, i) => ({
    x: i === weeks.length - 1 ? 'Bu hafta' : w.start.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }),
    puan: w.pts,
  }));
  const series: Serie[] = [{ key: 'puan', label: 'Bitirilen puan', color: 'primary' }];
  const split = discSplit(b),
    total = split.reduce((s, [, p]) => s + p, 0);
  const unsized = b.tasks.filter(t => active(t) && t.col !== 'done' && !t.size).length;
  const crit = b.tasks.filter(t => openBug(t, 1)).length,
    big = b.tasks.filter(t => openBug(t, 2)).length;

  return (
    <div className="grid gap-4">
      {unsized > 0 && (
        <Note tone="warning" icon={Warning} title={`${unsized} görevin boyutu yok`}>
          Tahminde M (2 puan) sayılıyorlar; boyut verdikçe tahmin güvenilir olur. Liste görünümünde boyutları hızlıca verebilirsin.
        </Note>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        {b.milestones.map(m => (
          <MilestoneCard key={m.id} b={b} id={m.id} update={update} readOnly={readOnly} onScope={onScope} />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <div className="mb-1 flex items-center gap-2">
            <ChartBar weight="fill" className="size-4 text-primary" />
            <h3 className="text-[15px] font-semibold">Haftalık hız</h3>
            <span className="ml-auto text-[12px] text-muted-foreground">S=1 · M=2 · L=4 · XL=8 puan</span>
          </div>
          <p className="mb-3 text-[12.5px] text-muted-foreground">Her hafta bitirdiğin işlerin puanı. Tahminler son 4 tam haftaya bakar.</p>
          <Bars data={chart} series={series} x="x" height={200} unit=" puan" />
        </Card>
        <Card className="p-4 sm:p-5">
          <div className="mb-3 flex items-center gap-2">
            <Lightning weight="fill" className="size-4 text-orange" />
            <h3 className="text-[15px] font-semibold">Kalan iş nerede?</h3>
            <span className="ml-auto text-[12px] tabular-nums text-muted-foreground">{total} puan</span>
          </div>
          {total ? (
            <>
              <div className="flex h-3 overflow-hidden rounded-full bg-foreground/[.06]" role="img" aria-label="Kalan işin disiplinlere dağılımı">
                {split.map(([d, p]) => (
                  <span
                    key={d || 'none'}
                    style={{ width: `${(p / total) * 100}%`, background: d ? `hsl(${discOf(d)![2]} 62% 52%)` : 'hsl(var(--muted-foreground) / .35)' }}
                  />
                ))}
              </div>
              <div className="mt-3 grid gap-1.5">
                {split.map(([d, p]) => (
                  <div key={d || 'none'} className="flex items-center gap-2 text-[13px]">
                    <span
                      className="size-2.5 rounded-full"
                      style={{ background: d ? `hsl(${discOf(d)![2]} 62% 52%)` : 'hsl(var(--muted-foreground) / .35)' }}
                    />
                    <span className="flex-1">{d ? discOf(d)![1] : 'Disiplin seçilmemiş'}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {p} puan · %{Math.round((p / total) * 100)}
                    </span>
                  </div>
                ))}
              </div>
              {split[0] && split[0][0] && split[0][1] / total >= 0.4 && (
                <p className="mt-3 text-[12.5px] text-muted-foreground">
                  Kalan işin çoğu <b className="text-foreground">{discOf(split[0][0])![1]}</b>. Tek kişide darboğaz burası: bu disipline ayrı gün ayırmak ya da
                  dışarıdan destek almak hızı en çok artıracak şey.
                </p>
              )}
            </>
          ) : (
            <p className="py-6 text-center text-[13px] text-muted-foreground">Kalan iş yok.</p>
          )}
          {(crit > 0 || big > 0) && (
            <div className="mt-4 flex items-center gap-2 rounded-[12px] bg-destructive/[.07] px-3 py-2 text-[13px]">
              <Bug weight="fill" className="size-4 text-destructive" />
              Açık hata: <b>{crit} 🔴</b> · <b>{big - crit} 🟠</b>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function MilestoneCard({ b, id, update, readOnly, onScope }: { b: Board; id: string; update: Upd; readOnly: boolean; onScope: () => void }) {
  const m = b.milestones.find(x => x.id === id)!;
  const p = msProgress(b, id),
    fc = forecast(b, id);
  const [text, setText] = useState('');
  const [v, tone] = VERDICT[fc.verdict];
  const setGates = (fn: (g: NonNullable<typeof m.gates>) => NonNullable<typeof m.gates>) =>
    update(d => {
      const x = d.milestones.find(y => y.id === id);
      if (x) x.gates = fn(x.gates || []);
    });
  const d = m.due ? daysUntil(m.due) : null;
  return (
    <Card data-ms={id} className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'grid size-10 shrink-0 place-items-center rounded-[12px]',
            p.complete ? 'bg-success/[.14] text-success' : 'bg-primary/[.1] text-primary',
          )}
        >
          {p.complete ? <CheckCircle weight="fill" className="size-5" /> : <Flag weight="fill" className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[16px] font-semibold">{m.title || 'Adsız'}</h3>
          <p className="text-[12.5px] text-muted-foreground">
            {m.due ? `Hedef ${fmtDay(m.due)} · ${d! > 0 ? `${d} gün kaldı` : d === 0 ? 'bugün' : `${-d!} gün geçti`}` : 'Hedef tarih yok'}
          </p>
        </div>
        <div className="text-right">
          <div className="text-[22px] font-semibold leading-none tabular-nums">%{p.ppct}</div>
          <div className="mt-1 text-[11.5px] tabular-nums text-muted-foreground">
            {p.dpts}/{p.pts} puan
          </div>
        </div>
      </div>
      <Progress className="mt-3" value={p.ppct} tone={p.complete ? 'success' : 'primary'} />

      {!p.complete && p.n > 0 && (
        <div
          className={cn(
            'mt-4 rounded-[8px] px-3.5 py-3 text-[13px]',
            tone === 'danger'
              ? 'bg-destructive/[.07]'
              : tone === 'warning'
                ? 'bg-warning/[.12]'
                : tone === 'success'
                  ? 'bg-success/[.08]'
                  : 'bg-foreground/[.04]',
          )}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={tone as any}>{v}</Badge>
            {fc.early && (
              <span className="font-medium">
                Tahmini bitiş {short(fc.early)} – {short(fc.late!)}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-muted-foreground">
            {fc.verdict === 'nodata' ? (
              'Birkaç hafta görev bitirdikçe hızın ölçülür ve buraya bir tarih aralığı gelir.'
            ) : (
              <>
                Kalan {fc.remaining} puan (önceki taşlar dahil), haftada ortalama {String(fc.avg).replace('.', ',')} puan.
                {fc.unsized ? ` ${fc.unsized} görev boyutsuz.` : ''}
                {(fc.verdict === 'risk' || fc.verdict === 'late') && fc.cut > 0 && (
                  <>
                    {' '}
                    Yetişmek için yaklaşık <b className="text-foreground">{fc.cut} puan</b> kesmek gerekiyor.
                  </>
                )}
              </>
            )}
          </p>
          {(fc.verdict === 'risk' || fc.verdict === 'late') && (
            <Button size="sm" variant="secondary" className="mt-2" onClick={onScope}>
              <Scissors />
              Kapsama git
            </Button>
          )}
        </div>
      )}

      <div className="mt-4">
        <div className="mb-1.5 flex items-center text-[12.5px] font-semibold text-muted-foreground">
          Çıkış kriterleri
          <span className="ml-auto tabular-nums">
            {p.gd}/{p.gates}
          </span>
        </div>
        <div className="grid gap-0.5">
          {(m.gates || []).map(g => {
            const on = gateDone(b, g);
            return (
              <div key={g.id} className="group flex items-center gap-2 rounded-[10px] px-1.5 py-1 hover:bg-foreground/[.03]">
                <button
                  type="button"
                  disabled={readOnly || !!g.auto}
                  aria-pressed={on}
                  aria-label={g.text}
                  onClick={() => setGates(l => l.map(x => (x.id === g.id ? { ...x, done: !x.done } : x)))}
                  className={cn('grid size-5 shrink-0 place-items-center rounded-full', on ? 'text-success' : 'text-muted-foreground')}
                >
                  {on ? <CheckCircle weight="fill" className="size-5" /> : <Circle className="size-5" />}
                </button>
                <span className={cn('flex-1 text-[13.5px]', on && 'text-muted-foreground')}>{g.text}</span>
                {g.auto && (
                  <span className="flex items-center gap-1 text-[11px] text-muted-foreground" title="Açık hatalara göre kendiliğinden işaretlenir">
                    <Lock className="size-3" />
                    otomatik
                  </span>
                )}
                {!readOnly && !g.auto && (
                  <button
                    type="button"
                    aria-label="Kriteri sil"
                    onClick={() => setGates(l => l.filter(x => x.id !== g.id))}
                    className="rounded-md p-1 text-muted-foreground opacity-0 hover:bg-muted group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                  >
                    <Trash className="size-3.5" />
                  </button>
                )}
              </div>
            );
          })}
          {!readOnly && (
            <form
              className="flex items-center gap-2 px-1.5"
              onSubmit={e => {
                e.preventDefault();
                const v2 = text.trim();
                if (!v2) return;
                setGates(l => [...l, { id: 'g' + uid(), text: v2.slice(0, 160), done: false }]);
                setText('');
              }}
            >
              <Plus className="size-4 shrink-0 text-muted-foreground" />
              <input
                value={text}
                onChange={e => setText(e.target.value)}
                placeholder="Kriter ekle"
                aria-label="Kriter ekle"
                maxLength={160}
                className="min-w-0 flex-1 bg-transparent py-1.5 text-[13.5px] outline-none placeholder:text-muted-foreground"
              />
            </form>
          )}
        </div>
      </div>
    </Card>
  );
}
