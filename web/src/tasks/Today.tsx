import { useState } from 'react';
import { CalendarCheck, Check, Confetti, Lightning, Play, Plus, Sparkle, Sun, X } from '@phosphor-icons/react';
import { active, isBlocked, lastWeek, suggestions, TODAY_MAX, weekStart, type Board, type Col, type Task } from '@/lib/tasks';
import { cn, isoDay, lsGet, lsSet, todayIso } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { BlockedTag, BugTag, DiscTag, SizePill } from './parts';
import { celebrateOn, setCelebrate } from './celebrate';
import { startFocus, useFocusRun } from './focus';
import { fmtMins } from './TaskDialog';

type Upd = (fn: (d: Board) => void, touched?: string) => void;
const longDay = new Intl.DateTimeFormat('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });

export function TodayView({
  b,
  update,
  readOnly,
  onOpen,
  onMove,
}: {
  b: Board;
  update: Upd;
  readOnly: boolean;
  onOpen: (id: string) => void;
  onMove: (t: Task, c: Col, at?: { x: number; y: number }) => void;
}) {
  const td = todayIso();
  const run = useFocusRun();
  const [party, setParty] = useState(celebrateOn);
  const mine = b.tasks.filter(t => t.today === td && active(t));
  const open = mine.filter(t => t.col !== 'done'),
    done = mine.filter(t => t.col === 'done');
  const left = b.tasks.filter(t => t.today && t.today < td && t.col !== 'done' && active(t));
  const ideas = suggestions(b, td, 6);
  const full = open.length >= TODAY_MAX;
  const pick = (t: Task) =>
    update(d => {
      const x = d.tasks.find(y => y.id === t.id);
      if (x) x.today = td;
    }, t.id);
  const drop = (t: Task) =>
    update(d => {
      const x = d.tasks.find(y => y.id === t.id);
      if (x) delete x.today;
    }, t.id);

  // Pazartesi: geçen haftanın kartı (kapatılınca o hafta bir daha çıkmaz)
  const wk = isoDay(weekStart());
  const [weekShown, setWeekShown] = useState(() => new Date().getDay() === 1 && lsGet('moganbox-week-card') !== wk);
  const lw = lastWeek(b);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
      <div className="grid gap-4">
        {weekShown && (lw.count > 0 || lw.min > 0) && (
          <Card className="relative overflow-hidden p-5">
            <div className="pointer-events-none absolute -right-8 -top-10 size-40 rounded-full bg-primary/[.08]" aria-hidden />
            <button
              type="button"
              aria-label="Kapat"
              onClick={() => {
                lsSet('moganbox-week-card', wk);
                setWeekShown(false);
              }}
              className="absolute right-3 top-3 rounded-full p-1.5 text-muted-foreground hover:bg-muted"
            >
              <X className="size-4" />
            </button>
            <div className="flex items-center gap-2 text-[13px] font-semibold text-primary">
              <Sparkle weight="fill" />
              Geçen hafta
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3">
              <Stat n={String(lw.count)} l="görev bitti" />
              <Stat n={String(lw.pts)} l="puan" />
              <Stat n={lw.min ? fmtMins(lw.min) : '—'} l="odak" />
            </div>
            {lw.top && (
              <p className="mt-3 text-[13.5px] text-muted-foreground">
                En çok <b className="text-foreground">{lw.top}</b> üzerinde çalıştın. Bu hafta neye odaklanacağına karar ver ve ilk üç işini seç.
              </p>
            )}
          </Card>
        )}

        {!readOnly && left.length > 0 && (
          <Card className="grid gap-2 p-4">
            <div className="text-[13.5px] font-semibold">Dünden kalanlar</div>
            {left.map(t => (
              <div key={t.id} className="flex items-center gap-2 rounded-[12px] bg-foreground/[.04] px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-[14px]">{t.title || 'Adsız görev'}</span>
                <Button size="sm" variant="secondary" disabled={full} onClick={() => pick(t)}>
                  Devam
                </Button>
                <Button size="sm" variant="ghost" onClick={() => drop(t)}>
                  Bırak
                </Button>
              </div>
            ))}
          </Card>
        )}

        <Card className="p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-[13px] bg-warning/[.15] text-warning">
              <Sun weight="fill" className="size-6" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[20px] font-semibold tracking-[-0.02em]">Bugün</h2>
              <p className="text-[13.5px] capitalize text-muted-foreground">{longDay.format(new Date())}</p>
            </div>
            <div className="text-right">
              <div className="text-[22px] font-semibold tabular-nums leading-none">
                {done.length}
                <span className="text-muted-foreground">/{mine.length || TODAY_MAX}</span>
              </div>
              <div className="text-[12px] text-muted-foreground">tamam</div>
            </div>
          </div>
          <div className="mt-5 grid gap-2.5">
            {open.map(t => (
              <TodayRow key={t.id} t={t} b={b} readOnly={readOnly} running={run?.task === t.id} onOpen={onOpen} onMove={onMove} onDrop={() => drop(t)} />
            ))}
            {!readOnly &&
              Array.from({ length: Math.max(0, TODAY_MAX - open.length) }, (_, i) => (
                <div
                  key={'e' + i}
                  className="flex h-[60px] items-center gap-3 rounded-[10px] border-2 border-dashed border-foreground/[.09] px-4 text-[13.5px] text-muted-foreground"
                >
                  <Plus className="size-4" />
                  {i === 0 && !open.length ? 'Bugün yapacağın ilk işi sağdaki önerilerden seç' : 'Boş yer'}
                </div>
              ))}
            {done.map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => onOpen(t.id)}
                className="flex items-center gap-3 rounded-[10px] px-4 py-2.5 text-left text-[14px] text-muted-foreground hover:bg-foreground/[.03]"
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-success text-success-foreground">
                  <Check weight="bold" className="size-3.5" />
                </span>
                <span className="truncate line-through">{t.title}</span>
              </button>
            ))}
          </div>
          {mine.length > 0 && !open.length && (
            <p className="mt-4 flex items-center gap-2 text-[14px] font-medium text-success">
              <Confetti weight="fill" className="size-5" />
              Bugünün işleri bitti. İstersen bir tane daha seç, istersen dinlen.
            </p>
          )}
        </Card>
      </div>

      {!readOnly && (
        <Card className="p-5">
          <div className="flex items-center gap-2">
            <Lightning weight="fill" className="size-4 text-primary" />
            <h3 className="text-[15px] font-semibold">Bugün için öneriler</h3>
          </div>
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            Yarım kalanlar, acil hatalar, yüksek öncelik ve tarihi yaklaşanlar önce. Engelli işler gelmez.
          </p>
          <div className="mt-3 grid gap-1.5">
            {ideas.map(t => (
              <div key={t.id} className="group flex items-center gap-2 rounded-[8px] px-2.5 py-2 hover:bg-foreground/[.04]">
                <button type="button" onClick={() => onOpen(t.id)} className="grid min-w-0 flex-1 gap-1 text-left">
                  <span className="truncate text-[14px] font-medium">{t.title || 'Adsız görev'}</span>
                  <span className="flex flex-wrap items-center gap-1">
                    <BugTag t={t} />
                    <DiscTag d={t.disc} />
                    <SizePill s={t.size} />
                    {t.col === 'doing' && <span className="text-[11.5px] text-primary">yapılıyor</span>}
                    {t.due && <span className="text-[11.5px] text-muted-foreground">{t.due}</span>}
                  </span>
                </button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={full}
                  title={full ? 'Bugün zaten 3 iş var. Birini çıkar ya da bitir.' : undefined}
                  onClick={() => pick(t)}
                >
                  <CalendarCheck />
                  Ekle
                </Button>
              </div>
            ))}
            {!ideas.length && <p className="py-6 text-center text-[13px] text-muted-foreground">Önerilecek iş yok.</p>}
          </div>
          <label className="mt-4 flex cursor-pointer items-center gap-2 border-t border-foreground/[.06] pt-3 text-[12.5px] text-muted-foreground">
            <input
              type="checkbox"
              className="accent-[hsl(var(--primary))]"
              checked={party}
              onChange={e => {
                setCelebrate(e.target.checked);
                setParty(e.target.checked);
              }}
            />
            Görev bitince küçük kutlama göster
          </label>
        </Card>
      )}
    </div>
  );
}

