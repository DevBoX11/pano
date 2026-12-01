/* Görev ekranlarının ortak parçaları: disiplin etiketi, boyut, hata rozeti, filtre çubuğu. */
import { Bug, Funnel, Lock, MagnifyingGlass, Warning, X } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { useMotionPrefs } from '@/lib/motion';
import { chip as evoChip, SEARCH } from '@/components/ui/filter';
import { Menu, MenuContent, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger, Tip } from '@/components/ui/menu';
import { active, discOf, DISCS, isBlocked, isBug, SIZES, sevOf, type Board, type Disc, type Size, type Task } from '@/lib/tasks';

export function DiscTag({ d, className }: { d?: Disc; className?: string }) {
  const { evo } = useMotionPrefs();
  const x = discOf(d);
  if (!x) return null;
  // Yeni hâl: dolu renkli hap yerine yalnız renk noktası + sakin metin (kartta tek vurgulu öğe kalsın)
  if (evo)
    return (
      <span className={cn('inline-flex h-5 items-center gap-1 text-[11.5px] font-medium text-muted-foreground', className)}>
        <span className="size-1.5 shrink-0 rounded-full" style={{ background: `hsl(${x[2]} 65% 52%)` }} aria-hidden />
        {x[1]}
      </span>
    );
  return (
    <span
      className={cn('inline-flex h-5 items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold', className)}
      style={{ background: `hsl(${x[2]} 70% 55% / .14)`, color: `hsl(${x[2]} 60% var(--disc-l, 30%))` }}
    >
      <span className="size-1.5 rounded-full" style={{ background: `hsl(${x[2]} 65% 52%)` }} />
      {x[1]}
    </span>
  );
}

export function SizePill({ s, className }: { s?: Size; className?: string }) {
  const { evo } = useMotionPrefs();
  if (!s) return null;
  const hint = SIZES.find(x => x[0] === s)?.[2];
  // Yeni hâl: nötr; "M" tek başına anlamsız, adı ve süresi ipucu + ekran okuyucu metninde
  if (evo) {
    const label = `Boyut: ${s}${hint ? ` (${hint})` : ''}`;
    return (
      <Tip label={label} side="top">
        <span
          className={cn(
            'relative inline-grid h-5 min-w-[22px] place-items-center rounded-md bg-foreground/[.06] px-1 text-[11.5px] font-semibold tabular-nums text-muted-foreground',
            className,
          )}
        >
          <span aria-hidden>{s}</span>
          <span className="sr-only">{label}</span>
        </span>
      </Tip>
    );
  }
  return (
    <span
      title={hint}
      className={cn(
        'inline-grid h-5 min-w-[22px] place-items-center rounded-md px-1 text-[11.5px] font-bold tabular-nums',
        s === 'XL' ? 'bg-destructive/[.12] text-destructive-fg' : 'bg-foreground/[.07] text-secondary-foreground',
        className,
      )}
    >
      {s}
    </span>
  );
}

export function BugTag({ t }: { t: Task }) {
  if (!isBug(t)) return null;
  const s = sevOf(t.bug?.sev);
  return (
    <span title={s?.[1]} className="inline-flex h-5 items-center gap-1 rounded-full bg-destructive/[.1] px-2 text-[11.5px] font-semibold text-destructive-fg">
      <Bug weight="fill" className="size-3" />
      {s?.[2]} Hata
    </span>
  );
}

export function BlockedTag({ b, t }: { b: Board; t: Task }) {
  const { evo } = useMotionPrefs();
  if (!isBlocked(b, t)) return null;
  const by = t.blocked?.by ? b.tasks.find(x => x.id === t.blocked!.by) : null;
  return (
    <span className="inline-flex h-5 max-w-full items-center gap-1 truncate rounded-full bg-destructive/[.1] px-2 text-[11.5px] font-semibold text-destructive-fg">
      {evo ? <Warning weight="fill" className="size-3 shrink-0" /> : <Lock weight="fill" className="size-3 shrink-0" />}
      <span className="truncate">{by ? `Bekliyor: ${by.title}` : t.blocked?.note || 'Engellendi'}</span>
    </span>
  );
}

