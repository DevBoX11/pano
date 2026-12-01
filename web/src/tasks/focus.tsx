/* Odak zamanlayıcısı: görevde ▶ ile başlar, sayfalar arasında köşede durur, bitince süreyi göreve yazar. */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { Pause, Play, Stop, Timer } from '@phosphor-icons/react';
import { cn, lsGet, lsSet, todayIso } from '@/lib/utils';
import { mutateTasks } from './ops';

type Run = { task: string; title: string; start: number; mins: number; pausedAt: number; paused: number };
const KEY = 'moganbox-focus',
  POS = 'moganbox-focus-pos';
export const FOCUS_CHOICES = [25, 45, 60];

const read = (): Run | null => {
  try {
    const r = JSON.parse(lsGet(KEY) || 'null');
    return r && typeof r.start === 'number' ? r : null;
  } catch {
    return null;
  }
};
let cur = read();
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());
const write = (r: Run | null) => {
  cur = r;
  if (r) lsSet(KEY, JSON.stringify(r));
  else {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* yok */
    }
  }
  emit();
};
// Başka sekmede başlatılan ya da durdurulan zamanlayıcı burada da görünsün
if (typeof window !== 'undefined')
  window.addEventListener('storage', e => {
    if (e.key === KEY) {
      cur = read();
      emit();
    }
  });

export function useFocusRun() {
  return useSyncExternalStore(
    f => {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
    () => cur,
  );
}

const elapsedMs = (r: Run, now = Date.now()) => (r.pausedAt || now) - r.start - r.paused;

export function startFocus(task: string, title: string, mins: number) {
  // Süren odak varsa geçen süresi kendi görevine yazılır, yenisi başlar
  if (cur) finish(false);
  write({ task, title, start: Date.now(), mins, pausedAt: 0, paused: 0 });
  try {
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  } catch {
    /* yok */
  }
  toast.success(`${mins} dakikalık odak başladı.`, { description: title });
}

function togglePause() {
  if (!cur) return;
  write(cur.pausedAt ? { ...cur, paused: cur.paused + (Date.now() - cur.pausedAt), pausedAt: 0 } : { ...cur, pausedAt: Date.now() });
}

/** Süreyi göreve ve odak kaydına yazar. Aynı oturum iki sekmede iki kez yazılmasın diye önce kayıt silinir. */
function finish(completed: boolean) {
  const r = read();
  if (!r) {
    write(null);
    return;
  }
  write(null);
  const min = completed ? r.mins : Math.floor(elapsedMs(r) / 60000);
  if (min < 1) return;
  mutateTasks(b => {
    const t = b.tasks.find(x => x.id === r.task);
    if (t) t.spent = (t.spent || 0) + min;
    b.focus = [...(b.focus || []), { d: todayIso(), task: r.task, min }].slice(-1500);
  }).catch(e => toast.error(e.message || 'Odak süresi kaydedilemedi.'));
  if (completed) {
    chime();
    try {
      if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible')
        new Notification('Odak tamam', { body: `${r.title} · ${min} dakika. 5 dakika mola?` });
    } catch {
      /* yok */
    }
    toast.success(`${min} dakika odak tamam. 5 dakika mola?`, { description: r.title, duration: 10000 });
  } else toast(`${min} dakika "${r.title}" görevine yazıldı.`);
}

/** Kısa, yumuşak iki notalı ses (dosya gerekmez). */
function chime() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    [
      [660, 0],
      [880, 0.18],
    ].forEach(([f, at]) => {
      const o = ctx.createOscillator(),
        g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      o.connect(g);
      g.connect(ctx.destination);
      const t = ctx.currentTime + at;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.start(t);
      o.stop(t + 1);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1500);
  } catch {
    /* ses yoksa sessiz */
  }
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Köşedeki sayaç. Sürüklenebilir; yeri hatırlanır. */
export function FocusTimer() {
  const r = useFocusRun();
  const [, tick] = useState(0);
  const [pos, setPos] = useState<{ r: number; b: number }>(() => {
    try {
      return JSON.parse(lsGet(POS) || '') || { r: 20, b: 20 };
    } catch {
      return { r: 20, b: 20 };
    }
  });
  const drag = useRef<{ x: number; y: number; r: number; b: number } | null>(null);
  useEffect(() => {
    if (!r) return;
    const t = window.setInterval(() => {
      tick(x => x + 1);
      const c = read();
      if (c && !c.pausedAt && elapsedMs(c) >= c.mins * 60000) finish(true);
    }, 1000);
    return () => window.clearInterval(t);
  }, [r]);
  if (!r) return null;
  const left = r.mins * 60000 - elapsedMs(r),
    pct = Math.min(1, elapsedMs(r) / (r.mins * 60000));
  const C = 2 * Math.PI * 17;
  return (
    <div
      role="timer"
      aria-label={`Odak: ${r.title}, ${mmss(left)} kaldı`}
      data-ui
      style={{ right: pos.r, bottom: pos.b }}
      className="lg lg-thick fixed z-[70] flex max-w-[calc(100vw-24px)] touch-none items-center gap-3 rounded-full py-1.5 pl-1.5 pr-2 shadow-lift max-lg:!bottom-[calc(env(safe-area-inset-bottom)+86px)]"
      onPointerDown={e => {
        if ((e.target as HTMLElement).closest('button')) return;
        drag.current = { x: e.clientX, y: e.clientY, r: pos.r, b: pos.b };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const d = drag.current;
        if (!d) return;
        setPos({ r: Math.max(8, Math.min(innerWidth - 120, d.r - (e.clientX - d.x))), b: Math.max(8, Math.min(innerHeight - 60, d.b - (e.clientY - d.y))) });
      }}
      onPointerUp={() => {
        if (drag.current) {
          drag.current = null;
          lsSet(POS, JSON.stringify(pos));
        }
      }}
    >
      <span className="relative grid size-10 shrink-0 place-items-center">
        <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeOpacity=".12" strokeWidth="3" />
          <circle
            cx="20"
            cy="20"
            r="17"
            fill="none"
            stroke="hsl(var(--primary))"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - pct)}
            className="transition-[stroke-dashoffset] duration-1000 ease-linear"
          />
        </svg>
        <Timer weight="fill" className={cn('size-4 text-primary', r.pausedAt && 'opacity-40')} />
      </span>
      <span className="grid min-w-0 cursor-grab">
        <span className="text-[17px] font-semibold leading-none tabular-nums tracking-[-0.02em]">{mmss(left)}</span>
        <span className="max-w-[160px] truncate text-[11.5px] text-muted-foreground">
          {r.pausedAt ? 'Duraklatıldı · ' : ''}
          {r.title}
        </span>
      </span>
      <button
        type="button"
        onClick={togglePause}
        aria-label={r.pausedAt ? 'Devam et' : 'Duraklat'}
        className="grid size-8 place-items-center rounded-full hover:bg-foreground/[.08]"
      >
        {r.pausedAt ? <Play weight="fill" className="size-4" /> : <Pause weight="fill" className="size-4" />}
      </button>
      <button
        type="button"
        onClick={() => finish(false)}
        aria-label="Bitir ve süreyi kaydet"
        title="Bitir ve süreyi kaydet"
        className="grid size-8 place-items-center rounded-full hover:bg-foreground/[.08]"
      >
        <Stop weight="fill" className="size-4" />
      </button>
    </div>
  );
}
