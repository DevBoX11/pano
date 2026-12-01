import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AnimatePresence, m } from 'motion/react';
import { toast } from 'sonner';
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCopy,
  FileDown,
  FileText,
  Flag,
  MoreHorizontal,
  Pencil,
  Plus,
  Sparkles,
  StickyNote,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { FilePdf } from '@phosphor-icons/react';
import { useApp } from '@/lib/app';
import { pdfToast } from '@/lib/pdf';
import { tasksPdf } from '@/lib/exports';
import { api } from '@/lib/api';
import { gddClean, gddTemplate, openItems, tickItem, type Gdd } from '@/lib/gdd';
import {
  active,
  COLS,
  isBlocked,
  msProgress,
  newTask,
  setCol,
  summary,
  tasksClean,
  tasksMarkdown,
  tasksMerge,
  tasksTemplate,
  TODAY_MAX,
  unblockAfter,
  week,
  type Board,
  type Col,
  type Task,
} from '@/lib/tasks';
import { BlockedTag, BugTag, DiscTag, FilterBar, matches, NO_FILTER, SizePill, type Filters } from '@/tasks/parts';
import { TaskDialog } from '@/tasks/TaskDialog';
import { TodayView } from '@/tasks/Today';
import { TimelineView } from '@/tasks/Timeline';
import { PageHeader } from '@/components/layout';
import { Status, StatusItem, useDesktop, useMedia } from '@/components/shell';
import { ViewTabs } from '@/components/workspace';
import { EvoIcon } from '@/components/ui/evo-icon';
import { DotsThree as PhDotsThree, Plus as PhPlus, Sparkle as PhSparkle } from '@phosphor-icons/react';
import { useMotionPrefs } from '@/lib/motion';
import { CalendarView, ListView, ProgressView, ScopeView } from '@/tasks/Plan';
import { confetti } from '@/tasks/celebrate';
import { startFocus } from '@/tasks/focus';
import {
  CalendarCheck as PhToday,
  ClockClockwise as PhLater,
  Scissors as PhCut,
  Play as PhPlay,
  Kanban as PhKanban,
  ListBullets as PhList,
  CalendarBlank as PhCal,
  ChartLineUp as PhProgress,
  Sun as PhSun,
  ChartBarHorizontal as PhGantt,
  Flag as PhFlag,
} from '@phosphor-icons/react';
import { onCmd } from '@/lib/ui';
import { useSyncedDoc } from '@/lib/useSyncedDoc';
import { cn, daysUntil, download, fmtDay, isDate, lsGet, lsSet, todayIso } from '@/lib/utils';
import { DatePicker } from '@/components/ui/date-picker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, Tip } from '@/components/ui/menu';
import { Badge, Progress } from '@/components/ui/misc';
import { SaveDot } from '@/components/SaveDot';
import { ErrorState } from '@/components/ErrorState';

/** Önce imlecin altındaki kart, yoksa imlecin altındaki sütun; imleç hiçbirinin üstünde değilse en yakını. */
const collision: CollisionDetection = args => {
  const hit = pointerWithin(args);
  if (hit.length) {
    const cards = hit.filter(h => !COLS.some(c => c[0] === h.id));
    return cards.length ? cards : hit;
  }
  return closestCorners(args);
};

const COL_TONE: Record<Col, string> = { todo: 'bg-muted-foreground/40', doing: 'bg-primary', done: 'bg-success' };
type View = 'today' | 'board' | 'list' | 'calendar' | 'timeline' | 'scope' | 'progress';
/** Geniş masaüstünde inceleme panelinde açık görev (kart vurgusu için) */
const SelCtx = createContext<string | null>(null);
const VIEWS: [View, string, React.ElementType][] = [
  ['today', 'Bugün', PhSun],
  ['board', 'Tahta', PhKanban],
  ['list', 'Liste', PhList],
  ['calendar', 'Takvim', PhCal],
  ['timeline', 'Zaman çizelgesi', PhGantt],
  ['scope', 'Kapsam', PhCut],
  ['progress', 'İlerleme', PhProgress],
];
const LS_VIEW = 'moganbox-tasks-view';

/** Belgedeki bir maddeyi (görev bitince) işaretler. Belge sunucuda ayrı saklanır; çakışırsa bir kez yeniden dener. */
async function tickInDoc(src: { sec: string; text: string }, on: boolean) {
  for (let i = 0; i < 2; i++) {
    const r = await api<{ rev: number; data: unknown; title: string }>('doc_load', { query: { doc: 1 } });
    const d: Gdd = gddClean(r.data) || gddTemplate(r.title);
    const s = d.sections.find(x => x.id === src.sec);
    if (!s) return;
    const nb = tickItem(s.body, src.text, on);
    if (nb === null) return;
    s.body = nb;
    const w = await api('doc_save', { json: { doc: 1, rev: r.rev || 0, data: d } });
    if (w.status !== 409) return;
  }
}

