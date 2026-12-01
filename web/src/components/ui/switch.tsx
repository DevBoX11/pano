import { m } from 'motion/react';
import { cn } from '@/lib/utils';
import { tr, useMotionPrefs } from '@/lib/motion';
import { useMedia } from '@/components/shell';

/**
 * Açık/kapalı anahtarı (Apple tarzı). Başparmak sıçramasız yayla kayar; basılıyken hafifçe uzar
 * (apple-design: basıldığı an tepki). Açıkken yeşil. Klavyede Boşluk/Enter ile değişir (yerel düğme).
 */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  const { reduce } = useMotionPrefs();
  const coarse = useMedia('(pointer: coarse)');
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'group relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-[var(--dur-menu-in,180ms)] ease-[ease] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-45 coarse:h-[28px] coarse:w-[48px]',
        checked ? 'bg-success' : 'bg-foreground/[.16] dark:bg-white/[.2]',
        className,
      )}
    >
      <m.span aria-hidden initial={false} animate={{ x: checked ? (coarse ? 20 : 16) : 0 }} transition={tr('ui', reduce)} className="block">
        <span
          className={cn(
            'block size-[18px] rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/.2),0_0_0_.5px_rgb(0_0_0/.04)] transition-transform duration-[var(--dur-press,120ms)] ease-[ease] group-active:scale-x-[1.18] coarse:size-6',
            checked ? 'origin-right' : 'origin-left',
          )}
        />
      </m.span>
    </button>
  );
}
