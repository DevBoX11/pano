/* Görev bitince kısa konfeti. Sistem "hareketi azalt" diyorsa ya da kullanıcı kapattıysa gösterilmez. */
import { lsGet, lsSet } from '@/lib/utils';

const KEY = 'moganbox-celebrate';
export const celebrateOn = () => lsGet(KEY) !== '0';
export const setCelebrate = (on: boolean) => lsSet(KEY, on ? '1' : '0');

export function confetti(from?: { x: number; y: number }) {
  if (!celebrateOn()) return;
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  } catch {
    /* yok */
  }
  const c = document.createElement('canvas');
  c.setAttribute('aria-hidden', 'true');
  c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:90';
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr;
  c.height = innerHeight * dpr;
  document.body.appendChild(c);
  const g = c.getContext('2d');
  if (!g) {
    c.remove();
    return;
  }
  g.scale(dpr, dpr);
  const ox = from?.x ?? innerWidth / 2,
    oy = from?.y ?? innerHeight / 3;
  const hues = [150, 205, 38, 330, 262];
  const bits = Array.from({ length: 70 }, () => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9,
      v = 6 + Math.random() * 7;
    return {
      x: ox,
      y: oy,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      r: Math.random() * 6,
      vr: (Math.random() - 0.5) * 0.4,
      w: 5 + Math.random() * 5,
      h: 8 + Math.random() * 6,
      hue: hues[Math.floor(Math.random() * hues.length)],
    };
  });
  const t0 = performance.now();
  const step = (t: number) => {
    const k = (t - t0) / 1100;
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of bits) {
      p.vy += 0.32;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.r);
      g.globalAlpha = Math.max(0, 1 - k * k);
      g.fillStyle = `hsl(${p.hue} 75% 58%)`;
      g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      g.restore();
    }
    if (k < 1) requestAnimationFrame(step);
    else c.remove();
  };
  requestAnimationFrame(step);
}