export function TasksView({ readOnly, onOpenDoc }: { readOnly: boolean; onOpenDoc: () => void }) {
  const { me } = useApp();
  const doc = useSyncedDoc<Board>({
    docId: 2,
    clean: tasksClean,
    template: tasksTemplate,
    merge: tasksMerge,
    readOnly,
    onConflict: () => toast.info('Görevler başka bir yerde de değişmiş; değişikliklerin birleştirildi.'),
    onError: m => toast.error(m),
  });
  const b = doc.data;
  const [filter, setFilter] = useState('');
  const [f, setF] = useState<Filters>(NO_FILTER);
  const [view, setViewState] = useState<View>(() => (VIEWS.some(v => v[0] === lsGet(LS_VIEW)) ? (lsGet(LS_VIEW) as View) : 'board'));
  const setView = (v: View) => {
    setViewState(v);
    lsSet(LS_VIEW, v);
  };
  const [editTask, setEditTask] = useState<string | null>(null);
  const [editMs, setEditMs] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const desk = useDesktop();
  const { evo } = useMotionPrefs();
  const barTabs = useMedia('(min-width: 1280px)') && evo;
  /** Görev ayrıntısı geniş masaüstünde sağdaki panelde açılır; daha darda çekmece olur. */
  const docked = useMedia('(min-width: 1280px)') && !!editTask;
  const newMilestone = () => {
    const id = 'm' + Date.now().toString(36);
    doc.update(d => {
      d.milestones.push({ id, title: 'Yeni kilometre taşı', due: '' });
    });
    setEditMs(id);
  };

  const finished = (t: Task, at?: { x: number; y: number }) => {
    // Bitince: bekleyen görevlerin engeli kalkar, küçük kutlama, bugünün işiyse ilerleme
    let freed: Task[] = [];
    doc.update(d => {
      freed = unblockAfter(d, t.id);
      for (const x of freed) doc.update(() => {}, x.id);
    }, t.id);
    for (const x of freed) toast.success(`Artık başlayabilirsin: ${x.title}`);
    confetti(at);
    if (b && t.today === todayIso()) {
      const mine = b.tasks.filter(x => x.today === todayIso() && active(x));
      const n = mine.filter(x => x.col === 'done' || x.id === t.id).length;
      toast.success(n >= mine.length ? 'Bugünün işleri bitti!' : `Bugün ${n}/${mine.length} tamam.`);
    }
  };
  const moveTask = (t: Task, col: Col, at?: { x: number; y: number }) => {
    const was = t.col;
    doc.update(d => {
      const x = d.tasks.find(y => y.id === t.id)!;
      setCol(x, col);
      d.tasks.splice(d.tasks.indexOf(x), 1);
      d.tasks.push(x);
    }, t.id);
    if (t.src && (col === 'done' || was === 'done') && col !== was) tickInDoc(t.src, col === 'done').catch(() => {});
    if (col === 'done' && was !== 'done') finished(t, at);
  };
  // Başka yerden (pano rozeti) "şu görevi aç" isteği
  useEffect(() => {
    if (!b) return;
    let id: string | null = null;
    try {
      id = sessionStorage.getItem('moganbox-open-task');
      sessionStorage.removeItem('moganbox-open-task');
    } catch {
      /* yok */
    }
    if (id && b.tasks.some(t => t.id === id)) {
      const t = b.tasks.find(x => x.id === id)!;
      if (t.scope) setView('scope');
      else if (view === 'today' || view === 'progress') setView('board');
      setEditTask(id);
    }
  }, [!!b]); // eslint-disable-line
  // Odak zamanlayıcısı ya da başka sayfa görevleri değiştirdiyse hemen yenile
  useEffect(() => {
    const r = () => {
      if (doc.state === 'saved') doc.reload().catch(() => {});
    };
    window.addEventListener('moganbox-tasks-changed', r);
    return () => window.removeEventListener('moganbox-tasks-changed', r);
  }, [doc.state]); // eslint-disable-line
  const addTask = (title: string, col: Col = 'todo', extra: Partial<Task> = {}) => {
    const t = newTask(title, col, { ms: filter, ...extra });
    doc.update(d => {
      d.tasks.push(t);
    }, t.id);
    return t;
  };
  const copySummary = async () => {
    if (!b) return;
    try {
      await navigator.clipboard.writeText(summary(b));
      toast.success('Haftalık özet panoya kopyalandı.');
    } catch {
      download('haftalik-ozet.md', summary(b), 'text/markdown');
    }
  };

  const cmdRef = useRef<(c: string) => void>(() => {});
  cmdRef.current = c => {
    if (!b) return;
    if (c === 'new-task' && !readOnly) setEditTask(addTask('').id);
    if (c === 'import-doc' && !readOnly) setImportOpen(true);
    if (c === 'copy-summary') copySummary();
    if (c === 'export-tasks') download('gorev-tahtasi.md', tasksMarkdown(b), 'text/markdown');
    if (c === 'export-tasks-pdf') pdfToast(() => tasksPdf(b, me.user));
  };
  useEffect(() => onCmd(c => cmdRef.current(c)), []);

  if (!b && doc.error) return <ErrorState title="Görevler yüklenemedi" message={doc.error} onRetry={doc.retry} />;
  if (!b) return <Loading />;
  const act = b.tasks.filter(active);
  const done = act.filter(t => t.col === 'done').length;
  const common = { b, f, ms: filter, update: doc.update, readOnly, onOpen: setEditTask, onMove: moveTask };

  const doneLine = `${done}/${act.length} görev bitti${b.tasks.length > act.length ? ` · ${b.tasks.length - act.length} kapsam dışında` : ''}`;
  const fill = desk && (view === 'board' || view === 'timeline');
  const todayN = b.tasks.filter(t => t.today === todayIso() && t.col !== 'done' && active(t)).length;
  const viewNav = (
    <ViewTabs
      label="Görev görünümü"
      value={view}
      onChange={setView}
      items={VIEWS}
      extra={{
        today: (
          <span className="tabular-nums text-secondary-foreground">
            {todayN}/{TODAY_MAX}
          </span>
        ),
      }}
      className={barTabs ? 'mr-auto' : undefined}
      compact={barTabs}
    />
  );

  const main = (
    <>
      <PageHeader title="Görevler" desc={doneLine}>
        {barTabs && viewNav}
        <SaveDot state={doc.state} />
        {!readOnly && (
          <Button variant="secondary" onClick={() => setImportOpen(true)}>
            <EvoIcon evo={PhSparkle} old={Sparkles} />
            Belgeden çıkar
          </Button>
        )}
        {!readOnly && (
          <Button onClick={() => setEditTask(addTask('').id)}>
            <EvoIcon evo={PhPlus} old={Plus} weight="bold" />
            Görev
          </Button>
        )}
        <Menu>
          <MenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Görev menüsü">
              <EvoIcon evo={PhDotsThree} old={MoreHorizontal} weight="bold" />
            </Button>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem onSelect={copySummary}>
              <ClipboardCopy />
              Haftalık özeti kopyala
            </MenuItem>
            <MenuItem onSelect={() => pdfToast(() => tasksPdf(b, me.user))}>
              <FilePdf />
              PDF olarak indir
            </MenuItem>
            <MenuItem onSelect={() => download('gorev-tahtasi.md', tasksMarkdown(b), 'text/markdown')}>
              <FileDown />
              Markdown olarak indir
            </MenuItem>
            {!readOnly && (
              <>
                <MenuSeparator />
                <MenuItem onSelect={newMilestone}>
                  <Flag />
                  Yeni kilometre taşı
                </MenuItem>
              </>
            )}
          </MenuContent>
        </Menu>
      </PageHeader>
      {desk && (
        <Status>
          <StatusItem>{doneLine}</StatusItem>
          {evo && view === 'board' && <WeekStatus b={b} />}
          {view === 'board' && <StatusItem>Kartı sürükle · Enter ile aç · Boşluk ile taşı</StatusItem>}
        </Status>
      )}

      {!barTabs && <div className="flex flex-wrap items-center gap-2">{viewNav}</div>}

      {view === 'today' && <TodayView b={b} update={doc.update} readOnly={readOnly} onOpen={setEditTask} onMove={moveTask} />}
      {view === 'progress' && <ProgressView {...common} onScope={() => setView('scope')} />}
      {view === 'scope' && <ScopeView {...common} />}
      {(view === 'board' || view === 'list' || view === 'calendar' || view === 'timeline') && (
        <>
          {/* Yeni hâlde haftanın sayıları masaüstünde durum çubuğunda; tahtanın üstü sade kalır. */}
          {view === 'board' && !(evo && desk) && <Stats b={b} />}
          <Milestones b={b} filter={filter} setFilter={setFilter} readOnly={readOnly} onEdit={setEditMs} onAdd={newMilestone} />
          <FilterBar f={f} set={setF} b={b} />
        </>
      )}
      {view === 'list' && <ListView {...common} />}
      {view === 'calendar' && <CalendarView {...common} />}
      {view === 'timeline' && <TimelineView b={b} f={f} ms={filter} sel={editTask} onOpen={setEditTask} onEditMs={setEditMs} />}
      {view === 'board' && (
        <Kanban
          b={b}
          filter={filter}
          f={f}
          readOnly={readOnly}
          onOpen={setEditTask}
          onMove={moveTask}
          onAdd={addTask}
          update={doc.update}
          onReorder={(ids, moved) => {
            doc.update(d => {
              const byId = new Map(d.tasks.map(t => [t.id, t]));
              const ordered = ids.map(id => byId.get(id)!).filter(Boolean);
              const rest = d.tasks.filter(t => !ids.includes(t.id));
              d.tasks = [...ordered, ...rest];
              if (moved) {
                const x = byId.get(moved.task.id);
                if (x) setCol(x, moved.to);
              }
            });
            const was = moved?.task.col;
            if (moved && moved.task.src && was !== moved.to && (moved.to === 'done' || was === 'done'))
              tickInDoc(moved.task.src, moved.to === 'done').catch(() => {});
            if (moved && moved.to === 'done' && was !== 'done') {
              const el = document.querySelector(`[data-task="${moved.task.id}"]`)?.getBoundingClientRect();
              finished(moved.task, el ? { x: el.left + el.width / 2, y: el.top } : undefined);
            }
          }}
          onDelete={id => {
            doc.update(d => {
              d.tasks = d.tasks.filter(t => t.id !== id);
            });
            toast.success('Görev silindi.');
          }}
        />
      )}
    </>
  );

  const closeTask = () => {
    if (editTask) {
      const t = b.tasks.find(x => x.id === editTask);
      if (t && !t.title.trim() && !t.notes.trim())
        doc.update(d => {
          d.tasks = d.tasks.filter(x => x.id !== editTask);
        });
    }
    setEditTask(null);
  };

  return (
    <SelCtx.Provider value={editTask}>
      <div className={cn('flex h-full', docked && 'gap-2 p-3 pl-0')}>
        <div
          className={cn('min-w-0 flex-1', fill ? 'flex flex-col gap-2 overflow-hidden' : 'overflow-y-auto scrollbar-thin', fill && (docked ? 'pl-3' : 'p-3'))}
          tabIndex={fill ? undefined : 0}
        >
          {fill ? (
            main
          ) : (
            <div
              className={cn('mx-auto grid w-full max-w-[1600px] gap-5 px-4 pb-32 pt-[88px] sm:px-6 lg:gap-2.5 lg:px-3 lg:pb-4 lg:pt-3', docked && 'lg:pt-0')}
            >
              {main}
            </div>
          )}
        </div>
        {docked && (
          <TaskDialog docked b={b} id={editTask} readOnly={readOnly} onClose={closeTask} update={doc.update} onMove={moveTask} onOpenDoc={onOpenDoc} />
        )}
      </div>

      {!docked && <TaskDialog b={b} id={editTask} readOnly={readOnly} onClose={closeTask} update={doc.update} onMove={moveTask} onOpenDoc={onOpenDoc} />}
      <MilestoneDialog
        b={b}
        id={editMs}
        onClose={() => setEditMs(null)}
        update={doc.update}
        onDeleted={id => {
          if (filter === id) setFilter('');
        }}
      />
      <ImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        b={b}
        filter={filter}
        onAdd={items => {
          doc.update(d => {
            for (const it of items) d.tasks.push(newTask(it.text, 'todo', { ms: it.ms, src: { sec: it.sec, text: it.text } }));
          });
          toast.success(`${items.length} görev eklendi. Bitirdiğinde belgede de işaretlenecek.`);
        }}
      />
    </SelCtx.Provider>
  );
}

