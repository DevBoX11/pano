import { createContext, useContext } from 'react';
import type { Me } from './api';
import type { Route } from './router';

/** GitHub'daki son sürüm denetimi (gh_check). */
export type Check = {
  latest: string | null;
  current: string;
  newer: boolean;
  notes: string;
  asset_id: number | null;
  published: string;
  checked: string;
} | null;

export type AppState = {
  me: Me;
  setMe: (m: Me) => void;
  /** Bu sayfanın modülünde proje sahibi mi (sahibe özel işler: hesap planı, anahtarlar, cihazlar…) */
  isAdmin: boolean;
  /** Sistem yöneticisi mi (kullanıcılar, projeler, güncelleme, sistem) */
  isSystem: boolean;
  /** Bu sayfanın modülünde düzenleyemez */
  readOnly: boolean;
  /** Bu sayfanın modülünde silebilir, eski sürüme dönebilir */
  canDelete: boolean;
  go: (r: Route) => void;
  update: Check;
  setUpdate: (c: Check) => void;
};
export const AppCtx = createContext<AppState>(null as any);
export const useApp = () => useContext(AppCtx);
