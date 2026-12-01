import * as React from 'react';
import { cn } from '@/lib/utils';

/** Renkli ikon kutusu: dolgulu renkli kare, içinde beyaz simge (iOS Ayarlar'daki gibi). */
export type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'pink' | 'teal' | 'orange' | 'muted';
export const TONE_BG: Record<Tone, string> = {
  primary: 'bg-primary text-white',
  success: 'bg-success text-white',
  warning: 'bg-warning text-white',
  danger: 'bg-destructive text-white',
  info: 'bg-info text-white',
  pink: 'bg-pink text-white',
  teal: 'bg-teal text-white',
  orange: 'bg-orange text-white',
  muted: 'bg-[hsl(240_2%_57%)] text-white',
};
export function IconTile({
  icon: Icon,
  tone = 'primary',
  size = 'md',
  className,
}: {
  icon: React.ElementType;
  tone?: Tone;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const s = { sm: ['size-8 rounded-[9px]', 18], md: ['size-10 rounded-[11px]', 22], lg: ['size-14 rounded-[10px]', 30] }[size] as [string, number];
  return (
    <span className={cn('grid shrink-0 place-items-center shadow-[inset_0_1px_0_rgb(255_255_255/.25)]', s[0], TONE_BG[tone], className)}>
      <Icon size={s[1]} weight="fill" />
    </span>
  );
}
