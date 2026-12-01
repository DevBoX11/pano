/**
 * Sayfa geçişi yükleme çizgisi için istek izleyici (docs/MOTION.md).
 * Yalnız sayfa değiştikten sonra başlayan ve 150 ms'yi aşan istekler çizgiyi gösterir; arka plan istekleri
 * (bildirim yoklaması, otomatik kayıt) göstermez. Hızlı geçişte çizgi hiç görünmez (emil-design-eng).
 */
import { useEffect, useState } from 'react';

const THRESHOLD = 150;
/** Sayfa değişiminden bu kadar sonra başlayan istekler artık "sayfa yüklemesi" sayılmaz */
const NAV_WINDOW = 2_000;

/** Başlangıç zamanları (ms) ve son sayfa değişimine göre çizgi görünsün mü? */
export function isNavLoading(starts: number[], navAt: number, now: number): boolean {
  return starts.some(s => s >= navAt && s - navAt < NAV_WINDOW && now - s >= THRESHOLD);
}

const inflight = new Map<number, number>();
let seq = 0;
let navAt = -Infinity;
let nav: Nav = { at: -Infinity, key: '' };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** api() her istekte çağırır; dönen işlev istek bitince çağrılır. */
export function trackRequest(): () => void {
  const id = ++seq;
  inflight.set(id, now());
  emit();
  return () => {
    inflight.delete(id);
    emit();
  };
}

type Nav = { at: number; key: string };
/** Aynı sayfa 1 sn içinde ikinci kez işaretlenirse (düğme + hashchange) ilk zaman korunur. */
export function nextNavAt(prev: Nav, key: string, t: number): Nav {
  return prev.key === key && t - prev.at < 1000 ? prev : { at: t, key };
}

/** Yönlendirici her sayfa değişiminde çağırır (key = sayfa adresi). */
export function markNavigation(key: string): void {
  nav = nextNavAt(nav, key, now());
  navAt = nav.at;
  emit();
}

/** Yükleme çizgisi görünsün mü (150 ms eşiğini kendisi bekler). */
export function useNavLoading(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(timer);
      const starts = [...inflight.values()];
      const t = now();
      setOn(isNavLoading(starts, navAt, t));
      // Eşik henüz dolmadıysa dolduğu an yeniden bak
      const pending = starts.filter(s => s >= navAt && s - navAt < NAV_WINDOW && t - s < THRESHOLD);
      if (pending.length) timer = setTimeout(check, THRESHOLD - (t - Math.min(...pending)) + 1);
    };
    listeners.add(check);
    check();
    return () => {
      listeners.delete(check);
      clearTimeout(timer);
    };
  }, []);
  return on;
}
