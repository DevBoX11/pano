/**
 * Panelin markası: adı kurulumda kuran kişi belirler (sunucu `app_name`), logo adın baş harfiyle çizilen kutucuktur.
 * PDF ve sekme simgesi için harfsiz dört kareli işaret (`MARK_SVG`).
 */
import { APP_NAME } from '@/lib/api';
import { cn } from '@/lib/utils';

const APP_INITIAL = (APP_NAME.trim()[0] || 'P').toLocaleUpperCase('tr-TR');

/** Harfsiz işaret: dört yuvarlak kare (sekme simgesiyle aynı). */
export const MARK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#16181D"/><rect x="14" y="14" width="16" height="16" rx="4" fill="#FA5D35"/><rect x="34" y="14" width="16" height="16" rx="4" fill="#FA5D35" opacity=".55"/><rect x="14" y="34" width="16" height="16" rx="4" fill="#FA5D35" opacity=".55"/><rect x="34" y="34" width="16" height="16" rx="4" fill="#FA5D35"/></svg>';

/** Baş harf kutucuğu. Ad yanında yazıldığı için ekran okuyucudan gizlidir. */
export function AppMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      data-letter={APP_INITIAL}
      className={cn(
        'grid shrink-0 place-items-center rounded-[7px] bg-gradient-to-b from-[#FF7A52] to-[#FA5D35] font-semibold leading-none text-white shadow-[0_1px_3px_rgb(250_93_53/.25)] before:content-[attr(data-letter)]',
        className,
      )}
    />
  );
}
