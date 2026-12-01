import type * as React from 'react';
import { m } from 'motion/react';
import { cn } from '@/lib/utils';
import { tr, useMotionPrefs } from '@/lib/motion';
import type { Rect } from '@/lib/usePill';

/**
 * Seçimin arkasındaki hap (usePill ölçer). Bayrak kapalıyken eski CSS geçişi. ?evo=1 iken sıçramasız yay
 * (apple-design: kritik sönümlü, yarıda kesilebilir, ekrandaki değerden başlar) ve vurgu rengiyle tonlu seçim.
 */
export function Pill({
  rect,
  style,
  ready,
  className,
  legacy,
  evoClassName,
  evoOnly,
}: {
  rect: Rect | null;
  style: React.CSSProperties | null;
  ready: boolean;
  className: string;
  /** Bayrak kapalıyken eklenen geçiş sınıfları (bugünkü davranış) */
  legacy: string;
  /** Bayrak açıkken eklenen görünüm sınıfları */
  evoClassName?: string;
  /** Yalnız yeni tasarımda çiz (eskiden hap olmayan yerler) */
  evoOnly?: boolean;
}) {
  const { evo, reduce } = useMotionPrefs();
  if (!rect || !style || (evoOnly && !evo)) return null;
  if (!evo) return <span aria-hidden data-pill style={style} className={cn(className, ready && legacy)} />;
  return (
    <m.span
      aria-hidden
      data-pill
      className={cn(className, evoClassName)}
      initial={false}
      animate={{ x: rect.x, y: rect.y, width: rect.w, height: rect.h }}
      transition={ready ? tr('ui', reduce) : { duration: 0 }}
    />
  );
}
