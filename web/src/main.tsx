import { StrictMode } from 'react';
import type * as React from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import 'react-day-picker/style.css';
import './index.css';
import './board/board.css';
import { App } from './App';
import { ShareApp } from './ShareApp';
import { TooltipProvider } from '@/components/ui/menu';
import { ErrorBoundary } from '@/components/ErrorState';
import { initEvo, useMotionPrefs } from '@/lib/motion';

/** Paylaşım bağlantısı: ?s=<40 haneli anahtar> */
const SHARE = /^[a-f0-9]{40}$/.test((new URLSearchParams(location.search).get('s') || '').toLowerCase())
  ? new URLSearchParams(location.search).get('s')!.toLowerCase()
  : '';

// Yeni materyal ve hareket (Liquid Glass evrimi): ?evo=1 açar, ?evo=0 kapatır
initEvo();

/** motion becerisi: kökte MotionConfig reducedMotion="user" (yeni tasarımda); hareketi azaltanlarda kayma/ölçek kapanır, opaklık ve renk kalır. */
function MotionRoot({ children }: { children: React.ReactNode }) {
  const { evo } = useMotionPrefs();
  return <MotionConfig reducedMotion={evo ? 'user' : 'never'}>{children}</MotionConfig>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LazyMotion features={domAnimation} strict>
      <MotionRoot>
        <TooltipProvider>
          <ErrorBoundary>{SHARE ? <ShareApp token={SHARE} /> : <App />}</ErrorBoundary>
          <Toaster
            position="bottom-center"
            offset={24}
            gap={10}
            style={
              {
                '--normal-bg': 'hsl(var(--glass) / .78)',
                '--normal-border': 'hsl(0 0% 100% / var(--rim))',
                '--normal-text': 'hsl(var(--foreground))',
                '--border-radius': '22px',
              } as React.CSSProperties
            }
            toastOptions={{
              classNames: {
                toast: 'font-sans backdrop-blur-2xl backdrop-saturate-150 !shadow-lift',
                success: '[&_[data-icon]]:text-success',
                error: '[&_[data-icon]]:text-destructive',
              },
            }}
          />
        </TooltipProvider>
      </MotionRoot>
    </LazyMotion>
  </StrictMode>,
);
// Cam yüzeylerde imleci izleyen ışık (.lg-live): konum CSS değişkenlerine yazılır, kare başına en çok bir kez
if (matchMedia('(hover: hover)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  let raf = 0;
  document.addEventListener(
    'pointermove',
    e => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const el = (e.target as Element | null)?.closest?.('.lg-live') as HTMLElement | null;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${e.clientX - r.left}px`);
        el.style.setProperty('--my', `${e.clientY - r.top}px`);
      });
    },
    { passive: true },
  );
}
// Yükleme denetimi (index.php kurtarma ekranı bunu bekler)
(window as any).__panoOk = 1;
