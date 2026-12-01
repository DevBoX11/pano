/* Pano kartlarındaki görev rozetleri: görev tahtasının özeti burada tutulur, kartlar abone olur. */
import { useSyncExternalStore } from 'react';
import { CheckCircle, CircleDashed, CircleHalf, Lock, Scissors, ClockClockwise } from '@phosphor-icons/react';
import { isBlocked, type Board } from '@/lib/tasks';

export type LinkState = 'todo' | 'doing' | 'done' | 'blocked' | 'cut' | 'later';
type Snap = { tasks: Map<string, { state: LinkState; title: string }>; frames: Map<string, { d: number; n: number }> };
let snap: Snap = { tasks: new Map(), frames: new Map() };
const subs = new Set<() => void>();
const sub = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

export function setTaskBoard(b: Board | null) {
  const tasks = new Map<string, { state: LinkState; title: string }>();
  for (const t of b?.tasks || []) {
    const state: LinkState = t.scope === 'cut' ? 'cut' : t.scope === 'later' ? 'later' : t.col === 'done' ? 'done' : isBlocked(b!, t) ? 'blocked' : t.col;
    tasks.set(t.id, { state, title: t.title });
  }
  snap = { ...snap, tasks };
  subs.forEach(f => f());
}
export function setFrameProgress(frames: Map<string, { d: number; n: number }>) {
  snap = { ...snap, frames };
  subs.forEach(f => f());
}
export const linkState = (id: string) => snap.tasks.get(id);

const LOOK: Record<LinkState, [string, React.ElementType, string]> = {
  todo: ['Yapılacak', CircleDashed, 'is-todo'],
  doing: ['Yapılıyor', CircleHalf, 'is-doing'],
  done: ['Bitti', CheckCircle, 'is-done'],
  blocked: ['Engellendi', Lock, 'is-blocked'],
  cut: ['Kesildi', Scissors, 'is-cut'],
  later: ['Sonraya', ClockClockwise, 'is-later'],
};

/** Kartın köşesindeki görev rozeti. Tıklayınca görev açılır. */
export function TaskBadge({ id }: { id: string }) {
  const s = useSyncExternalStore(sub, () => snap.tasks.get(id));
  if (!s) return null;
  const [name, Icon, cls] = LOOK[s.state];
  return (
    <button type="button" className={`bd-task ${cls}`} data-task-open={id} title={`Görev: ${s.title} · ${name}`} aria-label={`Görev: ${name}. Aç`}>
      <Icon size={12} weight={s.state === 'done' || s.state === 'blocked' ? 'fill' : 'bold'} />
      {name}
    </button>
  );
}

/** Çerçeve başlığının yanında: içindeki görevli kartların ilerlemesi. */
export function FrameTasks({ id }: { id: string }) {
  const p = useSyncExternalStore(sub, () => snap.frames.get(id));
  if (!p || !p.n) return null;
  return (
    <span className={`bd-frame-tasks${p.d === p.n ? ' is-done' : ''}`}>
      {p.d}/{p.n} bitti
    </span>
  );
}

export function openTask(id: string) {
  try {
    sessionStorage.setItem('moganbox-open-task', id);
  } catch {
    /* yok */
  }
  location.hash = '#/gorevler';
}
