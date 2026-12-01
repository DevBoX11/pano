/*
 * Masaüstü kabuğu: sayfaların başlığı, eylemleri ve durum bilgisi pencerenin araç çubuğuna ve durum çubuğuna yerleşir.
 * Sayfalar bunu bilmeden çalışır: PageHeader ve Status bileşenleri masaüstünde kendilerini bu yuvalara taşır,
 * telefonda ve dar ekranda sayfanın içinde kalır.
 */
import * as React from 'react';
import { createPortal } from 'react-dom';

export type Slots = { title: HTMLElement | null; actions: HTMLElement | null; status: HTMLElement | null };
export const SlotsCtx = React.createContext<Slots>({ title: null, actions: null, status: null });

/** Masaüstü düzeni (kenar çubuğu + araç çubuğu) 1024 px ve üstünde. */
const DESKTOP = '(min-width: 1024px)';
export function useMedia(query: string) {
  const [on, setOn] = React.useState(() => typeof matchMedia !== 'undefined' && matchMedia(query).matches);
  React.useEffect(() => {
    const mq = matchMedia(query);
    const f = () => setOn(mq.matches);
    f();
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [query]);
  return on;
}
export const useDesktop = () => useMedia(DESKTOP);

/** Bir yuvaya taşınır; yuva yoksa (telefon) hiçbir şey çizmez ya da `fallback` çizer. */
function ToSlot({ slot, children, fallback = null }: { slot: keyof Slots; children: React.ReactNode; fallback?: React.ReactNode }) {
  const slots = React.useContext(SlotsCtx);
  const desk = useDesktop();
  const el = slots[slot];
  return desk && el ? createPortal(children, el) : <>{fallback}</>;
}

/** Durum çubuğuna bilgi (kayıt sayısı, seçim, kaydedildi…). Telefonda gösterilmez. */
export function Status({ children }: { children: React.ReactNode }) {
  return <ToSlot slot="status">{children}</ToSlot>;
}

/** Durum çubuğundaki tek bilgi öğesi. */
export function StatusItem({ children, tone }: { children: React.ReactNode; tone?: 'ok' | 'warn' | 'bad' }) {
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      {tone && (
        <span
          aria-hidden
          className={
            tone === 'ok'
              ? 'size-[7px] rounded-full bg-success'
              : tone === 'warn'
                ? 'size-[7px] rounded-full bg-warning'
                : 'size-[7px] rounded-full bg-destructive'
          }
        />
      )}
      {children}
    </span>
  );
}
