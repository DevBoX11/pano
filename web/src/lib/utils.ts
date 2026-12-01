import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const safeId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);
export const wordsOf = (t: string) => (String(t || '').match(/[\p{L}\p{N}]+/gu) || []).length;

/** Sunucu tarihleri UTC "YYYY-MM-DD HH:MM:SS"; yerel saate çevirir. */
export const sqlDate = (v: string) => new Date(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(v) ? v.replace(' ', 'T') + 'Z' : v);
export const fmtTime = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtDayF = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayIso = () => isoDay(new Date());
export const fmtDay = (iso: string) => fmtDayF.format(new Date(iso + 'T12:00:00'));
export const daysUntil = (iso: string) => Math.round((+new Date(iso + 'T12:00:00') - +new Date(todayIso() + 'T12:00:00')) / 864e5);
export const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function lsGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
export function lsSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
    return true;
  } catch {
    return false;
  }
}

export function download(name: string, text: string, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Kullanıcının yazdığı bağlantı: yalnızca http(s) açılır; javascript:, data: gibi adresler boş döner. */
export const safeHref = (u?: string) => (u && /^https?:\/\//i.test(u.trim()) ? u.trim() : undefined);

/** Bayt sayısı: 0 → "—", sonra KB / MB / GB. */
export function fmtBytes(n: number) {
  if (!n) return '—';
  if (n >= 1073741824) return (n / 1073741824).toFixed(2).replace('.', ',') + ' GB';
  if (n >= 1048576) return (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}