/* ---- filtre ---- */
export type Filters = { q: string; disc: Disc | ''; size: Size | ''; kind: '' | 'bug' | 'task' };
export const NO_FILTER: Filters = { q: '', disc: '', size: '', kind: '' };
const filterOn = (f: Filters) => !!(f.q || f.disc || f.size || f.kind);
export function matches(t: Task, f: Filters, ms = '') {
  if (ms && t.ms !== ms) return false;
  if (f.disc && t.disc !== f.disc) return false;
  if (f.size && t.size !== f.size) return false;
  if (f.kind === 'bug' && !isBug(t)) return false;
  if (f.kind === 'task' && isBug(t)) return false;
  if (f.q) {
    const q = f.q.toLocaleLowerCase('tr');
    if (!`${t.title} ${t.notes}`.toLocaleLowerCase('tr').includes(q)) return false;
  }
  return true;
}

const chip =
  'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[7px] px-2.5 text-[12.5px] font-medium transition-colors coarse:h-9 coarse:rounded-full coarse:px-3';
export function FilterBar({ f, set, b }: { f: Filters; set: (f: Filters) => void; b: Board }) {
  const { evo } = useMotionPrefs();
  const bugs = b.tasks.filter(t => active(t) && isBug(t) && t.col !== 'done').length;
  if (evo) return <EvoFilterBar f={f} set={set} bugs={bugs} />;
  return (
    <div
      className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 scrollbar-thin sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
      role="toolbar"
      aria-label="Görev filtresi"
    >
      <label className={cn(chip, 'w-44 bg-foreground/[.06] focus-within:ring-2 focus-within:ring-ring', SEARCH, 'evo:w-48 evo:px-3')}>
        <MagnifyingGlass className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          value={f.q}
          onChange={e => set({ ...f, q: e.target.value })}
          placeholder="Görevlerde ara"
          aria-label="Görevlerde ara"
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
        />
      </label>
      {DISCS.map(([id, name, h]) => (
        <button
          key={id}
          type="button"
          aria-pressed={f.disc === id}
          onClick={() => set({ ...f, disc: f.disc === id ? '' : id })}
          className={cn(chip, f.disc === id ? 'text-white' : 'bg-foreground/[.05] hover:bg-foreground/[.09]', evoChip(f.disc === id))}
          style={f.disc === id && !evo ? { background: `hsl(${h} 60% 48%)` } : undefined}
        >
          <span
            className="size-2 rounded-full"
            style={{ background: `hsl(${h} 65% 52%)`, boxShadow: f.disc === id && !evo ? '0 0 0 1.5px white' : undefined }}
          />
          {name}
        </button>
      ))}
      <span className="mx-1 h-5 w-px shrink-0 bg-foreground/10" />
      {SIZES.map(([s]) => (
        <button
          key={s}
          type="button"
          aria-pressed={f.size === s}
          aria-label={`Boyut ${s}`}
          onClick={() => set({ ...f, size: f.size === s ? '' : s })}
          className={cn(
            chip,
            'px-2 font-bold',
            f.size === s ? 'bg-foreground text-background' : 'bg-foreground/[.05] hover:bg-foreground/[.09]',
            evoChip(f.size === s),
            'evo:min-w-7 evo:px-2',
          )}
        >
          {s}
        </button>
      ))}
      <button
        type="button"
        aria-pressed={f.kind === 'bug'}
        onClick={() => set({ ...f, kind: f.kind === 'bug' ? '' : 'bug' })}
        className={cn(
          chip,
          f.kind === 'bug' ? 'bg-destructive text-destructive-foreground' : 'bg-foreground/[.05] hover:bg-foreground/[.09]',
          evoChip(f.kind === 'bug'),
        )}
      >
        <Bug weight="fill" className="size-3.5 evo:text-destructive" />
        Hatalar{bugs ? <span className="tabular-nums opacity-80">{bugs}</span> : null}
      </button>
      {filterOn(f) && (
        <button type="button" onClick={() => set(NO_FILTER)} className={cn(chip, 'text-muted-foreground hover:text-foreground', 'evo:rounded-full evo:px-2.5')}>
          <X className="size-3.5" />
          Temizle
        </button>
      )}
    </div>
  );
}

