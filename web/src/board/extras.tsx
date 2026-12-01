import { memo } from 'react';
import { getStroke } from 'perfect-freehand';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, XAxis, YAxis } from 'recharts';
import { C } from '@/components/charts';
import type { Card, ChartData, Stroke } from './model';

/** Kalem izini dolu bir şekle çevirir (basınca göre kalınlaşan, yumuşak çizgi). */
export function strokePath(pts: Stroke['pts'], size: number) {
  const outline = getStroke(pts as number[][], {
    size: size * 1.6,
    thinning: 0.55,
    smoothing: 0.6,
    streamline: 0.45,
    simulatePressure: pts.every(p => p[2] === undefined || p[2] === 0.5),
  });
  if (!outline.length) return '';
  const d = outline.reduce(
    (acc: (string | number)[], [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ['M', ...outline[0], 'Q'],
  );
  return d.join(' ') + ' Z';
}

export const DrawView = memo(function DrawView({ c }: { c: Card }) {
  return (
    <svg width={c.w} height={c.h} className="pointer-events-none block overflow-visible">
      {(c.strokes || []).map((s, i) => (
        <path key={i} d={strokePath(s.pts, s.size)} fill={s.color} />
      ))}
    </svg>
  );
});

const SERIES = [C.primary, C.success, C.orange, C.pink, C.info, C.teal, C.warning, C.danger];
const AXIS = { fontSize: 10.5, fill: 'hsl(var(--muted-foreground))' };

/** Grafik kartı: kart boyutuna göre çizilir (Recharts). */
export const ChartView = memo(function ChartView({ c }: { c: Card }) {
  const data: ChartData = c.chart || { kind: 'bar', rows: [] };
  const rows = data.rows.map(r => ({ name: r.label, value: Number(r.value) || 0 }));
  const w = Math.max(60, c.w - 20),
    h = Math.max(40, c.h - 48);
  const common = { width: w, height: h, data: rows, margin: { top: 6, right: 8, bottom: 0, left: -18 } };
  const axes = (
    <>
      <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
      <XAxis dataKey="name" tick={AXIS} tickLine={false} axisLine={false} interval={0} />
      <YAxis tick={AXIS} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
    </>
  );
  return (
    <div className="grid h-full grid-rows-[auto_1fr] gap-1 px-2.5 pb-2 pt-2.5">
      <div className="truncate px-1 text-[14px] font-semibold">{c.title || 'Grafik'}</div>
      {!rows.length ? (
        <div className="grid place-items-center text-xs text-muted-foreground">Veri eklemek için çift tıkla</div>
      ) : data.kind === 'pie' ? (
        <div role="img" aria-label={`Pasta grafik: ${rows.map(r => `${r.name} ${r.value}`).join(', ')}`}>
          <div aria-hidden>
            <PieChart width={w} height={h}>
              <Pie
                data={rows}
                dataKey="value"
                nameKey="name"
                rootTabIndex={-1}
                innerRadius="45%"
                outerRadius="90%"
                paddingAngle={2}
                stroke="none"
                isAnimationActive={false}
                label={({ name }) => name}
                labelLine={false}
                fontSize={10.5}
              >
                {rows.map((_, i) => (
                  <Cell key={i} fill={SERIES[i % SERIES.length]} />
                ))}
              </Pie>
            </PieChart>
          </div>
        </div>
      ) : data.kind === 'line' ? (
        <LineChart {...common}>
          {axes}
          <Line dataKey="value" stroke={C.primary} strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
        </LineChart>
      ) : data.kind === 'area' ? (
        <AreaChart {...common}>
          {axes}
          <Area dataKey="value" stroke={C.primary} fill={C.primary} fillOpacity={0.18} strokeWidth={2.5} isAnimationActive={false} />
        </AreaChart>
      ) : (
        <BarChart {...common}>
          {axes}
          <Bar dataKey="value" radius={[6, 6, 0, 0]} isAnimationActive={false}>
            {rows.map((_, i) => (
              <Cell key={i} fill={SERIES[i % SERIES.length]} />
            ))}
          </Bar>
        </BarChart>
      )}
    </div>
  );
});
