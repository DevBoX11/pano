/** Grafikler için küçük özetler. Hepsi paneldeki gerçek veriden hesaplanır. */
import { logLabel } from './labels';
import { weekStart, type Board } from './tasks';

const dayFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });
const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
export const AUTH_EVENTS = [
  'login_ok',
  'login_fail',
  'logout',
  'setup',
  'passkey_add',
  'passkey_delete',
  'session_revoke',
  'password_change',
  'totp_on',
  'totp_off',
  'password_reset',
  'reset_request',
  'reset_sent',
  'email_change',
];

/** Son n günün her biri için olay sayıları: giriş, değişiklik, uyarı. */
export function logsByDay(logs: { created_at: string; event: string }[], n = 14) {
  const days: { gun: string; giris: number; degisiklik: number; uyari: number; toplam: number; k: string }[] = [];
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(t);
    d.setDate(t.getDate() - i);
    days.push({ gun: dayFmt.format(d), giris: 0, degisiklik: 0, uyari: 0, toplam: 0, k: key(d) });
  }
  const by = new Map(days.map(d => [d.k, d]));
  for (const l of logs) {
    const d = by.get(key(new Date(l.created_at)));
    if (!d) continue;
    d.toplam++;
    if (logLabel(l.event)[1] === 'danger') d.uyari++;
    else if (AUTH_EVENTS.includes(l.event)) d.giris++;
    else d.degisiklik++;
  }
  return days;
}

/** Son n haftada biten ve eklenen görevler. */
export function velocity(b: Board, n = 8) {
  const ws = weekStart();
  const rows: { hafta: string; biten: number; eklenen: number; from: number; to: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const a = new Date(ws);
    a.setDate(ws.getDate() - i * 7);
    const z = new Date(a);
    z.setDate(a.getDate() + 7);
    rows.push({ hafta: i === 0 ? 'Bu hafta' : dayFmt.format(a), biten: 0, eklenen: 0, from: a.getTime(), to: z.getTime() });
  }
  const put = (iso: string, f: 'biten' | 'eklenen') => {
    const t = iso ? new Date(iso).getTime() : NaN;
    const r = rows.find(x => t >= x.from && t < x.to);
    if (r) r[f]++;
  };
  for (const t of b.tasks) {
    put(t.created, 'eklenen');
    if (t.col === 'done') put(t.doneAt, 'biten');
  }
  return rows;
}
