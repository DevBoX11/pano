/*
 * Zaman çizelgesi: kilometre taşları ve bitiş tarihi olan görevler Frappe Gantt ile yatay şeritte.
 * Çizelge salt okunurdur; bir şeride tıklamak görevi (ya da kilometre taşını) açar. Tarihler görev penceresinden değişir.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDot } from '@phosphor-icons/react';
import { active, isBlocked, msProgress, type Board, type Task } from '@/lib/tasks';
import { cn, todayIso } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/misc';
import { matches, type Filters } from './parts';
import './gantt.css';

type Mode = 'Day' | 'Week' | 'Month';
type GTask = { id: string; name: string; start: string; end: string; progress: number; custom_class?: string; dependencies?: string };
type GanttApi = { refresh: (t: GTask[]) => void; change_view_mode: (m: Mode) => void; scroll_current: () => void };

/** Frappe Gantt şerit adını innerHTML ile yazar: görev başlıkları her zaman kaçışlanır. */
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const day = (iso: string) => (iso || '').slice(0, 10);
const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
/** Gantt kimlikleri sınıf adına da yazılır: yalnızca harf, rakam, tire. */
const gid = (id: string) => 'g' + id.replace(/[^\w-]/g, '_');

export function TimelineView({
  b,
  f,
  ms,
  sel,
  onOpen,
  onEditMs,
}: {
  b: Board;
  f: Filters;
  ms: string;
  sel: string | null;
  onOpen: (id: string) => void;
  onEditMs: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<GanttApi | null>(null);
  const [mode, setMode] = useState<Mode>('Week');
  const [err, setErr] = useState('');
  const handlers = useRef({ onOpen, onEditMs });
  handlers.current = { onOpen, onEditMs };

  const { rows, undated } = useMemo(() => {
    const td = todayIso();
    const list = b.tasks.filter(t => active(t) && matches(t, f, ms));
    const dated = list.filter(t => t.due);
    const back = new Map<string, string>();
    const rows: GTask[] = [];
    const mss = b.milestones.filter(m => m.due && (!ms || m.id === ms)).sort((a, c) => a.due.localeCompare(c.due));
    let prev = '';
    const taskRow = (t: Task): GTask => {
      const end = t.col === 'done' && t.doneAt ? day(t.doneAt) : t.due;
      let start = day(t.created) || end;
      if (start > end) start = addDays(end, -1);
      const subs = t.subs || [];
      const late = t.col !== 'done' && t.due < td;
      const id = gid(t.id);
      back.set(id, t.id);
      const dep = t.blocked?.by && dated.some(x => x.id === t.blocked!.by) ? gid(t.blocked.by) : '';
      return {
        id,
        name: esc((isBlocked(b, t) ? '⛔ ' : '') + (t.title || 'Adsız görev')),
        start,
        end,
        progress: t.col === 'done' ? 100 : subs.length ? Math.round((subs.filter(s => s.done).length / subs.length) * 100) : t.col === 'doing' ? 30 : 0,
        custom_class: t.col === 'done' ? 'gt-done' : late ? 'gt-late' : t.id === sel ? 'gt-sel' : undefined,
        dependencies: dep || undefined,
      };
    };
    for (const m of mss) {
      const own = dated.filter(t => t.ms === m.id).sort((a, c) => a.due.localeCompare(c.due));
      const first = own.reduce((s, t) => (day(t.created) && day(t.created) < s ? day(t.created) : s), prev || addDays(m.due, -14));
      const id = gid('ms-' + m.id);
      back.set(id, 'ms:' + m.id);
      rows.push({
        id,
        name: esc('◆ ' + (m.title || 'Adsız')),
        start: first < m.due ? first : addDays(m.due, -1),
        end: m.due,
        progress: msProgress(b, m.id).pct,
        custom_class: 'gt-ms',
      });
      rows.push(...own.map(taskRow));
      prev = m.due;
    }
    const known = new Set(mss.map(m => m.id));
    rows.push(
      ...dated
        .filter(t => !known.has(t.ms))
        .sort((a, c) => a.due.localeCompare(c.due))
        .map(taskRow),
    );
    (rows as GTask[] & { back?: Map<string, string> }).back = back;
    return { rows, undated: list.length - dated.length };
  }, [b, f, ms, sel]);

  useEffect(() => {
    if (!rows.length) {
      api.current = null;
      return;
    }
    if (!box.current) return;
    const back = (rows as GTask[] & { back?: Map<string, string> }).back!;
    if (api.current) {
      api.current.refresh(rows);
      return;
    }
    let dead = false;
    import('frappe-gantt')
      .then(({ default: Gantt }) => {
        if (dead || !box.current) return;
        box.current.textContent = '';
        api.current = new Gantt(box.current, rows, {
          view_mode: mode,
          language: 'tr',
          readonly: true,
          popup: false,
          today_button: false,
          view_mode_select: false,
          bar_height: 22,
          padding: 14,
          upper_header_height: 30,
          lower_header_height: 24,
          infinite_padding: false,
          container_height: 'auto',
          on_click: (t: GTask) => {
            const id = back.get(t.id);
            if (!id) return;
            if (id.startsWith('ms:')) handlers.current.onEditMs(id.slice(3));
            else handlers.current.onOpen(id);
          },
        }) as unknown as GanttApi;
      })
      .catch(e => setErr(e?.message || 'Zaman çizelgesi yüklenemedi.'));
    return () => {
      dead = true;
    };
  }, [rows]); // eslint-disable-line

  useEffect(() => {
    api.current?.change_view_mode(mode);
  }, [mode]);
  useEffect(
    () => () => {
      api.current = null;
    },
    [],
  );

  return (
    <section aria-label="Zaman çizelgesi" className="surface flex min-h-[320px] min-w-0 flex-col overflow-hidden lg:min-h-0 lg:flex-1">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-foreground/[.06] px-3 py-1.5">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            ['Day', 'Gün'],
            ['Week', 'Hafta'],
            ['Month', 'Ay'],
          ]}
        />
        <Button variant="ghost" size="sm" onClick={() => api.current?.scroll_current()}>
          <CalendarDot />
          Bugün
        </Button>
        <span className="ml-auto text-[12.5px] text-muted-foreground">
          {rows.length ? 'Şeride tıkla: görevi aç' : ''}
          {undated > 0 && (
            <>
              {rows.length ? ' · ' : ''}
              {undated} görevin bitiş tarihi yok
            </>
          )}
        </span>
      </div>
      {err ? (
        <p className="p-6 text-[13px] text-destructive-fg">{err}</p>
      ) : rows.length ? (
        <div ref={box} className={cn('mgb-gantt min-h-0 flex-1 overflow-auto scrollbar-thin')} />
      ) : (
        <div className="grid flex-1 place-items-center p-8 text-center text-[13px] text-muted-foreground">
          <p>
            Çizelgede gösterilecek tarih yok.
            <br />
            Görevlere ve kilometre taşlarına bitiş tarihi verince burada şerit olarak görünür.
          </p>
        </div>
      )}
    </section>
  );
}