function Loading() {
  return (
    <div className="grid h-full place-items-center text-sm text-muted-foreground">
      <span className="animate-pulse">Yükleniyor…</span>
    </div>
  );
}

function Stats({ b }: { b: Board }) {
  const w = week(b),
    diff = w.done.length - w.donePrev.length;
  const np = w.next ? msProgress(b, w.next.id) : null,
    nd = w.next ? daysUntil(w.next.due) : 0;
  const tiles = [
    {
      icon: CheckCircle2,
      num: w.done.length,
      label: 'Bu hafta biten',
      sub: `Geçen hafta ${w.donePrev.length}`,
      trend: diff,
      tone: w.done.length ? 'text-success-fg' : '',
    },
    {
      icon: TrendingUp,
      num: w.added.length,
      label: 'Bu hafta eklenen',
      sub: `${b.tasks.filter(t => t.col === 'doing').length} görev şu an yapılıyor`,
      tone: '',
    },
    {
      icon: CalendarClock,
      num: w.late.length,
      label: 'Geciken',
      sub: w.late.length ? 'Bitiş tarihi geçmiş' : 'Geciken görev yok',
      tone: w.late.length ? 'text-destructive-fg' : '',
    },
  ];
  return (
    <section aria-label="Bu hafta" className="surface grid grid-cols-2 divide-foreground/[.07] sm:grid-cols-4 lg:divide-x">
      {tiles.map(t => (
        <div key={t.label} className="grid min-w-0 content-center gap-0.5 px-3.5 py-2" title={t.sub}>
          <span className="flex items-center gap-1.5 truncate text-[11.5px] text-muted-foreground">
            <t.icon className="size-3.5 shrink-0" />
            {t.label}
          </span>
          <span className="flex items-baseline gap-2">
            <b className={cn('text-[15px] font-semibold leading-tight tabular-nums', t.tone)}>{t.num}</b>
            {t.trend ? (
              <span className={cn('text-[11.5px] tabular-nums', t.trend > 0 ? 'text-success-fg' : 'text-muted-foreground')}>
                {t.trend > 0 ? '▲' : '▼'} {Math.abs(t.trend)}
              </span>
            ) : null}
            <span className="truncate text-[11.5px] text-muted-foreground">{t.sub}</span>
          </span>
        </div>
      ))}
      <div className="grid min-w-0 content-center gap-0.5 px-3.5 py-2">
        <span className="flex items-center gap-1.5 truncate text-[11.5px] text-muted-foreground">
          <Target className="size-3.5 shrink-0" />
          Sıradaki hedef{w.next ? `: ${w.next.title}` : ''}
        </span>
        <span className="flex items-center gap-2">
          <b className="shrink-0 text-[15px] font-semibold leading-tight tabular-nums">{w.next ? (nd === 0 ? 'Bugün' : `${nd} gün`) : '—'}</b>
          {np ? (
            <>
              <Progress value={np.pct} label="Sıradaki hedefin ilerlemesi" />
              <span className="shrink-0 text-[11.5px] tabular-nums text-muted-foreground">%{np.pct}</span>
            </>
          ) : (
            <span className="truncate text-[11.5px] text-muted-foreground">Kilometre taşlarına tarih ver</span>
          )}
        </span>
      </div>
    </section>
  );
}

