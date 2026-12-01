import { useMemo } from 'react';
import { ChartBar, ChartPieSlice, CheckCircle, DownloadSimple, FilePdf, Scales, WarningCircle } from '@phosphor-icons/react';
import { useMotionPrefs } from '@/lib/motion';
import { pdfToast } from '@/lib/pdf';
import { mizanPdf } from './pdf';
import { cn, download, todayIso } from '@/lib/utils';
import { Bars, C, Donut, Legend, type Hue } from '@/components/charts';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, Empty } from '@/components/ui/misc';
import { AccountIcon } from './parts';
import { balance, money, monthly, parentCode, type FinData } from './model';

const COMPACT = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 });
const HUES: Hue[] = ['pink', 'orange', 'primary', 'info', 'teal', 'warning', 'muted'];
/** evo: komşu dilimler renk körlüğünde de ayrışan sıra (dataviz validate_palette, açık ve koyu tema) */
const HUES_EVO: Hue[] = ['pink', 'primary', 'orange', 'info', 'teal', 'warning', 'muted'];
/** evo: gelir camgöbeği, gider pembe (yeşil-pembe kırmızı-yeşil renk körlüğünde ayırt edilmiyordu) */

/** Özet: aylık gelir-gider grafiği, giderlerin dağılımı ve mizan. */
export function SummaryPanel({ data, by }: { data: FinData; by?: string }) {
  const { evo } = useMotionPrefs();
  const hues = evo ? HUES_EVO : HUES;
  const incomeHue: Hue = evo ? 'teal' : 'success';
  const months = useMemo(() => monthly(data.entries, 12), [data.entries]);
  // Giderlerin dağılımı: en alt gider hesapları, büyükten küçüğe; altıdan sonrası "Diğer"
  const spread = useMemo(() => {
    const leaves = data.accounts
      .filter(a => a.type === 'expense' && !data.accounts.some(b => parentCode(b.code) === a.code))
      .map(a => ({ a, v: balance(data.accounts, a.code) }))
      .filter(x => x.v > 0)
      .sort((x, y) => y.v - x.v);
    const top = leaves.slice(0, 6),
      rest = leaves.slice(6).reduce((s, x) => s + x.v, 0);
    return [
      ...top.map((x, i) => ({ label: `${x.a.code} ${x.a.name}`, value: Math.round(x.v), color: hues[i] })),
      ...(rest > 0 ? [{ label: 'Diğer', value: Math.round(rest), color: 'muted' as Hue }] : []),
    ];
  }, [data.accounts, hues]);
  const spent = spread.reduce((s, x) => s + x.value, 0);
  // Mizan: hareket görmüş her hesap; borç ve alacak toplamları eşit olmalı
  const rows = useMemo(
    () =>
      data.accounts
        .filter(a => a.debit || a.credit)
        .map(a => ({ a, d: a.debit, c: a.credit, bd: Math.max(0, a.debit - a.credit), bc: Math.max(0, a.credit - a.debit) })),
    [data.accounts],
  );
  const T = rows.reduce((s, r) => ({ d: s.d + r.d, c: s.c + r.c, bd: s.bd + r.bd, bc: s.bc + r.bc }), { d: 0, c: 0, bd: 0, bc: 0 });
  const balanced = Math.abs(T.d - T.c) < 0.005;
  const csv = () => {
    const n = (v: number) => v.toFixed(2).replace('.', ',');
    const lines = [
      ['Hesap kodu', 'Hesap', 'Borç', 'Alacak', 'Borç bakiye', 'Alacak bakiye'],
      ...rows.map(r => [r.a.code, r.a.name, n(r.d), n(r.c), n(r.bd), n(r.bc)]),
      ['', 'Toplam', n(T.d), n(T.c), n(T.bd), n(T.bc)],
    ];
    download(`panel-mizan-${todayIso()}.csv`, '﻿' + lines.map(l => l.join(';')).join('\r\n'), 'text/csv');
  };

  return (
    <div className="grid gap-5">
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader title="Aylık gelir ve gider" sub="Son 12 ay, TL, iptaller hariç" icon={ChartBar} tone="primary">
            <Legend
              series={[
                { label: 'Gelir', color: incomeHue },
                { label: 'Gider', color: 'pink' },
              ]}
            />
          </CardHeader>
          <CardBody>
            <Bars
              data={months}
              x="label"
              series={[
                { key: 'income', label: 'Gelir', color: incomeHue },
                { key: 'expense', label: 'Gider', color: 'pink' },
              ]}
              height={240}
              yFormat={v => COMPACT.format(v)}
              unit=" ₺"
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Giderler nereye gidiyor?" sub="Tüm zamanlar, alt hesaplara göre" icon={ChartPieSlice} tone="pink" />
          <CardBody>
            {spread.length ? (
              <div className="grid justify-items-center gap-4">
                <Donut data={spread} size={170} center={money(spent).replace(/,\d+$/, '')} sub="toplam gider" />
                <ul className="grid w-full gap-1.5 text-[12.5px]">
                  {spread.map(s => (
                    <li key={s.label} className="flex items-center gap-2">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: C[s.color] }} />
                      <span className="min-w-0 flex-1 truncate">{s.label}</span>
                      <b className="font-medium tabular-nums">{money(s.value)}</b>
                      <span className="w-10 text-right text-muted-foreground tabular-nums">%{Math.round((s.value / spent) * 100)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <Empty icon={ChartPieSlice} title="Henüz gider yok" />
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Mizan" sub="Her hesabın borç ve alacak toplamı (TL)" icon={Scales} tone="teal">
          <div className="flex items-center gap-2">
            {rows.length > 0 &&
              (balanced ? (
                <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-success">
                  <CheckCircle weight="fill" />
                  Dengede
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-destructive">
                  <WarningCircle weight="fill" />
                  Denk değil
                </span>
              ))}
            <Button variant="secondary" size="sm" disabled={!rows.length} onClick={csv}>
              <DownloadSimple />
              CSV
            </Button>
            <Button variant="secondary" size="sm" disabled={!rows.length} onClick={() => pdfToast(() => mizanPdf(data, by))}>
              <FilePdf />
              PDF
            </Button>
          </div>
        </CardHeader>
        {!rows.length ? (
          <Empty icon={Scales} title="Mizan boş" className="py-10">
            Kayıt girdikçe hesapların borç ve alacakları burada toplanır.
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="ui-table min-w-[720px] tabular-nums">
              <thead>
                <tr>
                  <th>Hesap</th>
                  <th className="text-right">Borç</th>
                  <th className="text-right">Alacak</th>
                  <th className="text-right">Borç bakiye</th>
                  <th className="text-right">Alacak bakiye</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.a.code}>
                    <td>
                      <span className="flex items-center gap-2.5">
                        <AccountIcon icon={r.a.icon} type={r.a.type} size="sm" />
                        <b className="font-semibold">{r.a.code}</b>
                        <span className="text-foreground">{r.a.name}</span>
                      </span>
                    </td>
                    <td className="text-right">{r.d ? money(r.d) : ''}</td>
                    <td className="text-right">{r.c ? money(r.c) : ''}</td>
                    <td className="text-right font-medium text-foreground">{r.bd ? money(r.bd) : ''}</td>
                    <td className="text-right font-medium text-foreground">{r.bc ? money(r.bc) : ''}</td>
                  </tr>
                ))}
                <tr className={cn('font-semibold text-foreground', !balanced && 'text-destructive')}>
                  <td>Toplam</td>
                  <td className="text-right">{money(T.d)}</td>
                  <td className="text-right">{money(T.c)}</td>
                  <td className="text-right">{money(T.bd)}</td>
                  <td className="text-right">{money(T.bc)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
