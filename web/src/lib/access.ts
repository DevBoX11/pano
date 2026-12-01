import type { Me } from './api';
import type { Route } from './router';

/** Proje modülleri ve seviyeleri (sunucu: App\Enums\Module, Access). */
export type Module = 'board' | 'tasks' | 'gdd' | 'finance' | 'reports' | 'shares' | 'ai';
export type Level = 'none' | 'view' | 'edit' | 'delete';
export type Need = 'view' | 'edit' | 'delete' | 'owner';

const RANK: Record<Level | 'owner', number> = { none: 0, view: 1, edit: 2, delete: 3, owner: 4 };

/** Sayfanın modülü: o sayfadaki okuma ve yazma bu modülün yetkisine bakar. */
export const routeModule: Partial<Record<Route, Module>> = {
  genel: 'tasks',
  pano: 'board',
  belge: 'gdd',
  gorevler: 'tasks',
  testler: 'tasks',
  raporlar: 'reports',
  finans: 'finance',
};

/** Yalnızca sistem yöneticisinin sayfaları */
const SYSTEM_ROUTES: Route[] = ['kullanicilar', 'projeler', 'sistem', 'kayitlar'];

/** Kişi etkin projede bu modülde en az bu seviyede mi? Sahip her şeyi yapar; dondurulmuş projede yalnızca görülür. */
export function can(me: Me, module: Module, need: Need): boolean {
  const p = me.project;
  if (!p) return false;
  if (p.frozen && need !== 'view') return false;
  if (p.owner) return true;
  if (need === 'owner') return false;
  return RANK[p.perms[module] || 'none'] >= RANK[need];
}

/** Menüde ve yönlendirmede sayfa görünür mü */
export function visible(me: Me, route: Route): boolean {
  if (route === 'genel') return true;
  if (route === 'proje') return !!me.project?.owner;
  if (SYSTEM_ROUTES.includes(route)) return !!me.system;
  const m = routeModule[route];
  return m ? can(me, m, 'view') : true;
}
