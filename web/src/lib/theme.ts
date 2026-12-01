import { useEffect, useState } from 'react';
import { lsGet, lsSet } from './utils';

/**
 * Yeni arayüzün tema ayarı: açık / koyu / sistem ve vurgu rengi.
 * Açık-koyu tercihi ilk açılışta klasik arayüzden alınır; vurgu rengi yeni arayüze özel (varsayılan Okyanus mavisi).
 */
export type ThemeMode = 'light' | 'dark' | 'auto';
export type Accent = 'ocean' | 'lake' | 'reed' | 'sunset' | 'lilac';
export const ACCENTS: [Accent, string, string][] = [
  ['ocean', 'Mavi', '#007AFF'],
  ['lake', 'Göl', '#2A7A83'],
  ['reed', 'Sazlık', '#5E8A2E'],
  ['sunset', 'Gün batımı', '#C9603F'],
  ['lilac', 'Mor', '#AF52DE'],
];
const KEY = 'moganbox-ui2-theme';
const OLD = 'moganbox-pano-theme';

function read(): { theme: ThemeMode; accent: Accent } {
  const pick = (v: any) => ({
    theme: (['light', 'dark', 'auto'].includes(v?.theme) ? v.theme : 'auto') as ThemeMode,
    accent: (ACCENTS.some(a => a[0] === v?.accent) ? v.accent : 'ocean') as Accent,
  });
  try {
    const mine = lsGet(KEY);
    if (mine) return pick(JSON.parse(mine));
    const old = JSON.parse(lsGet(OLD) || '{}');
    return pick({ theme: old.theme });
  } catch {
    return { theme: 'auto', accent: 'ocean' };
  }
}

function apply(t: { theme: ThemeMode; accent: Accent }) {
  const r = document.documentElement;
  const dark = t.theme === 'dark' || (t.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  r.classList.toggle('dark', dark);
  r.style.colorScheme = dark ? 'dark' : 'light';
  if (t.accent === 'ocean') r.removeAttribute('data-accent');
  else r.setAttribute('data-accent', t.accent);
}

export function useTheme() {
  const [t, setT] = useState(read);
  const [, force] = useState(0);
  useEffect(() => {
    apply(t);
    lsSet(KEY, JSON.stringify(t));
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const on = () => {
      apply(t);
      force(x => x + 1);
    };
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [t]);
  return {
    ...t,
    isDark: t.theme === 'dark' || (t.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches),
    setTheme: (theme: ThemeMode) => setT(x => ({ ...x, theme })),
    setAccent: (accent: Accent) => setT(x => ({ ...x, accent })),
  };
}
apply(read()); // ilk boyamadan önce
