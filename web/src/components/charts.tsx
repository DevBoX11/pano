import * as React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useMotionPrefs } from '@/lib/motion';
import { cn } from '@/lib/utils';

/**
 * Grafik renkleri tema değişkenlerinden gelir: açık/koyu tema ve vurgu rengiyle birlikte değişir.
 * Yeni tasarımda (evo) `--chart-*` grafik için doğrulanmış tonları verir (dataviz validate_palette: koyu temada
 * açıklık bandı, açık temada kontrast); tanımlı değilse arayüz rengi kullanılır. Ayrıntı docs/DESIGN.md "Grafikler".
 */
export const C = {
  primary: 'hsl(var(--chart-primary, var(--primary)))',
  success: 'hsl(var(--chart-success, var(--success)))',
  warning: 'hsl(var(--chart-warning, var(--warning)))',
  danger: 'hsl(var(--chart-danger, var(--destructive)))',
  info: 'hsl(var(--chart-info, var(--info)))',
  pink: 'hsl(var(--chart-pink, var(--pink)))',
  teal: 'hsl(var(--chart-teal, var(--teal)))',
  orange: 'hsl(var(--chart-orange, var(--orange)))',
  muted: 'hsl(var(--muted-foreground) / .35)',
};
export type Hue = keyof typeof C;
export type Serie = { key: string; label: string; color: Hue };

const AXIS = { fontSize: 11, fill: 'hsl(var(--muted-foreground))' };
const GRID = 'hsl(var(--border))';
/** evo: ızgara tek piksel, düz ve geri planda (dataviz: kesik ızgara yok) */
const GRID_EVO = 'hsl(var(--foreground) / .07)';
/** evo: işaretlerin etrafındaki 2 px yüzey halkası */
const SURFACE = 'hsl(var(--card))';

/**
 * Veri animasyonu (emil-design-eng: sık görülen ekran, kısa; impeccable: veri değişince yeniden çizme, akarak dön).
 * Hareketi azaltılmışsa animasyon yok.
 */
function useChartMotion() {
  const { evo, reduce } = useMotionPrefs();
  // İlk çizim animasyonsuz (sayfa günde onlarca kez açılır); yalnız veri değişince akar
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => setReady(true), []);
  if (!evo) return { evo, anim: {} };
  return {
    evo,
    // --ease-out token'ı (docs/MOTION.md); Recharts cubic-bezier dizesini kabul eder
    anim: { isAnimationActive: ready && !reduce, animationDuration: 240, animationEasing: 'cubic-bezier(0.23, 1, 0.32, 1)' as any },
  };
}

