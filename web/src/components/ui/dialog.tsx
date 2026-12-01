import * as React from 'react';
import * as D from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Dialog = D.Root;

/** Kalın camdan yüzen panel: sağda denetçi (inspector) ya da ortada pencere. Kenarlardan içeride durur, köşeleri pencereyle eş merkezlidir. */
export function DialogContent({
  className,
  children,
  title,
  description,
  side = 'right',
  ...props
}: React.ComponentPropsWithoutRef<typeof D.Content> & { title: string; description?: string; side?: 'right' | 'center' }) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-40 bg-black/20 data-[state=open]:animate-fade-in dark:bg-black/45 evo:backdrop-blur-[2px] evo:data-[state=open]:animate-evo-scrim-in evo:data-[state=closed]:animate-evo-scrim-out" />
      <D.Content
        className={cn(
          'lg lg-thick mat-overlay fixed z-50 flex flex-col text-popover-foreground outline-none',
          side === 'right'
            ? 'inset-y-2 right-2 w-[calc(100%-16px)] max-w-[440px] rounded-[12px] data-[state=open]:animate-slide-in-right evo:data-[state=open]:animate-evo-drawer-in evo:data-[state=closed]:animate-evo-drawer-out'
            : 'inset-x-0 top-[12vh] mx-auto max-h-[80dvh] w-[min(560px,calc(100vw-24px))] rounded-[12px] data-[state=open]:animate-pop-in evo:data-[state=open]:animate-evo-modal-in evo:data-[state=closed]:animate-evo-modal-out',
          className,
        )}
        {...props}
      >
        <div className="flex items-start justify-between gap-4 border-b border-foreground/[.07] px-4 pb-2.5 pt-3">
          <div className="grid gap-1">
            <D.Title className="text-[15px] font-semibold leading-tight tracking-[-0.02em]">{title}</D.Title>
            {description ? (
              <D.Description className="text-[12px] text-muted-foreground">{description}</D.Description>
            ) : (
              <D.Description className="sr-only">{title}</D.Description>
            )}
          </div>
          <D.Close
            className="grid size-6 shrink-0 place-items-center rounded-full bg-foreground/[.07] text-muted-foreground transition-colors hover:bg-foreground/[.12] hover:text-foreground dark:bg-white/[.12]"
            aria-label="Kapat"
          >
            <X className="size-4" />
          </D.Close>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3 scrollbar-thin">{children}</div>
      </D.Content>
    </D.Portal>
  );
}