/** Yeni hâl (?evo=1): tahtanın üstündeki haftalık sayılar durum çubuğuna taşınır. */
function WeekStatus({ b }: { b: Board }) {
  const w = week(b);
  const np = w.next ? msProgress(b, w.next.id) : null,
    nd = w.next ? daysUntil(w.next.due) : 0;
  return (
    <>
      <StatusItem>
        Bu hafta {w.done.length} bitti · {w.added.length} eklendi
      </StatusItem>
      {w.late.length > 0 && <StatusItem tone="bad">{w.late.length} geciken</StatusItem>}
      {w.next && np && (
        <StatusItem>
          Sıradaki: {w.next.title || 'Adsız'} · {nd === 0 ? 'bugün' : `${nd} gün`} · %{np.pct}
        </StatusItem>
      )}
    </>
  );
}

function Milestones({
  b,
  filter,
  setFilter,
  readOnly,
  onEdit,
  onAdd,
}: {
  b: Board;
  filter: string;
  setFilter: (v: string) => void;
  readOnly: boolean;
  onEdit: (id: string) => void;
  onAdd: () => void;
}) {
  const td = todayIso();
  const { evo } = useMotionPrefs();
  /** Yeni hâlde "tarihsiz" her taşta yazılmaz; ilk tarihsiz taşta bir kez "Tarih ver" önerilir. */
  const askDate = evo && !readOnly ? b.milestones.find(m => !m.due)?.id : undefined;
  return (
    <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 scrollbar-thin sm:mx-0 sm:px-0" role="group" aria-label="Kilometre taşları">
      <button
        type="button"
        onClick={() => setFilter('')}
        aria-pressed={!filter}
        className={cn(
          'flex h-[46px] shrink-0 flex-col justify-center gap-0.5 rounded-[8px] px-3 text-left transition-colors',
          !filter ? 'bg-primary/[.12] text-foreground evodark:bg-primary/[.22]' : 'surface hover:bg-foreground/[.04]',
        )}
      >
        <span className="text-[13px] font-semibold">Tüm görevler</span>
        <span className={cn('text-[11.5px]', !filter ? 'text-secondary-foreground' : 'text-muted-foreground')}>
          {b.milestones.length} taş · {b.tasks.length} görev
        </span>
      </button>
      {b.milestones.map(m => {
        const p = msProgress(b, m.id),
          d = m.due ? daysUntil(m.due) : null,
          on = filter === m.id;
        const late = m.due && m.due < td && p.d < p.n;
        if (evo)
          return (
            <EvoMilestone
              key={m.id}
              m={m}
              p={p}
              days={d}
              late={!!late}
              on={on}
              ask={askDate === m.id}
              readOnly={readOnly}
              setFilter={setFilter}
              onEdit={onEdit}
            />
          );
        return (
          <div
            key={m.id}
            className={cn(
              'group relative w-48 shrink-0 rounded-[8px] transition-colors',
              on ? 'bg-primary/[.12] evodark:bg-primary/[.22]' : 'surface hover:bg-foreground/[.04]',
            )}
          >
            <button
              type="button"
              onClick={() => setFilter(on ? '' : m.id)}
              aria-pressed={on}
              className="grid h-[46px] w-full content-center gap-1 px-3 text-left"
            >
              <span className="flex items-baseline gap-1.5 pr-5">
                <span className={cn('truncate text-[13px] font-semibold', on && 'text-foreground')}>{m.title || 'Adsız'}</span>
                <span className={cn('ml-auto shrink-0 text-[11.5px] tabular-nums text-muted-foreground', late && 'font-semibold text-destructive-fg')}>
                  {m.due ? (d! > 0 ? `${d} gün` : d === 0 ? 'bugün' : `${-d!} gün geçti`) : 'tarihsiz'}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <Progress value={p.pct} tone={p.n && p.d === p.n ? 'success' : 'primary'} label={`${m.title} ilerlemesi`} className="h-1" />
                <span className="shrink-0 text-[11.5px] tabular-nums text-muted-foreground">
                  {p.d}/{p.n}
                </span>
              </span>
            </button>
            {!readOnly && (
              <Tip label="Düzenle">
                <button
                  type="button"
                  onClick={() => onEdit(m.id)}
                  aria-label={`${m.title} düzenle`}
                  className="absolute right-1 top-1 rounded-[5px] p-1 text-muted-foreground opacity-0 transition hover:bg-foreground/[.07] hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 coarse:opacity-60"
                >
                  <Pencil className="size-3" />
                </button>
              </Tip>
            )}
          </div>
        );
      })}
      {!readOnly && (
        <button
          type="button"
          onClick={onAdd}
          className="flex h-[46px] shrink-0 items-center gap-1.5 rounded-[8px] border border-dashed border-foreground/15 px-3 text-[12.5px] font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
        >
          <Plus className="size-3.5" />
          Kilometre taşı
        </button>
      )}
    </div>
  );
}