/* ---- süzgeç, yeni hâl (?evo=1): arama + tek "Süz" menüsü + Hatalar kısayolu + kaldırılabilir etkin süzgeçler ---- */
const KINDS: ['task' | 'bug', string][] = [
  ['task', 'Yalnız görevler'],
  ['bug', 'Yalnız hatalar'],
];
/** Menü açık kalır: birkaç süzgeç art arda seçilebilir. Seçili öğeye yeniden basmak onu kaldırır. */
const keepOpen = (fn: () => void) => (e: Event) => {
  e.preventDefault();
  fn();
};
function EvoFilterBar({ f, set, bugs }: { f: Filters; set: (f: Filters) => void; bugs: number }) {
  const n = (f.disc ? 1 : 0) + (f.size ? 1 : 0) + (f.kind ? 1 : 0);
  const disc = DISCS.find(x => x[0] === f.disc);
  const removable = 'gap-1 evo:pl-3 evo:pr-1.5';
  const x = <X weight="bold" className="size-3 text-muted-foreground" />;
  return (
    <div
      className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 scrollbar-thin sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
      role="toolbar"
      aria-label="Görev filtresi"
    >
      <label className={cn(chip, 'w-48 px-3 focus-within:ring-2 focus-within:ring-ring', SEARCH)}>
        <MagnifyingGlass className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          value={f.q}
          onChange={e => set({ ...f, q: e.target.value })}
          placeholder="Görevlerde ara"
          aria-label="Görevlerde ara"
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
        />
      </label>
      <Menu>
        <MenuTrigger asChild>
          <button type="button" aria-label={n ? `Süz, ${n} süzgeç etkin` : 'Süz'} className={cn(chip, evoChip(n > 0), 'evo:pl-2.5')}>
            <Funnel weight={n ? 'fill' : 'regular'} className="size-3.5" />
            Süz
            {n ? (
              <span className="grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[11.5px] font-semibold leading-none tabular-nums text-primary-foreground">
                {n}
              </span>
            ) : null}
          </button>
        </MenuTrigger>
        <MenuContent align="start" className="w-60">
          <MenuLabel>Disiplin</MenuLabel>
          <MenuRadioGroup value={f.disc}>
            {DISCS.map(([id, name, h]) => (
              <MenuRadioItem key={id} value={id} onSelect={keepOpen(() => set({ ...f, disc: f.disc === id ? '' : id }))}>
                <span className="size-2 shrink-0 rounded-full" style={{ background: `hsl(${h} 65% 52%)` }} />
                {name}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          <MenuSeparator />
          <MenuLabel>Boyut</MenuLabel>
          <MenuRadioGroup value={f.size}>
            {SIZES.map(([s, , hint]) => (
              <MenuRadioItem key={s} value={s} className="group" onSelect={keepOpen(() => set({ ...f, size: f.size === s ? '' : s }))}>
                <span className="w-5 font-semibold tabular-nums">{s}</span>
                <span className="flex-1 text-[11.5px] text-muted-foreground group-data-[highlighted]:text-primary-foreground/80">{hint}</span>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          <MenuSeparator />
          <MenuLabel>Tür</MenuLabel>
          <MenuRadioGroup value={f.kind}>
            {KINDS.map(([k, name]) => (
              <MenuRadioItem key={k} value={k} className="group" onSelect={keepOpen(() => set({ ...f, kind: f.kind === k ? '' : k }))}>
                {name}
                {k === 'bug' && bugs ? (
                  <span className="flex-1 text-right text-[11.5px] tabular-nums text-muted-foreground group-data-[highlighted]:text-primary-foreground/80">
                    {bugs} açık
                  </span>
                ) : null}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuContent>
      </Menu>
      <button
        type="button"
        aria-pressed={f.kind === 'bug'}
        onClick={() => set({ ...f, kind: f.kind === 'bug' ? '' : 'bug' })}
        className={cn(chip, evoChip(f.kind === 'bug'))}
      >
        <Bug weight="fill" className="size-3.5 text-destructive" />
        Hatalar{bugs ? <span className="tabular-nums opacity-80">{bugs}</span> : null}
      </button>
      {disc && (
        <button type="button" aria-label={`${disc[1]} süzgecini kaldır`} onClick={() => set({ ...f, disc: '' })} className={cn(chip, evoChip(true), removable)}>
          <span className="size-2 rounded-full" style={{ background: `hsl(${disc[2]} 65% 52%)` }} />
          {disc[1]}
          {x}
        </button>
      )}
      {f.size && (
        <button
          type="button"
          aria-label={`Boyut ${f.size} süzgecini kaldır`}
          onClick={() => set({ ...f, size: '' })}
          className={cn(chip, evoChip(true), removable)}
        >
          Boyut {f.size}
          {x}
        </button>
      )}
      {f.kind === 'task' && (
        <button
          type="button"
          aria-label="Yalnız görevler süzgecini kaldır"
          onClick={() => set({ ...f, kind: '' })}
          className={cn(chip, evoChip(true), removable)}
        >
          Yalnız görevler
          {x}
        </button>
      )}
      {filterOn(f) && (
        <button type="button" onClick={() => set(NO_FILTER)} className={cn(chip, 'rounded-full px-2.5 text-muted-foreground hover:text-foreground')}>
          Temizle
        </button>
      )}
    </div>
  );
}
