/**
 * Hareket sistemi (docs/MOTION.md). Değerler beceri kurallarından: emil-design-eng (süreler, eğriler,
 * klavyeyle açılan şeylerde animasyon yok), apple-design (kritik sönümlü yaylar, basıldığı an tepki).
 * index.css `:root[data-evo]` değişkenleri aynı değerleri taşır (lib/motion.test.ts denetler).
 */
import { useEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';

/** Saniye. CSS: --dur-press, --dur-tip, --dur-menu-in, --dur-menu-out, --dur-modal-in, --dur-modal-out, --dur-page */
export const DUR = {
  press: 0.12,
  tip: 0.14,
  menuIn: 0.18,
  menuOut: 0.14,
  modalIn: 0.24,
  modalOut: 0.18,
  page: 0.12,
} as const;

/** CSS: --ease-out (giriş/çıkış), --ease-in-out (ekranda yer değiştirme), --ease-drawer (çekmece, sayfa) */
export const EASE = {
  out: [0.23, 1, 0.32, 1],
  inOut: [0.77, 0, 0.175, 1],
  drawer: [0.32, 0.72, 0, 1],
} as const;

/** Apple: varsayılan kritik sönümlü (sıçramasız); sıçrama yalnızca momentumlu hareketlerde (fırlatma, sürükle-bırak). */
export const SPRING = {
  ui: { type: 'spring', bounce: 0, duration: 0.35 },
  momentum: { type: 'spring', bounce: 0.2, duration: 0.4 },
} as const;

/** Konum/ölçek geçişi: hareketi azaltılmışsa anında, değilse yay. */
export function tr(kind: keyof typeof SPRING, reduce: boolean) {
  return reduce ? { duration: 0 } : SPRING[kind];
}

const KEY = 'evo';

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * v4.29: yeni tasarım varsayılan. `?evo=0` eski görünüme döndürür ve bu tarayıcıda hatırlanır (geri dönüş yolu,
 * bir sürüm sonra kalkar: plans/2026-11-26-liquid-glass-yayilim.md); `?evo=1` yeniden açar. Sonuç `<html data-evo>`.
 */
export function initEvo(search: string = location.search, storage: Storage | null = safeStorage()): boolean {
  const q = new URLSearchParams(search).get(KEY);
  try {
    if (q === '0') storage?.setItem(KEY, '0');
    else if (q === '1') storage?.removeItem(KEY);
  } catch {
    // Gizli pencere: seçim hatırlanmaz, adres çubuğu yine geçerli
  }
  let on = true;
  if (q === '0') on = false;
  else if (q !== '1') {
    try {
      on = storage?.getItem(KEY) !== '0';
    } catch {
      on = true;
    }
  }
  const root = document.documentElement;
  if (on) root.dataset.evo = '';
  else delete root.dataset.evo;
  return on;
}

const isEvo = () => typeof document !== 'undefined' && document.documentElement.hasAttribute('data-evo');

/** `<html data-evo>` açık mı (değişince yeniden çizer). */
function useEvo(): boolean {
  const [on, setOn] = useState(isEvo);
  useEffect(() => {
    const mo = new MutationObserver(() => setOn(isEvo()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-evo'] });
    return () => mo.disconnect();
  }, []);
  return on;
}

export function useMotionPrefs(): { evo: boolean; reduce: boolean } {
  const evo = useEvo();
  const reduce = useReducedMotion() ?? false;
  return { evo, reduce };
}