/**
 * Yeni hâl (?evo=1) taş kartı. Süzme düğmesi yalnız başlığı sarar ve `after:inset-0` ile tüm kartı kaplar
 * (düğme içinde düğme olmasın diye); "Tarih ver" ve kalem aynı flex satırında durur, hizası hesapla değil akışla gelir.
 */
function EvoMilestone({
  m,
  p,
  days,
  late,
  on,
  ask,
  readOnly,
  setFilter,
  onEdit,
}: {
  m: Board['milestones'][number];
  p: ReturnType<typeof msProgress>;
  days: number | null;
  late: boolean;
  on: boolean;
  ask: boolean;
  readOnly: boolean;
  setFilter: (v: string) => void;
  onEdit: (id: string) => void;
}) {
  const name = m.title || 'Adsız';
  const meta = `ms-${m.id}-meta`;
  return (
    <div
      className={cn(
        'group relative grid h-[46px] w-48 shrink-0 content-center gap-1 rounded-[8px] px-3 transition-colors',
        on ? 'bg-primary/[.12] evodark:bg-primary/[.22]' : 'surface hover:bg-foreground/[.04]',
      )}
    >
      <span className="flex min-w-0 items-baseline gap-1.5">
        <button
          type="button"
          onClick={() => setFilter(on ? '' : m.id)}
          aria-pressed={on}
          aria-describedby={meta}
          className={cn(
            'mr-auto min-w-0 truncate text-left text-[13px] font-semibold focus-visible:outline-none',
            'after:absolute after:inset-0 after:rounded-[8px] focus-visible:after:ring-2 focus-visible:after:ring-ring',
            on && 'text-foreground',
          )}
        >
          {name}
        </button>
        {m.due && days !== null && (
          <span className={cn('shrink-0 text-[11.5px] tabular-nums text-muted-foreground', late && 'font-semibold text-destructive-fg')}>
            {days > 0 ? `${days} gün` : days === 0 ? 'bugün' : `${-days} gün geçti`}
          </span>
        )}
        {ask && (
          <button
            type="button"
            onClick={() => onEdit(m.id)}
            aria-label={`${name} için tarih ver`}
            className="relative z-10 shrink-0 rounded-[5px] px-1 text-[11.5px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Tarih ver
          </button>
        )}
        {!readOnly && (
          <Tip label="Düzenle">
            <button
              type="button"
              onClick={() => onEdit(m.id)}
              aria-label={`${m.title} düzenle`}
              className="relative z-10 -mr-2 shrink-0 self-center rounded-[5px] p-1 text-muted-foreground opacity-0 transition hover:bg-foreground/[.07] hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 coarse:opacity-60"
            >
              <Pencil className="size-3" />
            </button>
          </Tip>
        )}
      </span>
      <span id={meta} className="flex items-center gap-2">
        {p.n ? (
          <>
            <Progress value={p.pct} tone={p.d === p.n ? 'success' : 'primary'} label={`${m.title} ilerlemesi`} className="h-1" />
            <span className="shrink-0 text-[11.5px] tabular-nums text-muted-foreground">
              {p.d}/{p.n}
            </span>
          </>
        ) : (
          <span className="text-[11.5px] text-muted-foreground">boş</span>
        )}
      </span>
    </div>
  );
}

type Lists = Record<Col, string[]>;
type Upd = (fn: (d: Board) => void, touched?: string) => void;
function Kanban({
  b,
  filter,
  f,
  readOnly,
  onOpen,
  onMove,
  onAdd,
  onReorder,
  onDelete,
  update,
}: {
  b: Board;
  filter: string;
  f: Filters;
  readOnly: boolean;
  onOpen: (id: string) => void;
  onMove: (t: Task, c: Col, at?: { x: number; y: number }) => void;
  onAdd: (title: string, c: Col) => void;
  onReorder: (ids: string[], moved?: { task: Task; to: Col }) => void;
  onDelete: (id: string) => void;
  update: Upd;
}) {
  const visible = useMemo(() => b.tasks.filter(t => !t.scope && matches(t, f, filter)), [b, filter, f]);
  /** Görünen her kart aynı taştaysa taş etiketi bilgi taşımaz (yeni hâlde gizlenir). */
  const oneMs = visible.length > 0 && visible.every(t => t.ms === visible[0].ms);
  const fromData = (): Lists => ({
    todo: visible.filter(t => t.col === 'todo').map(t => t.id),
    doing: visible.filter(t => t.col === 'doing').map(t => t.id),
    done: visible.filter(t => t.col === 'done').map(t => t.id),
  });
  const [lists, setLists] = useState<Lists>(fromData);
  const [active, setActive] = useState<string | null>(null);
  const startCol = useRef<Col | null>(null);
  useEffect(() => {
    if (!active) setLists(fromData());
  }, [visible, active]); // eslint-disable-line
  const byId = useMemo(() => new Map(b.tasks.map(t => [t.id, t])), [b]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    // Boşluk tuşu kartı tutar/bırakır; Enter kartı açar
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] } }),
  );
  const colOf = (id: string): Col | null =>
    COLS.map(c => c[0]).includes(id as Col) ? (id as Col) : (Object.keys(lists) as Col[]).find(c => lists[c].includes(id)) || null;

  const onStart = (e: DragStartEvent) => {
    setActive(String(e.active.id));
    startCol.current = colOf(String(e.active.id));
  };
  const onOver = (e: DragOverEvent) => {
    const a = String(e.active.id),
      o = e.over ? String(e.over.id) : null;
    if (!o) return;
    const from = colOf(a),
      to = colOf(o);
    if (!from || !to || from === to) return;
    setLists(l => {
      const src = l[from].filter(x => x !== a);
      const dst = [...l[to]];
      const i = dst.indexOf(o);
      dst.splice(i < 0 ? dst.length : i, 0, a);
      return { ...l, [from]: src, [to]: dst };
    });
  };
  const onEnd = (e: DragEndEvent) => {
    const a = String(e.active.id),
      o = e.over ? String(e.over.id) : null;
    setActive(null);
    if (!o || readOnly) {
      setLists(fromData());
      return;
    }
    const col = colOf(a)!;
    let next = lists;
    const oi = lists[col].indexOf(o),
      ai = lists[col].indexOf(a);
    if (oi >= 0 && ai >= 0 && oi !== ai) next = { ...lists, [col]: arrayMove(lists[col], ai, oi) };
    setLists(next);
    const t = byId.get(a)!;
    const order = [...next.todo, ...next.doing, ...next.done];
    if (startCol.current !== col) onReorder(order, { task: t, to: col });
    else onReorder(order);
  };

  const activeTask = active ? byId.get(active) : null;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onStart}
      onDragOver={onOver}
      onDragEnd={onEnd}
      onDragCancel={() => {
        setActive(null);
        setLists(fromData());
      }}
    >
      <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 scrollbar-thin sm:mx-0 sm:grid sm:snap-none sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:min-h-0 lg:flex-1 lg:gap-2 lg:pb-0">
        {COLS.map(([c, name]) => (
          <Column
            key={c}
            col={c}
            name={name}
            ids={lists[c]}
            byId={byId}
            b={b}
            filter={filter}
            oneMs={oneMs}
            readOnly={readOnly}
            onOpen={onOpen}
            onMove={onMove}
            onAdd={onAdd}
            onDelete={onDelete}
            update={update}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }}>
        {activeTask ? <TaskCard t={activeTask} b={b} filter={filter} oneMs={oneMs} overlay /> : null}
      </DragOverlay>
    </DndContext>
  );
}