function Stat({ n, l }: { n: string; l: string }) {
  return (
    <div>
      <div className="text-[24px] font-semibold leading-none tracking-[-0.02em] tabular-nums">{n}</div>
      <div className="mt-1 text-[12px] text-muted-foreground">{l}</div>
    </div>
  );
}

function TodayRow({
  t,
  b,
  readOnly,
  running,
  onOpen,
  onMove,
  onDrop,
}: {
  t: Task;
  b: Board;
  readOnly: boolean;
  running: boolean;
  onOpen: (id: string) => void;
  onMove: (t: Task, c: Col, at?: { x: number; y: number }) => void;
  onDrop: () => void;
}) {
  const subs = t.subs || [],
    sd = subs.filter(s => s.done).length;
  return (
    <div
      data-today={t.id}
      className={cn(
        'group flex items-center gap-3 rounded-[10px] bg-foreground/[.035] px-3.5 py-3 dark:bg-white/[.05]',
        running && 'ring-2 ring-primary/50',
        isBlocked(b, t) && 'opacity-70',
      )}
    >
      <button
        type="button"
        disabled={readOnly}
        aria-label={`${t.title} bitti`}
        onClick={e => {
          const r = e.currentTarget.getBoundingClientRect();
          onMove(t, 'done', { x: r.left + r.width / 2, y: r.top });
        }}
        className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-foreground/20 text-transparent transition-colors hover:border-success hover:bg-success/10 hover:text-success"
      >
        <Check weight="bold" className="size-4" />
      </button>
      <button type="button" onClick={() => onOpen(t.id)} className="grid min-w-0 flex-1 gap-1 text-left">
        <span className="truncate text-[15px] font-medium">{t.title || 'Adsız görev'}</span>
        <span className="flex flex-wrap items-center gap-1">
          <BugTag t={t} />
          <DiscTag d={t.disc} />
          <SizePill s={t.size} />
          <BlockedTag b={b} t={t} />
          {subs.length > 0 && (
            <span className="text-[11.5px] tabular-nums text-muted-foreground">
              {sd}/{subs.length}
            </span>
          )}
          {t.spent ? <span className="text-[11.5px] text-muted-foreground">· {fmtMins(t.spent)}</span> : null}
        </span>
      </button>
      {!readOnly && (
        <>
          <Button
            size="sm"
            variant={running ? 'soft' : 'secondary'}
            disabled={running}
            onClick={() => {
              startFocus(t.id, t.title || 'Adsız görev', 25);
              if (t.col === 'todo') onMove(t, 'doing');
            }}
          >
            <Play weight="fill" />
            {running ? 'Odakta' : '25 dk'}
          </Button>
          <button
            type="button"
            onClick={onDrop}
            aria-label="Bugünden çıkar"
            className="rounded-full p-1.5 text-muted-foreground opacity-0 hover:bg-muted group-hover:opacity-100 [@media(hover:none)]:opacity-100"
          >
            <X className="size-4" />
          </button>
        </>
      )}
    </div>
  );
}
