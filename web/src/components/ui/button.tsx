import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useMotionPrefs } from '@/lib/motion';

/**
 * Masaüstünde düğmeler sıkı ve az yuvarlatılmıştır (28 px, 7 px köşe); dokunmatik ekranda büyük hap biçimine döner. Renkli cam (default, destructive) yalnızca asıl eylemler içindir;
 * "glass" üst katmanda (çubuklar, renkli içerik üstü) yüzen düğmeler içindir.
 */
export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] text-[13px] font-medium transition-[background-color,transform,filter,opacity] duration-150 coarse:rounded-full coarse:active:scale-[.97] evo:duration-[var(--dur-press)] evo:ease-[var(--ease-out)] evo:active:scale-[.97] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'lg-tint text-primary-foreground',
        secondary: 'bg-foreground/[.06] text-foreground hover:bg-foreground/[.1] dark:bg-white/[.1] dark:hover:bg-white/[.15]',
        outline: 'bg-foreground/[.06] text-foreground hover:bg-foreground/[.1] dark:bg-white/[.1] dark:hover:bg-white/[.15]',
        ghost: 'text-secondary-foreground hover:bg-foreground/[.07] hover:text-foreground dark:hover:bg-white/[.1]',
        destructive: 'lg-tint text-white [--tint:var(--destructive)]',
        'destructive-soft': 'bg-destructive/10 text-destructive hover:bg-destructive/[.16]',
        soft: 'bg-primary/[.12] text-accent-foreground hover:bg-primary/[.18]',
        glass: 'lg text-foreground hover:brightness-105',
      },
      size: {
        default: 'h-7 px-2.5 coarse:h-10 coarse:px-4',
        sm: 'h-6 px-2 text-[12.5px] [&_svg]:size-3.5 coarse:h-9 coarse:px-3',
        lg: 'h-8 px-3.5 text-[13.5px] coarse:h-11 coarse:px-6',
        icon: 'h-7 w-7 coarse:h-10 coarse:w-10',
        'icon-sm': 'h-6 w-6 [&_svg]:size-3.5 coarse:h-9 coarse:w-9',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  busy?: boolean;
  /**
   * Önemli işlem (kaydet, onayla, gönder): düğme işi kendisi yürütür. Sürerken meşgul; başarılıysa
   * kısa bir onay (yeni tasarımda yeşil + çizilen tik), hata olursa kısa sarsılma. `false` dönerse vazgeçildi sayılır.
   */
  onAction?: () => Promise<unknown>;
  /** Onay anında ekran okuyucuya duyurulan ve düğmede görünen kısa metin */
  done?: string;
  /** Hata olunca (varsayılan: bildirim balonu) */
  onFail?: (e: Error) => void;
}
type ActState = 'idle' | 'busy' | 'ok' | 'error';

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', busy, disabled, children, onAction, done = 'Tamam', onFail, onClick, ...props }, ref) => {
    const [st, setSt] = React.useState<ActState>('idle');
    const { evo } = useMotionPrefs();
    const timer = React.useRef<ReturnType<typeof setTimeout>>();
    React.useEffect(() => () => clearTimeout(timer.current), []);
    const settle = (next: ActState, ms: number) => {
      setSt(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setSt('idle'), ms);
    };
    const run = async () => {
      if (!onAction || st !== 'idle') return;
      setSt('busy');
      try {
        const r = await onAction();
        if (r === false) setSt('idle');
        else settle('ok', 1400);
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        settle('error', 600);
        if (onFail) onFail(err);
        else toast.error(err.message);
      }
    };
    const isBusy = busy || st === 'busy';
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isBusy}
        aria-busy={isBusy || undefined}
        data-state={onAction ? st : undefined}
        className={cn(buttonVariants({ variant, size }), onAction && 'btn-act', className)}
        onClick={onAction ? () => void run() : onClick}
        {...props}
      >
        {/* Yeni tasarımda önemli işlemin döneni etiketle aynı hücrede durur: düğme genişlemez */}
        {isBusy && !(onAction && evo && st === 'busy') && (
          <span className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />
        )}
        {onAction ? (
          <>
            <span className="btn-act-stack">
              <span className="btn-act-label">{children}</span>
              <span className="btn-act-spin" aria-hidden>
                <span className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" />
              </span>
              <span className="btn-act-ok" aria-hidden>
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3.5 8.5l3 3 6-7" />
                </svg>
                {done}
              </span>
            </span>
            <span role="status" className="sr-only">
              {st === 'ok' ? done : ''}
            </span>
          </>
        ) : (
          children
        )}
      </button>
    );
  },
);
Button.displayName = 'Button';