function Column({
  col,
  name,
  ids,
  byId,
  b,
  filter,
  oneMs,
  readOnly,
  onOpen,
  onMove,
  onAdd,
  onDelete,
  update,
}: {
  col: Col;
  name: string;
  ids: string[];
  byId: Map<string, Task>;
  b: Board;
  filter: string;
  oneMs: boolean;
  readOnly: boolean;
  onOpen: (id: string) => void;
  onMove: (t: Task, c: Col) => void;
  onAdd: (title: string, c: Col) => void;
  onDelete: (id: string) => void;
  update: Upd;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: col });
  const [text, setText] = useState('');
  return (
    <section
      ref={setNodeRef}
      aria-label={name}
      className={cn(
        'flex w-[85%] shrink-0 snap-start flex-col rounded-[10px] bg-foreground/[.04] transition-colors duration-300 dark:bg-white/[.045] sm:w-auto lg:min-h-0 lg:rounded-[10px]',
        isOver && 'bg-primary/[.1] dark:bg-primary/[.16]',
      )}
    >
      <header className="flex h-9 shrink-0 items-center gap-2 px-3">
        <span className={cn('size-2 rounded-full', COL_TONE[col])} />
        <h2 className="text-[13px] font-semibold">{name}</h2>
        <span className="ml-auto text-[12.5px] font-medium tabular-nums text-secondary-foreground">{ids.length}</span>
      </header>
      <SortableContext id={col} items={ids} strategy={verticalListSortingStrategy}>
        <div className="flex min-h-[90px] flex-1 flex-col gap-1.5 px-2 pb-2 lg:min-h-0 lg:overflow-y-auto lg:scrollbar-thin">
          <AnimatePresence initial={false}>
            {ids.map(id => {
              const t = byId.get(id);
              return t ? (
                <Sortable
                  key={id}
                  t={t}
                  b={b}
                  filter={filter}
                  oneMs={oneMs}
                  readOnly={readOnly}
                  onOpen={onOpen}
                  onMove={onMove}
                  onDelete={onDelete}
                  update={update}
                />
              ) : null;
            })}
          </AnimatePresence>
          {!ids.length && (
            <p className="rounded-[8px] border border-dashed border-foreground/15 px-3 py-5 text-center text-xs text-muted-foreground">
              {col === 'done' ? 'Bitirdiğin görevleri buraya sürükle.' : 'Henüz görev yok.'}
            </p>
          )}
        </div>
      </SortableContext>
      {!readOnly && (
        <form
          className="shrink-0 px-2 pb-2"
          onSubmit={e => {
            e.preventDefault();
            if (text.trim()) {
              onAdd(text.trim(), col);
              setText('');
            }
          }}
        >
          <Input
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="+ Görev ekle"
            aria-label={`${name} sütununa görev ekle`}
            maxLength={300}
            className="border-dashed bg-transparent focus-visible:border-solid focus-visible:bg-card"
            onKeyDown={e => {
              if (e.key === 'Escape') {
                setText('');
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
        </form>
      )}
    </section>
  );
}

function Sortable(p: {
  t: Task;
  b: Board;
  filter: string;
  oneMs: boolean;
  readOnly: boolean;
  onOpen: (id: string) => void;
  onMove: (t: Task, c: Col) => void;
  onDelete: (id: string) => void;
  update: Upd;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: p.t.id, disabled: p.readOnly });
  return (
    <m.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.16 }}
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      // Kartın içinde düğmeler var: düğme içinde düğme olmasın diye sarmalayıcı "grup" (klavyeyle sürükleme ve Enter yine çalışır)
      role="group"
      aria-label={p.t.title || 'Adsız görev'}
      aria-roledescription="sürüklenebilir görev"
      onKeyDown={e => {
        listeners?.onKeyDown?.(e as any);
        if (e.key === 'Enter' && !e.defaultPrevented) p.onOpen(p.t.id);
      }}
      className={cn('rounded-[8px] focus-visible:ring-2 focus-visible:ring-ring', isDragging && 'opacity-40')}
    >
      <TaskCard {...p} />
    </m.div>
  );
}

