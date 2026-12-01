import { useEffect, useRef } from 'react';
import type { BoardStore } from './store';

/** Küçük harita: bütün panonun kuşbakışı ve ekranda görünen alanın çerçevesi. Tıklayıp sürükleyerek gezilir. */
export function Minimap({ store }: { store: BoardStore }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const geo = useRef<{ x1: number; y1: number; sc: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    let raf = 0;
    const paint = () => {
      const cv = ref.current;
      if (!cv) return;
      const W = 200,
        H = 130,
        dpr = window.devicePixelRatio || 1;
      if (cv.width !== W * dpr) {
        cv.width = W * dpr;
        cv.height = H * dpr;
      }
      const ctx = cv.getContext('2d')!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const r = store.stageRect(),
        { x, y, z } = store.view;
      const vx1 = -x / z,
        vy1 = -y / z,
        vx2 = vx1 + r.width / z,
        vy2 = vy1 + r.height / z;
      let x1 = vx1,
        y1 = vy1,
        x2 = vx2,
        y2 = vy2;
      for (const c of store.cards) {
        if (store.hidden.has(c.id)) continue;
        x1 = Math.min(x1, c.x);
        y1 = Math.min(y1, c.y);
        x2 = Math.max(x2, c.x + c.w);
        y2 = Math.max(y2, c.y + c.h);
      }
      x1 -= 60;
      y1 -= 60;
      x2 += 60;
      y2 += 60;
      const sc = Math.min(W / (x2 - x1), H / (y2 - y1)),
        ox = (W - (x2 - x1) * sc) / 2,
        oy = (H - (y2 - y1) * sc) / 2;
      geo.current = { x1, y1, sc, ox, oy };
      const css = getComputedStyle(document.documentElement);
      const accent = `hsl(${css.getPropertyValue('--primary').trim()})`,
        muted = `hsl(${css.getPropertyValue('--muted-foreground').trim()})`;
      for (const c of store.cards) {
        ctx.globalAlpha = c.type === 'frame' ? 0.28 : c.type === 'color' ? 0.95 : 0.5;
        ctx.fillStyle = c.type === 'frame' ? `hsl(${c.hue ?? 160} 45% 55%)` : c.type === 'color' ? c.color || muted : c.root ? accent : muted;
        ctx.beginPath();
        ctx.roundRect(ox + (c.x - x1) * sc, oy + (c.y - y1) * sc, Math.max(2, c.w * sc), Math.max(2, c.h * sc), 1.5);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(ox + (vx1 - x1) * sc, oy + (vy1 - y1) * sc, (vx2 - vx1) * sc, (vy2 - vy1) * sc, 3);
      ctx.stroke();
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(paint);
    };
    schedule();
    const a = store.subscribe(schedule),
      b = store.subscribeView(schedule);
    window.addEventListener('resize', schedule);
    return () => {
      a();
      b();
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(raf);
    };
  }, [store]);

  const jump = (e: React.PointerEvent) => {
    const g = geo.current;
    if (!g) return;
    const b = ref.current!.getBoundingClientRect(),
      r = store.stageRect();
    const wx = g.x1 + (e.clientX - b.left - g.ox) / g.sc,
      wy = g.y1 + (e.clientY - b.top - g.oy) / g.sc;
    store.setView({ ...store.view, x: r.width / 2 - wx * store.view.z, y: r.height / 2 - wy * store.view.z });
  };
  return (
    <canvas
      ref={ref}
      data-ui
      aria-label="Küçük harita"
      className="lg block h-[130px] w-[200px] cursor-pointer rounded-[18px]"
      onPointerDown={e => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        jump(e);
      }}
      onPointerMove={e => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) jump(e);
      }}
    />
  );
}
