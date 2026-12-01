import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Coins, Download, Plus, Table as TableIcon, Trash, Warning, CheckCircle } from '@phosphor-icons/react';
import { AreaTrend, Bars, type Serie } from '@/components/charts';
import { downloadXlsx } from '@/lib/excel';
import { colKey, COL_TYPES, computeTable, evalFormula, SEASONS, simulate, type Col, type ColType, type Gdd, type Row, type Table } from '@/lib/gdd';
import { cn, download, uid } from '@/lib/utils';
import { chip as evoChip } from '@/components/ui/filter';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, Note } from '@/components/ui/misc';
import type { Up } from './FeatureCard';

const cellCls =
  'h-8 w-full min-w-[72px] rounded-[8px] bg-transparent px-2 text-[13px] outline-none hover:bg-foreground/[.04] focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-ring';
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v));

function tableJson(t: Table) {
  return JSON.stringify({ name: t.unity, rows: t.rows.map(r => Object.fromEntries([['id', r.id], ...t.cols.map(c => [c.key, r[c.key] ?? ''])])) }, null, 2);
}
function tableCsv(t: Table) {
  const q = (v: unknown) => {
    const s = String(v ?? '');
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [['id', ...t.cols.map(c => c.key)], ...t.rows.map(r => [r.id, ...t.cols.map(c => r[c.key] ?? '')])].map(l => l.map(q).join(',')).join('\n');
}

/** Oyun tablosunu Excel'e aktarır; formül sütunları hesaplanmış değerleriyle gelir. */
function excelTable(t: Table) {
  const c = computeTable(t);
  const fmt = (x: Col) => (x.type === 'number' || x.type === 'formula' ? ('num' as const) : ('text' as const));
  toast.promise(
    downloadXlsx(t.unity || t.name, [
      {
        name: t.name,
        title: `${t.name} · Kod adı: ${t.unity}`,
        columns: [{ header: 'id', key: 'id', width: 14 }, ...c.cols.map(x => ({ header: x.name || x.key, key: x.key, fmt: fmt(x), width: 16 }))],
        rows: c.rows.map(r => Object.fromEntries([['id', r.id], ...c.cols.map(x => [x.key, x.type === 'bool' ? (r[x.key] ? 'Evet' : 'Hayır') : r[x.key]])])),
      },
    ]),
    { loading: 'Excel hazırlanıyor…', success: `${t.name} Excel'e aktarıldı.`, error: (e: Error) => e.message },
  );
}

export function EconomyTab({ g, up, readOnly }: { g: Gdd; up: Up; readOnly: boolean }) {
  const tables = g.tables || [];
  const [tid, setTid] = useState(tables[0]?.id || '');
  const t = tables.find(x => x.id === tid) || tables[0];
  return (
    <div className="grid gap-4">
      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <CardHeader
            title="Denge tabloları"
            sub="Sayıların asıl kaynağı. JSON ya da CSV olarak indirip oyun motoruna aktarırsın."
            icon={TableIcon}
            tone="primary"
            className="mr-auto p-0"
          />
          {!readOnly && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const nid = 't' + uid();
                up(d => {
                  d.tables = [
                    ...(d.tables || []),
                    { id: nid, name: 'Yeni tablo', unity: 'NewTable', cols: [{ key: 'ad', name: 'Ad', type: 'text' }], rows: [] },
                  ];
                }, nid);
                setTid(nid);
              }}
            >
              <Plus />
              Tablo
            </Button>
          )}
        </div>
        <div className="mb-3 flex flex-wrap gap-1" role="tablist" aria-label="Tablolar">
          {tables.map(x => (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={t?.id === x.id}
              onClick={() => setTid(x.id)}
              className={cn(
                'h-8 rounded-full px-3.5 text-[13px] font-medium',
                t?.id === x.id ? 'bg-foreground text-background' : 'bg-foreground/[.05] hover:bg-foreground/[.09]',
                evoChip(t?.id === x.id),
              )}
            >
              {x.name} <span className="opacity-60">{x.rows.length}</span>
            </button>
          ))}
        </div>
        {t ? (
          <TableEditor key={t.id} t={t} up={up} readOnly={readOnly} onDeleted={() => setTid(tables.find(x => x.id !== t.id)?.id || '')} />
        ) : (
          <p className="py-8 text-center text-[13px] text-muted-foreground">Tablo yok.</p>
        )}
      </Card>
      <Simulation g={g} up={up} readOnly={readOnly} />
    </div>
  );
}