function TaskCard({
  t,
  b,
  filter,
  oneMs,
  overlay,
  readOnly,
  onOpen,
  onMove,
  onDelete,
  update,
}: {
  t: Task;
  b: Board;
  filter: string;
  oneMs?: boolean;
  overlay?: boolean;
  readOnly?: boolean;
  onOpen?: (id: string) => void;
  onMove?: (t: Task, c: Col) => void;
  onDelete?: (id: string) => void;
  update?: Upd;
}) {
  const m = b.milestones.find(x => x.id === t.ms),
    late = t.col !== 'done' && t.due && t.due < todayIso();
  const blocked = isBlocked(b, t),
    subs = t.subs || [],
    sd = subs.filter(s => s.done).length;
  const set = (fn: (x: Task) => void) =>
    update?.(d => {
      const x = d.tasks.find(y => y.id === t.id);
      if (x) fn(x);
    }, t.id);
  const todayN = b.tasks.filter(x => x.today === todayIso() && x.col !== 'done' && active(x)).length;
  const selId = useContext(SelCtx);
  const { evo } = useMotionPrefs();
  const urgent = evo && t.prio === 2;
  /** Yeni hâlde taş etiketi, tahta tek taşa süzülüyken ya da görünen her kart aynı taştayken gizlenir. */
  const showMs = !!m && !filter && !(evo && oneMs);
  const meta = urgent || showMs || t.due || t.src || t.notes.trim() || t.disc || t.size || t.kind === 'bug' || blocked || subs.length || t.today === todayIso();
  return (
    <div
      onClick={() => onOpen?.(t.id)}
      data-task={t.id}
      className={cn(
        'group relative grid cursor-grab select-none gap-1.5 rounded-[8px] bg-card p-3 pr-8 shadow-card transition-shadow hover:shadow-soft dark:bg-white/[.07] active:cursor-grabbing lg:transition-none lg:rounded-[8px] lg:px-2.5 lg:py-2 lg:shadow-[0_0_0_0.5px_hsl(var(--foreground)/.1),0_1px_2px_hsl(var(--shadow)/.06)]',
        !evo && (t.prio === 2 || blocked) && 'before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r before:bg-destructive',
        selId === t.id && 'ring-2 ring-primary',
        blocked && 'bg-destructive/[.03]',
        overlay && 'rotate-[1.5deg] shadow-lift',
      )}
    >
      <div
        className={cn(
          'text-[13px] font-medium leading-snug',
          t.col === 'done' && 'text-muted-foreground line-through',
          t.prio === 0 && 'text-muted-foreground',
        )}
      >
        {t.title || 'Adsız görev'}
      </div>
      {meta ? (
        <div className="flex flex-wrap items-center gap-1">
          {evo && blocked && <BlockedTag b={b} t={t} />}
          {urgent && (
            <Badge tone="danger">
              <PhFlag weight="fill" className="size-3" />
              Öncelikli
            </Badge>
          )}
          <BugTag t={t} />
          <DiscTag d={t.disc} />
          <SizePill s={t.size} />
          {t.today === todayIso() && t.col !== 'done' && (
            <Badge tone="warning">
              <PhSun weight="fill" className="size-3" />
              Bugün
            </Badge>
          )}
          {showMs && <Badge tone={evo ? 'muted' : 'default'}>{m!.title || 'Adsız'}</Badge>}
          {t.due && (
            <Badge tone={late ? 'danger' : 'muted'}>
              <CalendarClock className="size-3" />
              {late ? 'Gecikti · ' : ''}
              {fmtDay(t.due)}
            </Badge>
          )}
          {t.src && (
            <Badge tone="muted">
              <FileText className="size-3" />
              Belge
            </Badge>
          )}
          {t.notes.trim() && (
            <Badge tone="muted">
              <StickyNote className="size-3" />
              Not
            </Badge>
          )}
          {!evo && blocked && <BlockedTag b={b} t={t} />}
        </div>
      ) : null}
      {subs.length > 0 && (
        <div className="flex items-center gap-2" aria-label={`Alt görevler ${sd}/${subs.length}`}>
          <Progress value={(sd / subs.length) * 100} tone={sd === subs.length ? 'success' : 'primary'} className="h-1" />
          <span className="shrink-0 text-[11.5px] tabular-nums text-muted-foreground">
            {sd}/{subs.length}
          </span>
        </div>
      )}
      {!overlay && !readOnly && onMove && (
        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              onClick={e => e.stopPropagation()}
              onPointerDown={e => e.stopPropagation()}
              aria-label="Görev menüsü"
              className="absolute right-1.5 top-1.5 rounded-md p-1 text-muted-foreground opacity-0 transition hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
            >
              <MoreHorizontal className="size-4" />
            </button>
          </MenuTrigger>
          <MenuContent onClick={e => e.stopPropagation()}>
            <MenuItem onSelect={() => onOpen?.(t.id)}>
              <Pencil />
              Düzenle
            </MenuItem>
            {t.col !== 'done' && (
              <MenuItem
                onSelect={() => {
                  startFocus(t.id, t.title || 'Adsız görev', 25);
                  if (t.col === 'todo') onMove(t, 'doing');
                }}
              >
                <PhPlay weight="fill" />
                25 dk odaklan
              </MenuItem>
            )}
            {t.col !== 'done' &&
              (t.today === todayIso() ? (
                <MenuItem
                  onSelect={() =>
                    set(x => {
                      delete x.today;
                    })
                  }
                >
                  <PhToday />
                  Bugünden çıkar
                </MenuItem>
              ) : (
                <MenuItem
                  disabled={todayN >= TODAY_MAX}
                  onSelect={() =>
                    set(x => {
                      x.today = todayIso();
                    })
                  }
                >
                  <PhToday />
                  Bugüne ekle{todayN >= TODAY_MAX ? ' (dolu)' : ''}
                </MenuItem>
              ))}
            <MenuSeparator />
            <MenuLabel>Taşı</MenuLabel>
            {COLS.map(([c, n]) => (
              <MenuItem key={c} disabled={t.col === c} onSelect={() => onMove(t, c)}>
                <span className={cn('ml-1 size-2 rounded-full', COL_TONE[c])} />
                {n}
              </MenuItem>
            ))}
            <MenuSeparator />
            <MenuItem
              onSelect={() => {
                set(x => {
                  x.scope = 'later';
                  delete x.today;
                });
                toast.success('Sonraya bırakıldı. Kapsam görünümünden geri alabilirsin.');
              }}
            >
              <PhLater />
              Sonraya at
            </MenuItem>
            <MenuItem
              onSelect={() => {
                set(x => {
                  x.scope = 'cut';
                  delete x.today;
                });
                toast.success('Kesildi. Kapsam görünümünden geri alabilirsin.');
              }}
            >
              <PhCut />
              Kes
            </MenuItem>
            <MenuItem danger onSelect={() => onDelete?.(t.id)}>
              <Trash2 />
              Görevi sil
            </MenuItem>
          </MenuContent>
        </Menu>
      )}
    </div>
  );
}

