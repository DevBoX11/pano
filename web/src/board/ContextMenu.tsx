import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { Kbd } from '@/components/ui/misc';

export type MenuEntry =
  | '-'
  | { head: string }
  | { label: string; run: () => void; key?: string; danger?: boolean; disabled?: boolean; icon?: React.ElementType }
  | false
  | null
  | undefined
  | 0;
const MAX_H = 460;
export type MenuState = { x: number; y: number; items: MenuEntry[] } | null;

/**
 * Panonun bağlam menüsü: imlecin olduğu yerde açılır. Aşağıya sığmazsa yukarı, sağa sığmazsa sola açılır.
 * Ekrandan uzunsa kendi içinde kaydırılır. Sayfanın gövdesine çizilir; böylece panonun dönüşümleri konumu kaydırmaz.
 */
export function ContextMenu({ menu, onClose }: { menu: MenuState; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !menu) return;
    const pad = 8,
      vw = innerWidth,
      vh = innerHeight;
    el.scrollTop = 0;
    // Uzun menü ekranı kaplamasın: en fazla 460 px, gerisi menünün içinde kaydırılır
    let maxH = Math.min(MAX_H, vh - pad * 2);
    el.style.maxHeight = maxH + 'px';
    const w = el.offsetWidth,
      full = el.scrollHeight;
    // Ne aşağı ne yukarı sığıyorsa: köşe imleçte kalsın, menü daha geniş olan tarafa açılıp o kadar kısalsın
    const below = vh - pad - menu.y,
      above = menu.y - pad;
    if (Math.min(full, maxH) > below && Math.min(full, maxH) > above && Math.max(below, above) >= 200) {
      maxH = Math.max(below, above);
      el.style.maxHeight = maxH + 'px';
    }
    const h = Math.min(full, maxH);
    const left = menu.x + w <= vw - pad ? menu.x : menu.x - w >= pad ? menu.x - w : vw - w - pad;
    const top = menu.y + h <= vh - pad ? menu.y : menu.y - h >= pad ? menu.y - h : Math.max(pad, vh - h - pad);
    el.style.left = Math.max(pad, left) + 'px';
    el.style.top = top + 'px';
    el.style.transformOrigin = `${menu.x < left + w / 2 ? 'left' : 'right'} ${menu.y <= top + 2 ? 'top' : 'bottom'}`;
    (el.querySelector('button:not(:disabled)') as HTMLElement | null)?.focus({ preventScroll: true });
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    // Menünün içinde tekerlek menüyü kaydırır; dışında (panoyu kaydırınca) menü kapanır
    const wheel = (e: WheelEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('resize', onClose);
    window.addEventListener('wheel', wheel, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('wheel', wheel);
    };
  }, [menu, onClose]);
  if (!menu) return null;
  const items = menu.items.filter(Boolean) as Exclude<MenuEntry, false | null | undefined | 0>[];
  return createPortal(
    <div
      ref={ref}
      role="menu"
      data-ui
      className="lg lg-thick fixed z-[60] grid min-w-[220px] max-w-[300px] content-start gap-px overflow-y-auto overscroll-contain rounded-[20px] p-1.5 animate-pop-in scrollbar-thin"
      style={{ left: menu.x, top: menu.y }}
      onKeyDown={e => {
        const btns = [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
        const i = btns.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          btns[(i + 1) % btns.length]?.focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          btns[(i - 1 + btns.length) % btns.length]?.focus();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
        e.stopPropagation();
      }}
    >
      {items.map((it, i) =>
        it === '-' ? (
          <hr key={i} className="mx-2.5 my-1 border-0 border-t border-foreground/[.08]" />
        ) : 'head' in it ? (
          <div key={i} className="px-3 pb-1 pt-1.5 text-[11.5px] font-medium text-muted-foreground">
            {it.head}
          </div>
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.run();
            }}
            className={cn(
              'flex h-8 items-center gap-2.5 rounded-[12px] px-3 text-left text-[13.5px] outline-none transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:bg-primary focus-visible:text-primary-foreground disabled:pointer-events-none disabled:opacity-40',
              it.danger && 'text-destructive hover:bg-destructive focus-visible:bg-destructive',
            )}
          >
            {it.icon && <it.icon size={16} />}
            <span className="flex-1 truncate">{it.label}</span>
            {it.key && <Kbd className="text-[10.5px] opacity-70">{it.key}</Kbd>}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}
