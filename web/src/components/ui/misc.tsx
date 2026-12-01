import * as React from 'react';
import { cn } from '@/lib/utils';
import { usePill } from '@/lib/usePill';
import { Pill } from './pill';
import { SEG_ITEM, SEG_THUMB, SEG_TRACK } from './segment';
import { TONE_BG, type Tone } from '@/components/icon-tile';

export type BadgeTone = 'default' | 'primary' | 'muted' | 'success' | 'warning' | 'danger' | 'info';
export function Badge({ className, tone = 'default', dot, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone; dot?: boolean }) {
  const tones: Record<BadgeTone, string> = {
    // Yeni tasarım koyu tema: rozetler zeminde kaybolmasın diye belirgin dolgu (AA kontrast)
    default: 'bg-accent text-accent-foreground evodark:bg-primary/[.2] evodark:text-accent-foreground',
    primary: 'bg-primary text-primary-foreground evo:bg-primary/[.13] evo:text-accent-foreground evodark:bg-primary/[.24]',
    muted: 'bg-muted text-muted-foreground evodark:bg-white/[.09] evodark:text-foreground/85',
    success: 'bg-success/[.12] text-success-fg evodark:bg-success/[.18]',
    warning: 'bg-warning/15 text-warning-fg evodark:bg-warning/[.18]',
    danger: 'bg-destructive/10 text-destructive-fg evodark:bg-destructive/[.2]',
    info: 'bg-info/10 text-info-fg evodark:bg-info/[.18]',
  };
  return (
    <span
      className={cn(
        'inline-flex h-[18px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-transparent px-1.5 text-[11.5px] font-semibold leading-none',
        tones[tone],
        className,
      )}
      {...props}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {props.children}
    </span>
  );
}

