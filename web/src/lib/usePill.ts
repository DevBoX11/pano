import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export type Rect = { x: number; y: number; w: number; h: number };

/**
 * Seçili öğenin arkasında kayan cam "hap". Kapsayıcının içindeki [data-on="true"] öğesini ölçer;
 * seçim değişince hap yeni yerine akarak gider (Liquid Glass'taki akışkan geçiş).
 * Kapsayıcı position: relative olmalı.
 */
/** Dönüş: [kapsayıcı ref, CSS stili, ilk ölçümden sonra true, ham ölçü (yaylı hap için)] */
export function usePill<T extends HTMLElement>(dep: unknown): [React.RefObject<T>, React.CSSProperties | null, boolean, Rect | null] {
  const ref = useRef<T>(null);
  const [r, setR] = useState<Rect | null>(null);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const c = ref.current;
    if (!c) return;
    const measure = () => {
      const a = c.querySelector<HTMLElement>('[data-on="true"]');
      const n = a ? { x: a.offsetLeft, y: a.offsetTop, w: a.offsetWidth, h: a.offsetHeight } : null;
      setR(p => (p && n && p.x === n.x && p.y === n.y && p.w === n.w && p.h === n.h ? p : n));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    return () => ro.disconnect();
  }, [dep]);
  // İlk yerleşimde kayma olmasın: geçiş ancak ilk ölçümden sonra açılır
  useEffect(() => {
    if (r && !ready) {
      const id = requestAnimationFrame(() => setReady(true));
      return () => cancelAnimationFrame(id);
    }
  }, [r, ready]);
  return [ref, r ? { transform: `translate(${r.x}px, ${r.y}px)`, width: r.w, height: r.h } : null, ready, r];
}