function Tip({ active, payload, label, series, unit, line, stacked }: any) {
  const { evo } = useMotionPrefs();
  if (!active || !payload?.length) return null;
  if (evo) {
    // dataviz: önce değer (güçlü), sonra ad (ikincil); çizgi grafikte kısa çizgi anahtarı, sütunda kare
    return (
      <div className="lg mat-overlay min-w-[160px] rounded-[12px] px-3 py-2.5 text-xs">
        {label != null && <div className="mb-1.5 text-[11.5px] text-muted-foreground">{label}</div>}
        <div className="grid gap-1">
          {(stacked ? [...payload].reverse() : payload).map((p: any) => {
            const s = (series as Serie[] | undefined)?.find(x => x.key === p.dataKey);
            const color = s ? C[s.color] : p.payload?.fill || p.color;
            return (
              <div key={p.dataKey ?? p.name} className="flex items-center gap-2">
                <span aria-hidden className={line ? 'h-0.5 w-2.5 rounded-full' : 'size-2 rounded-[2px]'} style={{ background: color }} />
                <span className="text-muted-foreground">{s?.label || p.name}</span>
                <b className="ml-auto pl-4 text-[13px] font-semibold tabular-nums text-foreground">
                  {p.value}
                  {unit || ''}
                </b>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div className="lg lg-thick min-w-[150px] rounded-[10px] px-3.5 py-2.5 text-xs">
      {label != null && <div className="mb-1.5 font-semibold text-foreground">{label}</div>}
      <div className="grid gap-1">
        {payload.map((p: any) => {
          const s = (series as Serie[] | undefined)?.find(x => x.key === p.dataKey);
          return (
            <div key={p.dataKey ?? p.name} className="flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ background: s ? C[s.color] : p.payload?.fill || p.color }} />
              <span className="text-muted-foreground">{s?.label || p.name}</span>
              <b className="ml-auto pl-3 tabular-nums text-foreground">
                {p.value}
                {unit || ''}
              </b>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Ekran okuyucu için grafiğin tablo karşılığı (dataviz: her grafiğin tablo görünümü olur; ipucu tek yol değildir).
 * Yalnız yeni tasarımda; görünmez.
 */
function DataTable({ caption, data, series, x, unit }: { caption: string; data: any[]; series: Serie[]; x: string; unit?: string }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">{''}</th>
          {series.map(s => (
            <th key={s.key} scope="col">
              {s.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.map((d, i) => (
          <tr key={i}>
            <th scope="row">{String(d[x])}</th>
            {series.map(s => (
              <td key={s.key}>
                {d[s.key] ?? 0}
                {unit || ''}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** line: çizgi grafiğin göstergesi kısa çizgi anahtarı kullanır (dataviz: gösterge işareti yansıtır) */
export function Legend({ series, className, line }: { series: { label: string; color: Hue; value?: React.ReactNode }[]; className?: string; line?: boolean }) {
  return (
    <ul className={cn('flex flex-wrap gap-x-4 gap-y-1.5 text-xs', className)}>
      {series.map(s => (
        <li key={s.label} className="flex items-center gap-1.5 text-muted-foreground">
          <span className={line ? 'h-0.5 w-3 rounded-full' : 'size-2.5 rounded-[3px]'} style={{ background: C[s.color] }} />
          {s.label}
          {s.value != null && <b className="tabular-nums text-foreground">{s.value}</b>}
        </li>
      ))}
    </ul>
  );
}

/** Dolgulu çizgi grafik (zaman içinde değişim). */
export function AreaTrend({ data, series, x, height = 240 }: { data: any[]; series: Serie[]; x: string; height?: number }) {
  const id = React.useId().replace(/:/g, '');
  const { evo, anim } = useChartMotion();
  const label = `Çizgi grafik: ${series.map(s => s.label).join(', ')}`;
  const last = data.length - 1;
  return (
    <>
      <div style={{ height }} role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: evo ? 10 : 8, left: -22, bottom: 0 }}>
            <defs>
              {series.map(s => (
                <linearGradient key={s.key} id={`${id}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  {/* evo: renk sisi (~%10), doygun blok değil */}
                  <stop offset="0%" stopColor={C[s.color]} stopOpacity={evo ? 0.14 : 0.28} />
                  <stop offset="100%" stopColor={C[s.color]} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid stroke={evo ? GRID_EVO : GRID} strokeDasharray={evo ? undefined : '4 4'} vertical={false} />
            <XAxis dataKey={x} tick={AXIS} tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
            <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} width={48} />
            <Tooltip
              content={<Tip series={series} line={evo} />}
              cursor={evo ? { stroke: 'hsl(var(--foreground) / .18)', strokeWidth: 1 } : { stroke: GRID, strokeWidth: 1 }}
              isAnimationActive={!evo}
            />
            {series.map(s => (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                stroke={C[s.color]}
                strokeWidth={evo ? 2 : 2.5}
                strokeLinecap={evo ? 'round' : undefined}
                strokeLinejoin={evo ? 'round' : undefined}
                fill={`url(#${id}-${s.key})`}
                // evo: son değerde yüzey halkalı uç noktası (dataviz: çizgide değer sonda)
                dot={
                  evo
                    ? (p: any) =>
                        p.index === last ? (
                          <circle key={p.key} cx={p.cx} cy={p.cy} r={4} fill={C[s.color]} stroke={SURFACE} strokeWidth={2} />
                        ) : (
                          <g key={p.key} />
                        )
                    : false
                }
                activeDot={{ r: evo ? 4.5 : 4, strokeWidth: 2, stroke: evo ? SURFACE : 'hsl(var(--card))', fill: C[s.color] }}
                {...anim}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {evo && <DataTable caption={label} data={data} series={series} x={x} />}
    </>
  );
}

/** Sütun grafik; stacked ise seriler üst üste biner. */
/** yFormat verilirse dikey eksen etiketleri onunla yazılır (ör. para için kısaltma: "1,9 B"); unit ipucunda değerin yanına eklenir. */
export function Bars({
  data,
  series,
  x,
  height = 240,
  stacked,
  yFormat,
  unit,
}: {
  data: any[];
  series: Serie[];
  x: string;
  height?: number;
  stacked?: boolean;
  yFormat?: (v: number) => string;
  unit?: string;
}) {
  const { evo, anim } = useChartMotion();
  const label = `Sütun grafik: ${series.map(s => s.label).join(', ')}`;
  /** evo: üst üste binen dilimlerin arasında 2 px gerçek boşluk (çizgi değil; dataviz "surface gap") */
  const gapShape = (p: any) => <Rectangle {...p} height={Math.max(0, p.height - 2)} />;
  /** üzerine gelince hafif açılır; boşluk korunur */
  const activeShape = (gap: boolean) => (p: any) => <Rectangle {...p} height={gap ? Math.max(0, p.height - 2) : p.height} fillOpacity={0.85} />;
  return (
    <>
      <div style={{ height }} role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: yFormat ? -8 : -22, bottom: 0 }} barCategoryGap={evo ? '32%' : '28%'} barGap={evo ? 2 : 3}>
            <CartesianGrid stroke={evo ? GRID_EVO : GRID} strokeDasharray={evo ? undefined : '4 4'} vertical={false} />
            <XAxis dataKey={x} tick={AXIS} tickLine={false} axisLine={false} tickMargin={8} minTickGap={8} />
            <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} width={48} tickFormatter={yFormat} />
            <Tooltip
              content={<Tip series={series} unit={unit} stacked={stacked} />}
              cursor={evo ? ({ fill: 'hsl(var(--foreground) / .045)', radius: 6 } as any) : { fill: 'hsl(var(--muted) / .7)' }}
              isAnimationActive={!evo}
            />
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                stackId={stacked ? 'a' : undefined}
                fill={C[s.color]}
                maxBarSize={evo ? 24 : 28}
                // evo: veri ucu 4 px yuvarlak, taban kare
                radius={stacked ? (i === series.length - 1 ? (evo ? [4, 4, 0, 0] : [5, 5, 0, 0]) : [0, 0, 0, 0]) : evo ? [4, 4, 0, 0] : [5, 5, 0, 0]}
                shape={evo && stacked && i > 0 ? gapShape : undefined}
                activeBar={evo ? activeShape(!!stacked && i > 0) : undefined}
                {...anim}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {evo && <DataTable caption={label} data={data} series={series} x={x} unit={unit} />}
    </>
  );
}

/** Halka grafik; ortasında toplam ya da yüzde gösterir. */
export function Donut({
  data,
  size = 180,
  center,
  sub,
}: {
  data: { label: string; value: number; color: Hue }[];
  size?: number;
  center?: React.ReactNode;
  sub?: React.ReactNode;
}) {
  const { evo, anim } = useChartMotion();
  const total = data.reduce((a, d) => a + d.value, 0);
  const shown = total ? data.filter(d => d.value > 0) : [{ label: 'Veri yok', value: 1, color: 'muted' as Hue }];
  // evo: boş hâl, gri veri diliminden (ör. "Yapılacak") ayrışsın
  const emptyFill = evo && !total ? 'hsl(var(--foreground) / .06)' : undefined;
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Halka grafik: ${data.map(d => `${d.label} ${d.value}`).join(', ')}`}
    >
      {/* Grafiğin anlamı üstteki aria-label'da; çizim parçaları ekran okuyucudan gizlenir */}
      <div aria-hidden className="size-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            {total > 0 && <Tooltip content={<Tip />} isAnimationActive={!evo} />}
            <Pie
              data={shown}
              dataKey="value"
              nameKey="label"
              rootTabIndex={-1}
              // evo: daha ince halka (ince işaret), dilimler arasında yüzey boşluğu
              innerRadius={evo ? '76%' : '68%'}
              outerRadius="100%"
              paddingAngle={shown.length > 1 ? (evo ? 2.5 : 3) : 0}
              cornerRadius={evo ? 4 : 5}
              stroke="none"
              startAngle={90}
              endAngle={-270}
              {...anim}
            >
              {shown.map(d => (
                <Cell key={d.label} fill={emptyFill ?? C[d.color]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="pointer-events-none absolute inset-0 grid place-content-center justify-items-center gap-0.5 text-center">
        {/* dataviz: büyük tek sayıda orantılı rakam (tabular-nums yalnız sütunlarda) */}
        <span className={cn('text-2xl font-semibold leading-none tracking-tight', !evo && 'tabular-nums')}>{center ?? total}</span>
        {sub && <span className="text-[11px] text-muted-foreground">{sub}</span>}
      </div>
    </div>
  );
}

/** Yarım daire gösterge (0-100). */
export function Gauge({ value, color = 'primary', size = 160, label }: { value: number; color?: Hue; size?: number; label?: React.ReactNode }) {
  const { evo, anim } = useChartMotion();
  const v = Math.max(0, Math.min(100, value));
  // evo: iz, dolgunun aynı renginin açık tonu (dataviz "meter": durum bütün çubukta okunur)
  const track = evo ? `color-mix(in srgb, ${C[color]} 16%, transparent)` : 'hsl(var(--muted))';
  return (
    <div className="grid shrink-0 justify-items-center gap-1.5" role="img" aria-label={`Gösterge: yüzde ${Math.round(v)}`}>
      <div className="relative" style={{ width: size, height: size * 0.6 }}>
        <div className="absolute inset-x-0 top-0" style={{ height: size }} aria-hidden>
          <ResponsiveContainer width="100%" height="100%">
            <RadialBarChart data={[{ v }]} innerRadius={evo ? '82%' : '78%'} outerRadius="100%" startAngle={200} endAngle={-20} barSize={evo ? 10 : 12}>
              <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
              <RadialBar dataKey="v" cornerRadius={8} fill={C[color]} background={{ fill: track }} {...anim} />
            </RadialBarChart>
          </ResponsiveContainer>
        </div>
        <span
          className={cn(
            'pointer-events-none absolute inset-x-0 bottom-1 text-center text-[26px] font-semibold leading-none tracking-tight',
            !evo && 'tabular-nums',
          )}
        >
          %{Math.round(v)}
        </span>
      </div>
      {label && <span className="text-xs text-muted-foreground">{label}</span>}
    </div>
  );
}

/** Kart içi küçük eğilim çizgisi. */
export function Spark({ data, color = 'primary', height = 44 }: { data: number[]; color?: Hue; height?: number }) {
  const id = React.useId().replace(/:/g, '');
  const { evo } = useMotionPrefs();
  const rows = (data.length > 1 ? data : [0, 0]).map((v, i) => ({ i, v }));
  return (
    <div style={{ height }} aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 4, right: evo ? 4 : 0, left: 0, bottom: evo ? 4 : 0 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C[color]} stopOpacity={evo ? 0.16 : 0.3} />
              <stop offset="100%" stopColor={C[color]} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="v"
            stroke={C[color]}
            strokeWidth={2}
            strokeLinecap={evo ? 'round' : undefined}
            fill={`url(#${id})`}
            dot={
              evo
                ? (p: any) =>
                    p.index === rows.length - 1 ? (
                      <circle key={p.key} cx={p.cx} cy={p.cy} r={3} fill={C[color]} stroke={SURFACE} strokeWidth={2} />
                    ) : (
                      <g key={p.key} />
                    )
                : false
            }
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