function MilestoneDialog({
  b,
  id,
  onClose,
  update,
  onDeleted,
}: {
  b: Board;
  id: string | null;
  onClose: () => void;
  update: (fn: (d: Board) => void) => void;
  onDeleted: (id: string) => void;
}) {
  const m = id ? b.milestones.find(x => x.id === id) : null;
  const k = m ? b.milestones.indexOf(m) : -1;
  const [confirm, setConfirm] = useState(false);
  useEffect(() => setConfirm(false), [id]);
  const set = (fn: (x: { title: string; due: string }) => void) => {
    if (m)
      update(d => {
        const x = d.milestones.find(y => y.id === m.id);
        if (x) fn(x);
      });
  };
  const move = (dlt: number) =>
    update(d => {
      const j = k + dlt;
      if (j < 0 || j >= d.milestones.length) return;
      [d.milestones[k], d.milestones[j]] = [d.milestones[j], d.milestones[k]];
    });
  const p = m ? msProgress(b, m.id) : null;
  return (
    <Dialog
      open={!!m}
      onOpenChange={o => {
        if (!o) onClose();
      }}
    >
      {m && p && (
        <DialogContent title="Kilometre taşı" description={`${p.d}/${p.n} görev bitti (%${p.pct})`}>
          <div className="grid gap-5">
            <Field label="Ad">
              <Input
                autoFocus
                value={m.title}
                maxLength={80}
                onChange={e =>
                  set(x => {
                    x.title = e.target.value;
                  })
                }
                onFocus={e => e.target.select()}
              />
            </Field>
            <Field label="Hedef tarih">
              <DatePicker
                value={m.due}
                aria-label="Hedef tarih"
                onChange={v =>
                  set(x => {
                    x.due = isDate(v) ? v : '';
                  })
                }
              />
            </Field>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={k <= 0} onClick={() => move(-1)}>
                <ArrowLeft />
                Sola
              </Button>
              <Button variant="outline" size="sm" disabled={k >= b.milestones.length - 1} onClick={() => move(1)}>
                Sağa
                <ArrowRight />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Silince görevler silinmez, sadece bu kilometre taşından çıkar.</p>
            <div className="flex justify-end">
              {confirm ? (
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>
                    Vazgeç
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => {
                      update(d => {
                        d.milestones = d.milestones.filter(x => x.id !== m.id);
                        for (const t of d.tasks) if (t.ms === m.id) t.ms = '';
                      });
                      onDeleted(m.id);
                      onClose();
                      toast.success('Kilometre taşı silindi. Görevleri duruyor.');
                    }}
                  >
                    <Trash2 />
                    Evet, sil
                  </Button>
                </div>
              ) : (
                <Button variant="ghost" size="sm" className="text-destructive-fg hover:text-destructive-fg" onClick={() => setConfirm(true)}>
                  <Trash2 />
                  Kilometre taşını sil
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}

function ImportDialog({
  open,
  onClose,
  b,
  filter,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  b: Board;
  filter: string;
  onAdd: (items: { sec: string; text: string; ms: string }[]) => void;
}) {
  const [gdd, setGdd] = useState<Gdd | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [ms, setMs] = useState(filter);
  useEffect(() => {
    if (!open) return;
    setGdd(null);
    setMs(filter);
    api<{ data: unknown; title: string }>('doc_load', { query: { doc: 1 } })
      .then(r => {
        const d = gddClean(r.data) || gddTemplate(r.title);
        setGdd(d);
        const have = new Set(b.tasks.filter(t => t.src).map(t => t.src!.sec + '\u0000' + t.src!.text.trim()));
        const all = new Set<string>();
        for (const s of d.sections) for (const it of openItems(s)) if (!have.has(s.id + '\u0000' + it)) all.add(s.id + '\u0000' + it);
        setPicked(all);
      })
      .catch(e => toast.error(e.message));
  }, [open]); // eslint-disable-line
  const have = new Set(b.tasks.filter(t => t.src).map(t => t.src!.sec + '\u0000' + t.src!.text.trim()));
  const groups = gdd ? gdd.sections.map(s => [s, openItems(s)] as const).filter(([, it]) => it.length) : [];
  return (
    <Dialog
      open={open}
      onOpenChange={o => {
        if (!o) onClose();
      }}
    >
      <DialogContent
        title="Belgeden görev çıkar"
        description="Oyun tasarım belgesindeki işaretlenmemiş “- [ ]” maddeleri. Bir görev bitince belgede de işaretlenir."
      >
        {!gdd ? (
          <p className="animate-pulse text-sm text-muted-foreground">Yükleniyor…</p>
        ) : !groups.length ? (
          <p className="text-sm text-muted-foreground">
            Belgede işaretlenmemiş madde yok. Belgede “- [ ] …” diye yazdığın açık sorular ve görevler burada listelenir.
          </p>
        ) : (
          <div className="grid gap-5">
            <Field label="Kilometre taşı">
              <NativeSelect value={ms} onChange={e => setMs(e.target.value)}>
                <option value="">Yok</option>
                {b.milestones.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.title || 'Adsız'}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            {groups.map(([s, items]) => (
              <div key={s.id} className="grid gap-1">
                <div className="text-xs font-semibold text-muted-foreground">{s.title || 'Adsız bölüm'}</div>
                {items.map(it => {
                  const key = s.id + '\u0000' + it,
                    dup = have.has(key);
                  return (
                    <label
                      key={key}
                      className={cn(
                        'flex cursor-pointer items-start gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-muted',
                        dup && 'cursor-default text-muted-foreground hover:bg-transparent',
                      )}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 accent-[hsl(var(--primary))]"
                        disabled={dup}
                        checked={!dup && picked.has(key)}
                        onChange={e =>
                          setPicked(p => {
                            const n = new Set(p);
                            if (e.target.checked) n.add(key);
                            else n.delete(key);
                            return n;
                          })
                        }
                      />
                      <span className="flex-1">{it}</span>
                      {dup && <Badge tone="muted">zaten var</Badge>}
                    </label>
                  );
                })}
              </div>
            ))}
            <Button
              disabled={!picked.size}
              onClick={() => {
                onAdd(
                  [...picked].map(k => {
                    const [sec, text] = k.split('\u0000');
                    return { sec, text, ms };
                  }),
                );
                onClose();
              }}
            >
              <Plus />
              {picked.size} görevi ekle
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
