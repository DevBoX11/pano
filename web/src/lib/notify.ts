import type { Route } from './router';

/** Zildeki bir proje olayı (sunucu: Services/Activity/Activity::feed). */
export type Activity = {
  id: number;
  actor: string;
  module: string;
  verb: string;
  target_type: string;
  target_id: string | null;
  target_name: string;
  count: number;
  at: string | null;
  unread: boolean;
};

const MODULE_NAME: Record<string, string> = {
  board: 'Pano',
  tasks: 'Görevler',
  gdd: 'Tasarım belgesi',
  finance: 'Finans',
  reports: 'Raporlar',
  shares: 'Paylaşım',
  ai: 'Yapay zekâ',
  team: 'Ekip',
};

const q = (t: string) => `“${t}”`;

/** Olayın Türkçe cümlesi: kim, ne yaptı, neye. */
const VERBS: Record<string, (who: string, t: string) => string> = {
  'board/created': (w, t) => `${w} yeni pano açtı: ${t}`,
  'board/renamed': (w, t) => `${w} bir panonun adını ${q(t)} yaptı`,
  'board/edited': (w, t) => `${w} ${q(t)} panosunu değiştirdi`,
  'board/version_saved': (w, t) => `${w} ${q(t)} panosunun sürümünü kaydetti`,
  'board/restored': (w, t) => `${w} ${q(t)} panosunu eski haline döndürdü`,
  'tasks/edited': w => `${w} görev tahtasını değiştirdi`,
  'tasks/restored': w => `${w} görev tahtasını eski haline döndürdü`,
  'gdd/edited': w => `${w} tasarım belgesini değiştirdi`,
  'gdd/restored': w => `${w} tasarım belgesini eski haline döndürdü`,
  'finance/created': (w, t) => `${w} Finans'a yeni kayıt girdi: ${t}`,
  'finance/edited': (w, t) => `${w} bir finans kaydını değiştirdi: ${t}`,
  'finance/deleted': (w, t) => `${w} bir finans kaydını sildi: ${t}`,
  'finance/file_added': (w, t) => `${w} finans kaydına belge ekledi: ${t}`,
  'finance/file_deleted': (w, t) => `${w} finans kaydından belge sildi: ${t}`,
  'reports/report_added': (w, t) => `${w} yeni rapor gönderdi: ${t}`,
  'reports/report_version': (w, t) => `${w} raporu güncelledi: ${t}`,
  'reports/approval_added': (w, t) => `${w} onaylı değişiklik ekledi: ${t}`,
  'reports/deleted': (w, t) => `${w} bir raporu sildi: ${t}`,
  'shares/share_created': (w, t) => `${w} ${q(t)} panosu için paylaşım bağlantısı açtı`,
  'shares/share_revoked': w => `${w} bir paylaşım bağlantısını kaldırdı`,
  'ai/researched': (w, t) => `${w} yapay zekâyla araştırdı: ${t}`,
  'team/joined': (_w, t) => `${t} ekibe katıldı`,
  'team/removed': (_w, t) => `${t} projeden çıkarıldı`,
  'team/perms_changed': (_w, t) => `${t} kişisinin yetkileri değişti`,
};

export function sentence(a: Activity): string {
  const f = VERBS[`${a.module}/${a.verb}`];
  const base = f ? f(a.actor, a.target_name) : `${a.actor} ${MODULE_NAME[a.module] || a.module}: ${q(a.target_name)}`;
  return a.count > 1 ? `${base} (${a.count} kez)` : base;
}

const ROUTE: Record<string, Route> = {
  board: 'pano',
  shares: 'pano',
  tasks: 'gorevler',
  gdd: 'belge',
  ai: 'belge',
  finance: 'finans',
  reports: 'raporlar',
  team: 'proje',
};

/** Bildirime basınca açılan sayfa */
export function routeOf(module: string): Route {
  return ROUTE[module] || 'genel';
}