export function Progress({
  value,
  className,
  tone = 'primary',
  label = 'İlerleme',
}: {
  value: number;
  className?: string;
  tone?: 'primary' | 'success' | 'warning' | 'danger';
  label?: string;
}) {
  const bar = { primary: 'bg-primary', success: 'bg-success', warning: 'bg-warning', danger: 'bg-destructive' }[tone];
  return (
    <div
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-foreground/[.08] dark:bg-white/[.12]', className)}
      role="progressbar"
      aria-label={label}
      aria-valuetext={`%${Math.round(value)}`}
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className={cn('h-full rounded-full transition-[width] duration-500 ease-out', bar)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Kbd({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      className={cn(
        'rounded-md bg-foreground/[.07] px-1.5 py-0.5 font-sans text-[11.5px] font-medium text-secondary-foreground dark:bg-white/[.12]',
        className,
      )}
      {...props}
    />
  );
}

/* ---------- kartlar ---------- */
/**
 * Kart bir ayarlar satırının içine konduğunda (SettingsRow açılınca) kendi kutusunu ve başlığını çizmez:
 * satır zaten başlığı ve simgeyi gösterir, kart yalnızca içeriğini verir. Böylece aynı bileşen hem tek başına
 * kart olarak hem de Hesabım sayfasındaki gibi açılır kapanır listede kullanılabilir.
 */
export const EmbedCtx = React.createContext(false);
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const embed = React.useContext(EmbedCtx);
  return <div className={embed ? 'grid' : cn('ui-card', className)} {...props} />;
}
export function CardHeader({
  title,
  sub,
  icon: Icon,
  tone = 'primary',
  children,
  className,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ElementType;
  tone?: Tone;
  children?: React.ReactNode;
  className?: string;
}) {
  if (React.useContext(EmbedCtx)) {
    if (!sub && !children) return null;
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pb-4">
        {sub && <p className="min-w-0 flex-1 text-[13px] leading-snug text-muted-foreground">{sub}</p>}
        {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
      </div>
    );
  }
  return (
    <div className={cn('ui-card-header', className)}>
      <div className="flex min-w-0 items-center gap-2">
        {Icon && (
          <span
            className={cn(
              'grid size-6 shrink-0 place-items-center rounded-[6px] evo:size-8 evo:rounded-[8px] evo:shadow-[inset_0_.5px_0_rgb(255_255_255/.35)]',
              TONE_BG[tone],
              // Yeni tasarım: renk yalnız durum içindir; diğer tonlarda kutu nötr (docs/DESIGN.md)
              tone !== 'danger' && tone !== 'warning' && 'evo:bg-foreground/[.06] evo:text-secondary-foreground evo:shadow-none evodark:bg-white/[.08]',
            )}
          >
            <Icon className="size-3.5 evo:size-[18px]" weight="fill" />
          </span>
        )}
        {/* Yeni tasarım: başlık 15 px üstte, açıklama altında (impeccable eleştirisi #6) */}
        <div className="flex min-w-0 items-baseline gap-2 evo:flex-col evo:items-start evo:gap-0.5">
          <h3 className="ui-card-title truncate evo:text-[15px] evo:tracking-[-0.015em]">{title}</h3>
          {sub && <p className="truncate text-[12px] leading-snug text-muted-foreground evo:text-[12.5px]">{sub}</p>}
        </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const embed = React.useContext(EmbedCtx);
  return <div className={cn('ui-card-body', className, embed && '!p-0 !pb-4')} {...props} />;
}
export function CardFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const embed = React.useContext(EmbedCtx);
  return <div className={cn('ui-card-footer', className, embed && '!px-0 !pb-0 !pt-1')} {...props} />;
}

/** Bilgi / uyarı kutusu. */
export function Note({
  tone = 'info',
  icon: Icon,
  title,
  children,
  className,
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  icon?: React.ElementType;
  title?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  const t = {
    info: 'border-primary/20 bg-accent/60 text-accent-foreground',
    warning: 'border-warning/30 bg-warning/10 text-[hsl(38_90%_28%)] dark:text-warning',
    danger: 'border-destructive/25 bg-destructive/[.07] text-destructive',
    success: 'border-success/25 bg-success/[.07] text-success',
  }[tone];
  return (
    <div
      className={cn('flex gap-2.5 rounded-[8px] border-0 px-3 py-2 text-[12.5px] leading-relaxed', t, className)}
      role={tone === 'danger' ? 'alert' : undefined}
    >
      {Icon && <Icon className="mt-0.5 size-4 shrink-0" />}
      <div className="grid min-w-0 gap-0.5">
        {title && <b className="font-semibold evo:text-foreground">{title}</b>}
        <div className="text-foreground/80">{children}</div>
      </div>
    </div>
  );
}

/**
 * Boş durum. Yeni tasarımda (impeccable eleştirisi #10): çalışma alanının ortasında, 15 px başlık,
 * isteğe bağlı numaralı kurulum adımları (`steps`) ve tek tip eylem (`action`, birincil düğme).
 */
export function Empty({
  icon: Icon,
  title,
  children,
  className,
  steps,
  action,
}: {
  icon?: React.ElementType;
  title: string;
  children?: React.ReactNode;
  className?: string;
  steps?: string[];
  action?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        // Yeni tasarım: çalışma alanını doldurur ve dikeyde ortalanır (ikinci eleştiri turu #1)
        'grid place-items-center gap-1.5 px-6 py-8 text-center evo:min-h-[min(60vh,520px)] evo:content-center evo:gap-2 evo:py-10',
        className,
      )}
    >
      {Icon && (
        <span className="mb-1 grid size-9 place-items-center rounded-[9px] bg-secondary text-muted-foreground evo:size-12 evo:rounded-[14px] evo:bg-primary/[.1] evo:text-primary">
          <Icon className="size-5 evo:size-6" />
        </span>
      )}
      <b className="text-[13px] font-semibold evo:text-[15px] evo:tracking-[-0.015em]">{title}</b>
      {children && <div className="max-w-sm text-[13px] text-muted-foreground evo:max-w-[440px] evo:text-pretty">{children}</div>}
      {steps && steps.length > 0 && (
        <ol className="mt-2 grid max-w-sm gap-1.5 text-left text-[13px] evo:w-full evo:max-w-[440px] evo:gap-2">
          {steps.map((s, i) => (
            <li key={s} className="flex items-start gap-2.5">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-foreground/[.07] text-[11.5px] font-semibold tabular-nums text-secondary-foreground">
                {i + 1}
              </span>
              <span className="pt-px text-secondary-foreground evo:text-pretty">{s}</span>
            </li>
          ))}
        </ol>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-[8px] bg-foreground/[.07] dark:bg-white/[.08]', className)} />;
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return (
    <span
      className={cn('grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold uppercase', className)}
      style={{ background: `hsl(${hue} 70% 94%)`, color: `hsl(${hue} 55% 35%)` }}
      aria-hidden
      // Baş harfler CSS ile çizilir: düğme içindeyse görünen metin sayılıp etiketle çakışmasın
      data-initials={name.slice(0, 2)}
    >
      <span className="before:content-[attr(data-initials)]" data-initials={name.slice(0, 2)} />
    </span>
  );
}

/** Bölmeli seçim: seçili bölmenin arkasındaki cam hap yeni seçime kayarak gider. */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  className,
  disabled,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  className?: string;
  disabled?: boolean;
}) {
  const [ref, pill, ready, rect] = usePill<HTMLDivElement>(`${value}|${options.length}`);
  return (
    <div
      ref={ref}
      className={cn(
        'relative inline-flex rounded-[8px] bg-foreground/[.07] p-[2px] dark:bg-white/[.1] coarse:rounded-full coarse:p-[3px]',
        SEG_TRACK,
        className,
      )}
      role="radiogroup"
    >
      <Pill
        rect={rect}
        style={pill}
        ready={ready}
        className="pointer-events-none absolute left-0 top-0 rounded-[6px] bg-card coarse:rounded-full shadow-[0_1px_3px_hsl(var(--shadow)/.16),inset_0_1px_0_hsl(0_0%_100%/.9)] dark:bg-white/[.18] dark:shadow-[inset_0_1px_0_hsl(0_0%_100%/.16)]"
        evoClassName={SEG_THUMB}
        legacy="transition-[transform,width] duration-[420ms] ease-[cubic-bezier(.3,1.3,.45,1)]"
      />
      {options.map(([v, label]) => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={v === value}
          data-on={v === value}
          disabled={disabled}
          onClick={() => onChange(v)}
          className={cn(
            'relative flex-1 whitespace-nowrap rounded-[6px] px-2.5 py-[3px] text-[12.5px] font-medium text-secondary-foreground transition-colors disabled:opacity-60 coarse:rounded-full coarse:px-3.5 coarse:py-[5px] evo:py-0 evo:leading-6',
            SEG_ITEM,
            v === value && 'font-semibold text-foreground',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
