import { useEffect, useState } from 'react';
import { markNavigation } from './netload';
import { lsGet, lsSet } from './utils';

/** Sayfalar adres çubuğunda #/gorevler gibi görünür: yenileyince aynı sayfa açılır, geri tuşu çalışır. */
export type Route =
  | 'genel'
  | 'pano'
  | 'belge'
  | 'gorevler'
  | 'testler'
  | 'raporlar'
  | 'finans'
  | 'hesap'
  | 'proje'
  | 'kullanicilar'
  | 'projeler'
  | 'sistem'
  | 'kayitlar'
  | 'yol-haritasi';
const ROUTES: Route[] = [
  'genel',
  'pano',
  'belge',
  'gorevler',
  'testler',
  'raporlar',
  'finans',
  'hesap',
  'proje',
  'kullanicilar',
  'projeler',
  'sistem',
  'kayitlar',
  'yol-haritasi',
];
const LS = 'moganbox-ui2-route';

function parse(): Route | null {
  const m = location.hash.match(/^#\/([\w-]+)/);
  return m && (ROUTES as string[]).includes(m[1]) ? (m[1] as Route) : null;
}

export function useRoute(): [Route, (r: Route) => void] {
  const [r, setR] = useState<Route>(() => parse() || ((ROUTES as string[]).includes(lsGet(LS) || '') ? (lsGet(LS) as Route) : 'genel'));
  useEffect(() => {
    if (!parse()) history.replaceState(null, '', '#/' + r);
    const on = () => {
      const p = parse();
      if (p) {
        markNavigation(p);
        setR(p);
      }
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []); // eslint-disable-line
  useEffect(() => {
    lsSet(LS, r);
  }, [r]);
  const go = (n: Route) => {
    markNavigation(n);
    if (n !== parse()) location.hash = '#/' + n;
    setR(n);
  };
  return [r, go];
}
