import { cn } from '@/lib/utils';
import { Status, StatusItem, useDesktop } from '@/components/shell';
import type { SaveState } from '@/lib/useSyncedDoc';

const LABEL: Record<SaveState, string> = { saved: 'Kaydedildi', pending: 'Kaydediliyor…', saving: 'Kaydediliyor…', error: 'Kaydedilemedi' };
/** Kayıt durumu. Masaüstünde pencerenin durum çubuğuna yerleşir. */
export function SaveDot({ state, className }: { state: SaveState; className?: string }) {
  const desk = useDesktop();
  if (desk)
    return (
      <Status>
        <span role="status">
          <StatusItem tone={state === 'saved' ? 'ok' : state === 'error' ? 'bad' : 'warn'}>{LABEL[state]}</StatusItem>
        </span>
      </Status>
    );
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground', className)} role="status">
      <span className={cn('size-2 rounded-full', state === 'saved' ? 'bg-success' : state === 'error' ? 'bg-destructive' : 'animate-pulse bg-warning')} />
      <span className="hidden sm:inline">{LABEL[state]}</span>
    </span>
  );
}
