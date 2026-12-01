/*
 * Masaüstü çalışma alanı parçaları: süzgeç rayı, içerik yüzeyi ve inceleme paneli (inspector).
 * Geniş ekranda inceleme paneli içeriğin sağına yerleşir; dar ekranda ve telefonda sağdan açılan çekmeceye dönüşür.
 */
import * as React from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePill } from '@/lib/usePill';
import { Pill } from '@/components/ui/pill';
import { SEG_ITEM, SEG_THUMB, SEG_TRACK } from '@/components/ui/segment';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { CaretDown } from '@phosphor-icons/react';
import { useMedia } from '@/components/shell';

/** İnceleme panelinin yerleşik durduğu en dar pencere. */
const DOCK = '(min-width: 1280px)';

export function Inspector({
  open,
  onClose,
  title,
  label,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  /** Panelin üst satırı (küçük üst bilgi + başlık); çekmecede başlık olarak da okunur. */
  title: string;
  label?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const docked = useMedia(DOCK);
  if (!open) return null;
  if (!docked)
    return (
      <Dialog open onOpenChange={o => !o && onClose()}>
        <DialogContent title={title} description={typeof label === 'string' ? label : undefined} className="max-w-[400px]">
          <div className="grid gap-3">{children}</div>
          {footer && <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-foreground/[.07] pt-3">{footer}</div>}
        </DialogContent>
      </Dialog>
    );
  return (
    <aside
      aria-label={title}
      className="surface flex w-[320px] shrink-0 flex-col overflow-hidden animate-fade-in"
      onKeyDown={e => {
        if (e.key === 'Escape' && !e.defaultPrevented) onClose();
      }}
    >
      <div className="flex items-start gap-2 border-b border-foreground/[.07] px-3.5 pb-2.5 pt-2.5">
        <div className="grid min-w-0 flex-1 gap-0.5">
          {label && <div className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">{label}</div>}
          <h2 className="truncate text-[15px] font-semibold tracking-[-0.02em]">{title}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Paneli kapat"
          className="grid size-6 shrink-0 place-items-center rounded-[6px] text-muted-foreground hover:bg-foreground/[.07] hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">{children}</div>
      {footer && <div className="flex flex-wrap items-center gap-1.5 border-t border-foreground/[.07] px-3.5 py-2.5">{footer}</div>}
    </aside>
  );
}

/** İnceleme panelinde başlıklı bölüm. */
export function InspectorSection({
  title,
  children,
  className,
  action,
}: {
  title?: string;
  children: React.ReactNode;
  className?: string;
  action?: React.ReactNode;
}) {
  return (
    <section className={cn('grid gap-1.5 border-b border-foreground/[.06] px-3.5 py-2.5 last:border-0 max-lg:border-0 max-lg:px-0', className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-2">
          {title && <h3 className="text-[11.5px] font-semibold text-muted-foreground">{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Etiket–değer listesi (inceleme paneli). */
export function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-2 gap-y-1.5 text-[12.5px]">
      {rows.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

/** Süzgeç rayının bölüm başlığı ve satırları. */
export function RailGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-px px-1.5 pb-1">
      <h3 className="px-2 pb-1 pt-2.5 text-[11.5px] font-semibold text-muted-foreground">{title}</h3>
      {children}
    </div>
  );
}
export function RailItem({
  active,
  onClick,
  children,
  count,
  title,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  count?: number;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={title}
      className={cn(
        'flex h-[26px] min-w-0 items-center gap-1.5 rounded-[6px] px-2 text-left text-[13px] focus-visible:ring-2 focus-visible:ring-ring/50',
        active ? 'bg-primary/[.12] font-semibold text-accent-foreground' : 'text-foreground hover:bg-foreground/[.05] dark:hover:bg-white/[.06]',
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">{children}</span>
      {count != null && <span className={cn('shrink-0 text-[11.5px] tabular-nums', active ? 'text-accent-foreground' : 'text-muted-foreground')}>{count}</span>}
    </button>
  );
}

/** Görünüm sekmeleri: simgeli, kompakt bölmeli seçici (Görevler, Tasarım belgesi). Dokunmatikte büyür. */
export function ViewTabs<T extends string>({
  value,
  onChange,
  items,
  label,
  className,
  extra,
  compact,
}: {
  value: T;
  onChange: (v: T) => void;
  items: readonly (readonly [T, string, React.ElementType])[];
  label: string;
  className?: string;
  /** Sekme adının yanında küçük ek (sayaç gibi) */
  extra?: Partial<Record<T, React.ReactNode>>;
  /** Araç çubuğunda dar yer: seçili olmayan sekmeler yalnız simge (ad ipucunda ve ekran okuyucuda) */
  compact?: boolean;
}) {
  // Dar yerde (araç çubuğu): etkin sekme + ilk iki komşu adıyla, kalanlar "Diğer" menüsünde (impeccable eleştirisi #4)
  const others = items.filter(i => i[0] !== value).slice(0, 2);
  const shown = compact ? items.filter(i => i[0] === value || others.includes(i)) : items;
  const rest = compact ? items.filter(i => !shown.includes(i)) : [];
  const [ref, pill, ready, rect] = usePill<HTMLDivElement>(`${value}|${items.length}|${shown.length}`);
  return (
    <nav aria-label={label} className={cn('-mx-4 flex shrink-0 overflow-x-auto px-4 scrollbar-none sm:mx-0 sm:px-0', className)}>
      <div
        ref={ref}
        className={cn('relative flex gap-px rounded-[8px] bg-foreground/[.06] p-[2px] dark:bg-white/[.07] coarse:rounded-full coarse:p-1', SEG_TRACK)}
      >
        <Pill rect={rect} style={pill} ready={ready} evoOnly className="pointer-events-none absolute left-0 top-0" legacy="" evoClassName={SEG_THUMB} />
        {shown.map(([v, name, I]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            data-on={value === v}
            onClick={() => onChange(v)}
            className={cn(
              'relative inline-flex h-6 shrink-0 items-center gap-1.5 rounded-[6px] px-2.5 text-[12.5px] font-medium transition-colors coarse:h-9 coarse:rounded-full coarse:px-3.5 coarse:text-[13px]',
              value === v
                ? 'bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/.12)] evo:bg-transparent evo:font-semibold evo:shadow-none'
                : 'text-secondary-foreground hover:text-foreground',
              SEG_ITEM,
            )}
          >
            <I weight={value === v ? 'fill' : 'regular'} className="size-3.5 coarse:size-4" />
            {name}
            {extra?.[v]}
          </button>
        ))}
        {rest.length > 0 && (
          <Menu>
            <MenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  'relative inline-flex h-6 shrink-0 items-center gap-1 rounded-[6px] px-2.5 text-[12.5px] font-medium text-secondary-foreground hover:text-foreground',
                  SEG_ITEM,
                )}
              >
                Diğer
                <CaretDown weight="bold" className="size-3" />
              </button>
            </MenuTrigger>
            <MenuContent align="end">
              {rest.map(([v, name, I]) => (
                <MenuItem key={v} onSelect={() => onChange(v)}>
                  <I />
                  {name}
                  {extra?.[v] && <span className="ml-auto">{extra[v]}</span>}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
        )}
      </div>
    </nav>
  );
}

/** Gösterge şeridi: kartlar yerine tek yüzeyde ince bölmeler (Finans, Görevler). */
export function MetricStrip({ children, label, className }: { children: React.ReactNode; label: string; className?: string }) {
  return (
    <section aria-label={label} className={cn('surface grid shrink-0 grid-cols-2 divide-foreground/[.07] sm:grid-cols-4 lg:flex lg:divide-x', className)}>
      {children}
    </section>
  );
}
export function Metric({
  label,
  value,
  hint,
  tone,
  icon: I,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: string;
  icon?: React.ElementType;
}) {
  return (
    <div className="grid min-w-0 content-center gap-0.5 px-3.5 py-2 lg:flex-1" title={hint}>
      <span className="flex items-center gap-1.5 truncate text-[11.5px] text-muted-foreground">
        {I && <I className="size-3.5 shrink-0" />}
        {label}
      </span>
      <span className="flex min-w-0 items-baseline gap-2">
        <b className={cn('truncate text-[15px] font-semibold leading-tight tracking-[-0.02em] tabular-nums', tone)}>{value}</b>
        {hint && <span className="hidden truncate text-[11.5px] text-muted-foreground xl:inline">{hint}</span>}
      </span>
    </div>
  );
}
