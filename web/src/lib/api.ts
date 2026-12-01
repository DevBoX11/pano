import { trackRequest } from './netload';
/** Panel API'si (api.php). Klasik arayüzle aynı uç noktalar ve aynı veri biçimi. */
class ApiError extends Error {
  status: number;
  code?: string;
  constructor(msg: string, status: number, code?: string) {
    super(msg);
    this.status = status;
    this.code = code;
  }
}

type Opts = { json?: unknown; query?: Record<string, string | number>; body?: FormData };

/**
 * Hassas işlemlerde sunucu şifrenin yeniden doğrulanmasını isteyebilir (kod 'reauth').
 * Panel bir şifre penceresi açar; doğrulanırsa işlem bir kez daha gönderilir.
 */
let reauthHandler: (() => Promise<boolean>) | null = null;
export const setReauthHandler = (h: typeof reauthHandler) => {
  reauthHandler = h;
};

export async function api<T = any>(action: string, opts: Opts = {}, retried = false): Promise<T & { status?: number }> {
  // Sayfa geçişi yükleme çizgisi bu isteği izler (lib/netload.ts)
  const done = trackRequest();
  try {
    return await request<T>(action, opts, retried);
  } finally {
    done();
  }
}

async function request<T>(action: string, opts: Opts, retried: boolean): Promise<T & { status?: number }> {
  const q = new URLSearchParams({ action });
  for (const [k, v] of Object.entries(opts.query || {})) q.set(k, String(v));
  const post = opts.json !== undefined || opts.body !== undefined;
  const headers: Record<string, string> = { 'X-Pano': '1' };
  if (opts.json !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response | undefined;
  // Okuma istekleri yolda kaybolursa (sunucuya hiç ulaşmazsa) sonsuza kadar beklemez:
  // 8 saniyede cevap gelmezse iptal edilip bir kez daha gönderilir. Yazma istekleri tekrarlanmaz.
  for (let attempt = 1; ; attempt++) {
    const ctl = !post && typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), 8000) : 0;
    try {
      res = await fetch('api.php?' + q, {
        method: post ? 'POST' : 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
        signal: ctl?.signal,
        body: opts.body ?? (opts.json !== undefined ? JSON.stringify(opts.json) : undefined),
      });
      break;
    } catch {
      if (post || attempt >= 2) throw new ApiError('Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.', 0);
    } finally {
      clearTimeout(timer);
    }
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (res.status === 401) {
    location.reload();
    throw new ApiError('auth', 401);
  }
  if (res.status === 409 && data) return { ...data, status: 409 };
  if (res.status === 403 && data?.code === 'reauth' && reauthHandler && !retried && action !== 'reauth') {
    if (await reauthHandler()) return api<T>(action, opts, true);
    throw new ApiError('Şifre doğrulanmadığı için işlem yapılmadı.', 403, 'reauth');
  }
  if (!res.ok || !data || data.ok === false) throw new ApiError((data && data.error) || `Sunucu hatası (kod ${res.status}).`, res.status, data?.code);
  return data;
}

/** index.php'nin sayfaya gömdüğü açılış verisi (durum, hesap, ilk pano). */
export type Me = {
  id: number;
  user: string;
  /** Sistem rolü: admin = sistem yöneticisi */
  role: 'admin' | 'user';
  roleLabel: string;
  system?: boolean;
  /** Etkin proje ve kişinin oradaki yetkisi; üyeliği yoksa null */
  project?: { id: number; name: string; owner: boolean; frozen: boolean; perms: Record<import('./access').Module, import('./access').Level> } | null;
  projects?: { id: number; name: string }[];
  totp: boolean;
  recovery_left: number;
  passkeys: number;
  email?: string | null;
  alerts?: boolean;
  mail_ready?: boolean;
};
type Boot = { status?: { version: string; name?: string; auth: boolean; user: string | null }; me?: Me; board?: unknown };
let boot: Boot = {};
try {
  const el = document.getElementById('pano-boot');
  if (el) {
    boot = JSON.parse(el.textContent || '{}');
    el.remove();
  }
} catch {
  boot = {};
}
export const BOOT = boot;
export const SERVER_VERSION = boot.status?.version || '';
/** Panelin adı (kurulumda belirlenir, Sistem sayfasından değişir). */
export const APP_NAME = boot.status?.name || 'Stüdyo Paneli';