function TableEditor({ t, up, readOnly, onDeleted }: { t: Table; up: Up; readOnly: boolean; onDeleted: () => void }) {
  const [chartCol, setChartCol] = useState(() => (t.cols.find(c => c.type === 'formula') || t.cols.find(c => c.type === 'number'))?.key || '');
  const [confirm, setConfirm] = useState(false);
  const setT = (fn: (x: Table) => void) =>
    up(d => {
      const i = d.tables?.findIndex(y => y.id === t.id) ?? -1;
      if (i < 0) return;
      const x = structuredClone(d.tables![i]);
      fn(x);
      d.tables![i] = computeTable(x);
    }, t.id);
  const setCell = (rid: string, c: Col, raw: string | boolean) =>
    setT(x => {
      const r = x.rows.find(y => y.id === rid);
      if (!r) return;
      r[c.key] = c.type === 'number' ? (raw === '' ? '' : Number(String(raw).replace(',', '.')) || 0) : c.type === 'bool' ? !!raw : String(raw).slice(0, 300);
    });
  const addCol = () =>
    setT(x => {
      const key = colKey(
        'Yeni alan',
        x.cols.map(c => c.key),
      );
      x.cols.push({ key, name: 'Yeni alan', type: 'number' });
      for (const r of x.rows) r[key] = '';
    });
  const numCols = t.cols.filter(c => c.type === 'number' || c.type === 'formula');
  const label = t.cols.find(c => c.type === 'text')?.key;
  const chart = chartCol ? t.rows.map(r => ({ x: String(label ? r[label] : r.id).slice(0, 14), v: num(r[chartCol]) || 0 })) : [];
  const series: Serie[] = [{ key: 'v', label: t.cols.find(c => c.key === chartCol)?.name || '', color: 'primary' }];
  const badFormula = t.cols.filter(c => c.type === 'formula' && c.formula && t.rows.length && t.rows.every(r => evalFormula(c.formula!, r) === null));

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <label className="flex items-center gap-1.5">
          Ad{' '}
          <input
            className={cn(cellCls, 'w-40 bg-foreground/[.04] font-semibold')}
            readOnly={readOnly}
            value={t.name}
            onChange={e =>
              setT(x => {
                x.name = e.target.value.slice(0, 60);
              })
            }
          />
        </label>
        <label className="flex items-center gap-1.5">
          Kod adı{' '}
          <input
            className={cn(cellCls, 'w-36 bg-foreground/[.04] font-mono')}
            readOnly={readOnly}
            value={t.unity}
            onChange={e =>
              setT(x => {
                x.unity = e.target.value.replace(/[^A-Za-z0-9_]/g, '').slice(0, 40);
              })
            }
          />
        </label>
        <span className="flex-1" />
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            download(`${t.unity}.json`, tableJson(t), 'application/json');
          }}
        >
          <Download />
          JSON
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            download(`${t.unity}.csv`, tableCsv(t), 'text/csv');
          }}
        >
          <Download />
          CSV
        </Button>
        <Button size="sm" variant="ghost" onClick={() => excelTable(t)}>
          <Download />
          Excel
        </Button>
        {!readOnly &&
          (confirm ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                Vazgeç
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  up(d => {
                    d.tables = d.tables!.filter(y => y.id !== t.id);
                  }, t.id);
                  onDeleted();
                  toast.success('Tablo silindi. Belge geçmişinden geri alınabilir.');
                }}
              >
                <Trash />
                Evet, sil
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" className="text-destructive-fg hover:text-destructive-fg" onClick={() => setConfirm(true)}>
              <Trash />
              Tabloyu sil
            </Button>
          ))}
      </div>
      {badFormula.length > 0 && (
        <Note tone="warning" icon={Warning}>
          {badFormula.map(c => c.name).join(', ')} hesaplanamıyor. Formülde sütun anahtarlarını kullan:{' '}
          {t.cols
            .filter(c => c.type !== 'formula' && c.type !== 'text')
            .map(c => c.key)
            .join(', ')}
        </Note>
      )}
      <div className="overflow-x-auto rounded-[8px] ring-1 ring-foreground/[.07]">
        <table className="w-full text-[13px]">
          <thead className="bg-foreground/[.03]">
            <tr>
              {t.cols.map(c => (
                <th key={c.key} className="min-w-[120px] p-1.5 text-left align-top font-medium">
                  <input
                    className={cn(cellCls, 'font-semibold')}
                    readOnly={readOnly}
                    value={c.name}
                    aria-label="Sütun adı"
                    onChange={e =>
                      setT(x => {
                        const k = x.cols.find(y => y.key === c.key);
                        if (k) k.name = e.target.value.slice(0, 40);
                      })
                    }
                  />
                  <div className="flex items-center gap-1 px-1">
                    <code className="text-[11.5px] text-muted-foreground">{c.key}</code>
                    <select
                      className="ml-auto h-6 rounded-[6px] bg-transparent text-[11.5px] text-muted-foreground"
                      disabled={readOnly}
                      value={c.type}
                      aria-label="Sütun türü"
                      onChange={e =>
                        setT(x => {
                          const k = x.cols.find(y => y.key === c.key);
                          if (k) {
                            k.type = e.target.value as ColType;
                            if (k.type === 'formula' && !k.formula) k.formula = '';
                          }
                        })
                      }
                    >
                      {COL_TYPES.map(([v, n]) => (
                        <option key={v} value={v}>
                          {n}
                        </option>
                      ))}
                    </select>
                    {!readOnly && t.cols.length > 1 && (
                      <button
                        type="button"
                        aria-label="Sütunu sil"
                        className="text-muted-foreground hover:text-destructive-fg"
                        onClick={() =>
                          setT(x => {
                            x.cols = x.cols.filter(y => y.key !== c.key);
                            for (const r of x.rows) delete r[c.key];
                          })
                        }
                      >
                        <Trash className="size-3" />
                      </button>
                    )}
                  </div>
                  {c.type === 'formula' && (
                    <input
                      className={cn(cellCls, 'font-mono text-[11.5px]')}
                      readOnly={readOnly}
                      value={c.formula || ''}
                      placeholder="(satis - tohum) / saat"
                      aria-label="Formül"
                      onChange={e =>
                        setT(x => {
                          const k = x.cols.find(y => y.key === c.key);
                          if (k) k.formula = e.target.value.slice(0, 200);
                        })
                      }
                    />
                  )}
                </th>
              ))}
              {!readOnly && (
                <th className="w-10 p-1.5">
                  <button
                    type="button"
                    aria-label="Sütun ekle"
                    className="grid size-8 place-items-center rounded-[8px] hover:bg-foreground/[.06]"
                    onClick={addCol}
                  >
                    <Plus className="size-4" />
                  </button>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {t.rows.map(r => (
              <tr key={r.id} className="group border-t border-foreground/[.05]">
                {t.cols.map(c => (
                  <td key={c.key} className="p-0.5">
                    {c.type === 'formula' ? (
                      <span className="block px-2 py-1.5 text-right font-medium tabular-nums text-primary">
                        {r[c.key] === '' ? '—' : String(r[c.key]).replace('.', ',')}
                      </span>
                    ) : c.type === 'bool' ? (
                      <input
                        type="checkbox"
                        className="mx-2 size-4 accent-[hsl(var(--primary))]"
                        disabled={readOnly}
                        checked={r[c.key] === true}
                        onChange={e => setCell(r.id, c, e.target.checked)}
                        aria-label={c.name}
                      />
                    ) : c.type === 'season' ? (
                      <select
                        className={cellCls}
                        disabled={readOnly}
                        value={String(r[c.key] || '')}
                        onChange={e => setCell(r.id, c, e.target.value)}
                        aria-label={c.name}
                      >
                        <option value="">—</option>
                        {SEASONS.map(([v, n]) => (
                          <option key={v} value={v}>
                            {n}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className={cn(cellCls, c.type === 'number' && 'text-right tabular-nums')}
                        inputMode={c.type === 'number' ? 'decimal' : undefined}
                        readOnly={readOnly}
                        value={String(r[c.key] ?? '')}
                        aria-label={c.name}
                        onChange={e => setCell(r.id, c, e.target.value)}
                      />
                    )}
                  </td>
                ))}
                {!readOnly && (
                  <td className="p-0.5">
                    <button
                      type="button"
                      aria-label="Satırı sil"
                      className="rounded-md p-1.5 text-muted-foreground opacity-0 hover:text-destructive-fg group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                      onClick={() =>
                        setT(x => {
                          x.rows = x.rows.filter(y => y.id !== r.id);
                        })
                      }
                    >
                      <Trash className="size-3.5" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!readOnly && (
        <Button
          variant="ghost"
          size="sm"
          className="w-fit"
          onClick={() =>
            setT(x => {
              const r: Row = { id: 'r' + uid() };
              for (const c of x.cols) r[c.key] = c.type === 'bool' ? false : '';
              x.rows.push(r);
            })
          }
        >
          <Plus />
          Satır ekle
        </Button>
      )}
      {numCols.length > 0 && t.rows.length > 1 && (
        <div className="grid gap-2">
          <div className="flex items-center gap-2 text-[13px]">
            <span className="font-semibold">Karşılaştır:</span>
            <select
              className="h-8 rounded-[8px] bg-foreground/[.05] px-2"
              value={chartCol}
              onChange={e => setChartCol(e.target.value)}
              aria-label="Grafik sütunu"
            >
              {numCols.map(c => (
                <option key={c.key} value={c.key}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <Bars data={chart} series={series} x="x" height={180} />
        </div>
      )}
    </div>
  );
}

function Simulation({ g, up, readOnly }: { g: Gdd; up: Up; readOnly: boolean }) {
  const e = g.economy!;
  const r = useMemo(() => simulate(e), [e]);
  const set = (fn: (x: typeof e) => void) =>
    up(d => {
      if (d.economy) fn(d.economy);
    }, '#economy');
  const data = r.days.map(x => ({ gun: `${x.day}. gün`, bakiye: x.balance, gelir: x.income }));
  const series: Serie[] = [
    { key: 'bakiye', label: 'Elde kalan para', color: 'warning' },
    { key: 'gelir', label: 'Günlük gelir', color: 'success' },
  ];
  const inp =
    'h-8 w-full rounded-[8px] bg-foreground/[.04] px-2 text-[13px] outline-none focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-ring read-only:bg-transparent';
  return (
    <Card className="p-4 sm:p-5">
      <CardHeader
        title="Ekonomi simülasyonu"
        sub="Ortalama bir oyuncu bu gelirle neyi kaçıncı günde açar? Para nereden giriyor, nereye çıkıyor?"
        icon={Coins}
        tone="warning"
        className="mb-4 p-0"
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <div className="grid content-start gap-4">
          <div className="grid grid-cols-2 gap-3 text-[13px]">
            <label className="grid gap-1">
              <span className="font-semibold">Günde oturum</span>
              <input
                type="number"
                min={0}
                max={20}
                step={0.5}
                className={inp}
                readOnly={readOnly}
                value={e.sessions}
                onChange={ev =>
                  set(x => {
                    x.sessions = Math.max(0, Math.min(20, +ev.target.value || 0));
                  })
                }
              />
            </label>
            <label className="grid gap-1">
              <span className="font-semibold">Kaç gün</span>
              <input
                type="number"
                min={7}
                max={365}
                className={inp}
                readOnly={readOnly}
                value={e.days}
                onChange={ev =>
                  set(x => {
                    x.days = Math.max(7, Math.min(365, +ev.target.value || 60));
                  })
                }
              />
            </label>
          </div>
          <div className="grid gap-1.5">
            <span className="text-[12.5px] font-semibold">Para kaynakları (oturum başına)</span>
            {e.income.map(x => (
              <div key={x.id} className="group grid grid-cols-[minmax(0,1.4fr)_minmax(0,.8fr)_minmax(0,.8fr)_auto] items-center gap-1.5">
                <input
                  className={inp}
                  readOnly={readOnly}
                  value={x.name}
                  aria-label="Kaynak"
                  onChange={ev =>
                    set(y => {
                      const k = y.income.find(z => z.id === x.id);
                      if (k) k.name = ev.target.value.slice(0, 60);
                    })
                  }
                />
                <label className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    className={cn(inp, 'text-right')}
                    readOnly={readOnly}
                    value={x.amount}
                    aria-label="Miktar"
                    onChange={ev =>
                      set(y => {
                        const k = y.income.find(z => z.id === x.id);
                        if (k) k.amount = Math.max(0, +ev.target.value || 0);
                      })
                    }
                  />
                </label>
                <label className="flex items-center gap-1 text-[12.5px] text-muted-foreground">
                  +
                  <input
                    type="number"
                    className={cn(inp, 'text-right')}
                    readOnly={readOnly}
                    value={x.growth}
                    aria-label="Günlük artış yüzdesi"
                    onChange={ev =>
                      set(y => {
                        const k = y.income.find(z => z.id === x.id);
                        if (k) k.growth = Math.max(-50, Math.min(100, +ev.target.value || 0));
                      })
                    }
                  />
                  %/gün
                </label>
                {!readOnly && (
                  <button
                    type="button"
                    aria-label="Sil"
                    className="rounded-md p-1 text-muted-foreground opacity-0 hover:text-destructive-fg group-hover:opacity-100"
                    onClick={() =>
                      set(y => {
                        y.income = y.income.filter(z => z.id !== x.id);
                      })
                    }
                  >
                    <Trash className="size-3.5" />
                  </button>
                )}
              </div>
            ))}
            {!readOnly && (
              <button
                type="button"
                className="w-fit text-[12.5px] text-primary hover:underline"
                onClick={() =>
                  set(y => {
                    y.income.push({ id: 'i' + uid(), name: 'Yeni kaynak', amount: 20, growth: 0 });
                  })
                }
              >
                + kaynak
              </button>
            )}
          </div>
          <div className="grid gap-1.5">
            <span className="text-[12.5px] font-semibold">Harcama yerleri ve açılımlar (sırayla alınır)</span>
            {r.unlocks.map(u => {
              const late = u.day === null || (u.target > 0 && u.day > Math.max(u.target * 1.3, u.target + 2)),
                early = u.day !== null && u.target > 0 && u.day < Math.min(u.target * 0.6, u.target - 2);
              return (
                <div
                  key={u.id}
                  className="group grid grid-cols-[minmax(0,1.3fr)_minmax(0,.9fr)_minmax(0,.7fr)_minmax(0,.8fr)_auto] items-center gap-1.5"
                  data-unlock={u.id}
                >
                  <input
                    className={inp}
                    readOnly={readOnly}
                    value={u.name}
                    aria-label="Açılım"
                    onChange={ev =>
                      set(y => {
                        const k = y.unlocks.find(z => z.id === u.id);
                        if (k) k.name = ev.target.value.slice(0, 60);
                      })
                    }
                  />
                  <input
                    type="number"
                    min={0}
                    className={cn(inp, 'text-right')}
                    readOnly={readOnly}
                    value={u.cost}
                    aria-label="Fiyat"
                    onChange={ev =>
                      set(y => {
                        const k = y.unlocks.find(z => z.id === u.id);
                        if (k) k.cost = Math.max(0, +ev.target.value || 0);
                      })
                    }
                  />
                  <label className="flex items-center gap-1 text-[12.5px] text-muted-foreground">
                    <input
                      type="number"
                      min={0}
                      className={cn(inp, 'text-right')}
                      readOnly={readOnly}
                      value={u.target}
                      aria-label="Hedef gün"
                      onChange={ev =>
                        set(y => {
                          const k = y.unlocks.find(z => z.id === u.id);
                          if (k) k.target = Math.max(0, +ev.target.value || 0);
                        })
                      }
                    />
                    .g
                  </label>
                  <span
                    className={cn(
                      'flex items-center gap-1 text-[12.5px] font-semibold tabular-nums',
                      late ? 'text-destructive-fg' : early ? 'text-warning-foreground' : 'text-success-fg',
                    )}
                  >
                    {late || early ? <Warning weight="fill" className="size-3.5" /> : <CheckCircle weight="fill" className="size-3.5" />}
                    {u.day === null ? 'açılmıyor' : `${u.day}. gün`}
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      aria-label="Sil"
                      className="rounded-md p-1 text-muted-foreground opacity-0 hover:text-destructive-fg group-hover:opacity-100"
                      onClick={() =>
                        set(y => {
                          y.unlocks = y.unlocks.filter(z => z.id !== u.id);
                        })
                      }
                    >
                      <Trash className="size-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
            {!readOnly && (
              <button
                type="button"
                className="w-fit text-[12.5px] text-primary hover:underline"
                onClick={() =>
                  set(y => {
                    y.unlocks.push({ id: 'u' + uid(), name: 'Yeni açılım', cost: 1000, target: 10 });
                  })
                }
              >
                + açılım
              </button>
            )}
            <span className="text-[11.5px] text-muted-foreground">Fiyat · hedef gün · simülasyonda açıldığı gün</span>
          </div>
        </div>
        <div className="grid content-start gap-3">
          <AreaTrend data={data} series={series} x="gun" height={240} />
          {r.warnings.length ? (
            <div className="grid gap-1.5">
              {r.warnings.map((w, i) => (
                <Note key={i} tone={w.kind === 'early' ? 'info' : 'warning'} icon={Warning}>
                  {w.text}
                </Note>
              ))}
            </div>
          ) : (
            <Note tone="success" icon={CheckCircle}>
              Açılımlar hedef günlerine yakın ve para birikip durmuyor. Denge iyi görünüyor.
            </Note>
          )}
          <p className="text-[12.5px] text-muted-foreground">
            Basit bir model: gerçek oyuncular farklı oynar. Amacı kabaca yanlışları (çok geç açılan hedef, harcanacak yeri kalmayan para) erkenden görmek. Oyun
            testlerinden gelen gerçek oturum sayısıyla güncelle.
          </p>
        </div>
      </div>
    </Card>
  );
}
