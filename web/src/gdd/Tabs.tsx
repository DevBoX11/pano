import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Download,
  FilePdf,
  Flag,
  Gavel,
  Lightning,
  Newspaper,
  Package,
  Plus,
  Robot,
  Scissors,
  Sparkle,
  Star,
  Trash,
  Warning,
  X,
} from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { contentBudget, DSTATUS, emptyFeature, PERIODS, pillarFit, SEASONS, type Decision, type Gdd, type Period, type Section } from '@/lib/gdd';
import { forecast, SIZES, type Board } from '@/lib/tasks';
import { cn, daysUntil, fmtDay, todayIso, uid } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { NativeSelect, Textarea } from '@/components/ui/input';
import { Badge, Card, CardHeader, Empty, Note, Progress } from '@/components/ui/misc';
import { pdfToast } from '@/lib/pdf';
import { featureStats, type Up } from './FeatureCard';
import { pitchPdf } from './pitch';
import { CompPage } from './CompPage';
import { DOSSIER_STEPS } from '@/lib/gdd';

type P = { g: Gdd; up: Up; readOnly: boolean; tasks: Board | null; openSec: (id: string) => void };
const field =
  'h-9 w-full rounded-[10px] bg-foreground/[.04] px-2.5 text-[13.5px] outline-none focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-ring read-only:bg-transparent';
const del =
  'rounded-md p-1.5 text-muted-foreground opacity-0 hover:bg-muted hover:text-destructive-fg group-hover:opacity-100 [@media(hover:none)]:opacity-100';

/* ---------------- Özellikler ---------------- */

export function FeaturesTab({ g, up, readOnly, tasks, openSec }: P) {
  const feats = g.sections.filter(s => s.kind === 'feature');
  const pillars = g.pillars || [];
  const add = () => {
    const id = 'f' + uid();
    up(d => {
      d.sections.push({
        id,
        title: 'Yeni özellik',
        hint: 'Özellik kartı',
        status: 'draft',
        body: '',
        kind: 'feature',
        feature: emptyFeature(),
        updated: new Date().toISOString(),
      });
    }, id);
    openSec(id);
  };
  if (!feats.length)
    return (
      <Card>
        <Empty icon={Sparkle} title="Henüz özellik kartı yok" className="py-14">
          Her önemli mekanik (balık tutma, ekin, yaratık ziyareti…) bir özellik kartı olur: oyuncu fantezisi, kurallar, başarı ölçütü ve kabul kriterleri.
          {!readOnly && (
            <div className="mt-4 flex justify-center">
              <Button onClick={add}>
                <Plus />
                İlk özellik kartı
              </Button>
            </div>
          )}
        </Empty>
      </Card>
    );
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto max-w-[62ch] text-[13.5px] text-muted-foreground">
          Her özellik tasarım sütunlarına karşı puanlanır. Hiçbir sütuna hizmet etmeyen özellik kesilmeye adaydır; maliyet bağlı görevlerin boyutlarından gelir.
        </p>
        {!readOnly && (
          <Button onClick={add}>
            <Plus />
            Özellik kartı
          </Button>
        )}
      </div>
      {pillars.length > 0 && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="ui-table w-full min-w-[720px] text-[13px]">
              <thead>
                <tr>
                  <th>Özellik</th>
                  {pillars.map(p => (
                    <th key={p.id} className="text-center" title={p.desc}>
                      {p.name}
                    </th>
                  ))}
                  <th className="text-center">Uyum</th>
                  <th>Kapsam</th>
                  <th className="text-right">Maliyet</th>
                </tr>
              </thead>
              <tbody>
                {feats.map(s => {
                  const f = s.feature!,
                    fit = pillarFit(f, pillars),
                    st = featureStats(s, tasks);
                  return (
                    <tr key={s.id} data-feat-row={s.id} className={cn('cursor-pointer', f.scope === 'cut' && 'opacity-50')} onClick={() => openSec(s.id)}>
                      <td className="font-medium">
                        {s.title || 'Adsız'}
                        {f.risk === 2 && <Warning weight="fill" className="ml-1.5 inline size-3.5 text-destructive-fg" />}
                      </td>
                      {pillars.map(p => {
                        const v = f.score[p.id] || 0;
                        return (
                          <td key={p.id} className="text-center">
                            <span
                              className={cn('inline-block size-5 rounded-[6px]', v === 2 ? 'bg-success' : v === 1 ? 'bg-success/40' : 'bg-foreground/[.07]')}
                              aria-label={['yok', 'biraz', 'güçlü'][v]}
                            />
                          </td>
                        );
                      })}
                      <td className={cn('text-center font-semibold tabular-nums', fit === 0 ? 'text-destructive-fg' : fit >= 50 ? 'text-success-fg' : '')}>
                        %{fit}
                      </td>
                      <td>{f.scope === 'cut' ? 'Kesildi' : f.scope === 'later' ? 'Sonra' : 'Çıkışta'}</td>
                      <td className="text-right tabular-nums">{st.n ? `${st.dpts}/${st.pts} puan` : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {feats.map(s => (
          <FeatureTile key={s.id} s={s} g={g} tasks={tasks} onOpen={() => openSec(s.id)} />
        ))}
      </div>
    </div>
  );
}

function FeatureTile({ s, g, tasks, onOpen }: { s: Section; g: Gdd; tasks: Board | null; onOpen: () => void }) {
  const f = s.feature!,
    fit = pillarFit(f, g.pillars || []),
    st = featureStats(s, tasks);
  const missing = [!f.success.trim() && 'başarı ölçütü', !f.accept.length && 'kabul kriteri', fit === 0 && (g.pillars || []).length && 'sütun'].filter(Boolean);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn('ui-card grid content-start gap-2 p-4 text-left transition-shadow hover:shadow-soft', f.scope === 'cut' && 'opacity-60')}
    >
      <div className="flex items-start gap-2">
        <h3 className={cn('min-w-0 flex-1 text-[15.5px] font-semibold', f.scope === 'cut' && 'line-through')}>{s.title || 'Adsız'}</h3>
        {f.scope === 'later' && <Badge tone="info">Sonra</Badge>}
        {f.scope === 'cut' && (
          <Badge tone="danger">
            <Scissors />
            Kesildi
          </Badge>
        )}
      </div>
      {f.fantasy ? (
        <p className="line-clamp-2 text-[13px] italic text-secondary-foreground">“{f.fantasy}”</p>
      ) : (
        <p className="text-[13px] text-muted-foreground">Oyuncu fantezisi yazılmadı.</p>
      )}
      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
        {(g.pillars || []).length > 0 && <Badge tone={fit >= 50 ? 'success' : fit > 0 ? 'warning' : 'danger'}>Sütun %{fit}</Badge>}
        {st.n > 0 && (
          <Badge tone="muted">
            {st.d}/{st.n} görev
          </Badge>
        )}
        {st.notes.length > 0 && <Badge tone="muted">{st.notes.length} test notu</Badge>}
        {f.risk > 0 && <Badge tone={f.risk === 2 ? 'danger' : 'warning'}>{f.risk === 2 ? 'Yüksek' : 'Orta'} risk</Badge>}
      </div>
      {st.n > 0 && <Progress value={st.pts ? (st.dpts / st.pts) * 100 : 0} className="h-1.5" />}
      {missing.length > 0 && <p className="text-[12.5px] text-warning-foreground">Eksik: {missing.join(', ')}</p>}
    </button>
  );
}

/* ---------------- Oyuncu deneyimi ---------------- */

export function ExperienceTab({ g, up, readOnly }: P) {
  const steps = g.onboarding || [],
    hooks = g.hooks || [],
    seasons = g.seasons || [];
  const total = steps.reduce((s, x) => s + x.min, 0);
  const setStep = (sid: string, fn: (x: (typeof steps)[0]) => void) =>
    up(d => {
      const x = d.onboarding?.find(y => y.id === sid);
      if (x) fn(x);
    }, sid);
  const move = (i: number, dir: number) =>
    up(d => {
      const l = d.onboarding!;
      const j = i + dir;
      if (j < 0 || j >= l.length) return;
      [l[i], l[j]] = [l[j], l[i]];
    }, steps[i].id);
  return (
    <div className="grid gap-4">
      <Card className="p-4 sm:p-5">
        <CardHeader
          title="İlk 10 dakika"
          sub="Oyuncunun ilk oturumu adım adım: ne öğreniyor, ne hissediyor?"
          icon={Clock}
          tone="primary"
          className="mb-3 p-0"
        />
        <div className="mb-3 flex items-center gap-3">
          <Progress value={Math.min(100, (total / 10) * 100)} tone={total > 12 ? 'danger' : total >= 8 ? 'success' : 'warning'} />
          <span className={cn('shrink-0 text-[13px] font-semibold tabular-nums', total > 12 && 'text-destructive-fg')}>{total} dk</span>
        </div>
        {total > 12 && (
          <Note tone="warning" className="mb-3">
            İlk oturum 10 dakikayı aşıyor. Mobilde oyuncuların çoğu ilk oturumu 5–10 dakikada bırakır; ilk "küçük başarı" ilk 3 dakikada gelmeli.
          </Note>
        )}
        <div className="grid gap-2">
          {steps.map((x, i) => (
            <div
              key={x.id}
              data-step={x.id}
              className="group grid items-start gap-2 rounded-[8px] bg-foreground/[.03] p-3 sm:grid-cols-[28px_minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1fr)_72px_auto]"
            >
              <span className="grid size-7 place-items-center rounded-full bg-primary/[.12] text-[12.5px] font-bold text-primary">{i + 1}</span>
              <input
                className={field}
                readOnly={readOnly}
                value={x.title}
                placeholder="Adım"
                aria-label="Adım"
                onChange={e =>
                  setStep(x.id, y => {
                    y.title = e.target.value.slice(0, 120);
                  })
                }
              />
              <input
                className={field}
                readOnly={readOnly}
                value={x.learn}
                placeholder="Ne öğreniyor?"
                aria-label="Ne öğreniyor"
                onChange={e =>
                  setStep(x.id, y => {
                    y.learn = e.target.value.slice(0, 300);
                  })
                }
              />
              <input
                className={field}
                readOnly={readOnly}
                value={x.feel}
                placeholder="Ne hissediyor?"
                aria-label="Ne hissediyor"
                onChange={e =>
                  setStep(x.id, y => {
                    y.feel = e.target.value.slice(0, 120);
                  })
                }
              />
              <label className="flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  max={120}
                  className={cn(field, 'w-14 text-right')}
                  readOnly={readOnly}
                  value={x.min}
                  aria-label="Dakika"
                  onChange={e =>
                    setStep(x.id, y => {
                      y.min = Math.max(0, Math.min(120, +e.target.value || 0));
                    })
                  }
                />
                <span className="text-[12.5px] text-muted-foreground">dk</span>
              </label>
              {!readOnly && (
                <div className="flex">
                  <button type="button" aria-label="Yukarı" className={del} disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp className="size-3.5" />
                  </button>
                  <button type="button" aria-label="Aşağı" className={del} disabled={i === steps.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Adımı sil"
                    className={del}
                    onClick={() =>
                      up(d => {
                        d.onboarding = d.onboarding!.filter(y => y.id !== x.id);
                      }, x.id)
                    }
                  >
                    <Trash className="size-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
          {!readOnly && (
            <Button
              variant="ghost"
              size="sm"
              className="w-fit"
              onClick={() => {
                const nid = 'o' + uid();
                up(d => {
                  d.onboarding = [...(d.onboarding || []), { id: nid, title: '', learn: '', feel: '', min: 1 }];
                }, nid);
              }}
            >
              <Plus />
              Adım ekle
            </Button>
          )}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4 sm:p-5">
          <CardHeader
            title="Oturum ritmi ve geri dönme sebepleri"
            sub="Mobilde 5–15 dakikalık oturumlar. Oyuncuyu yarın neden geri getiriyoruz?"
            icon={Lightning}
            tone="orange"
            className="mb-3 p-0"
          />
          {PERIODS.map(([per, name]) => {
            const l = hooks.filter(h => h.period === per);
            return (
              <div key={per} className="mb-3 grid gap-1">
                <span className="text-[12.5px] font-semibold text-muted-foreground">{name}</span>
                {l.map(h => (
                  <div key={h.id} className="group flex items-center gap-1.5">
                    <input
                      className={field}
                      readOnly={readOnly}
                      value={h.text}
                      aria-label={name}
                      onChange={e =>
                        up(d => {
                          const x = d.hooks?.find(y => y.id === h.id);
                          if (x) x.text = e.target.value.slice(0, 200);
                        }, h.id)
                      }
                    />
                    {!readOnly && (
                      <button
                        type="button"
                        aria-label="Sil"
                        className={del}
                        onClick={() =>
                          up(d => {
                            d.hooks = d.hooks!.filter(y => y.id !== h.id);
                          }, h.id)
                        }
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>
                ))}
                {!l.length && (
                  <span className="text-[12.5px] text-warning-foreground">
                    Yok. {per === 'day' ? 'Günlük geri dönme sebebi olmadan mobil cozy oyun tutunamaz.' : ''}
                  </span>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    className="w-fit text-[12.5px] text-primary hover:underline"
                    onClick={() => {
                      const nid = 'h' + uid();
                      up(d => {
                        d.hooks = [...(d.hooks || []), { id: nid, text: '', period: per as Period }];
                      }, nid);
                    }}
                  >
                    + ekle
                  </button>
                )}
              </div>
            );
          })}
        </Card>
        <Card className="p-4 sm:p-5">
          <CardHeader title="Mevsim takvimi" sub="Gerçek saatle: her mevsim ne getiriyor?" icon={Flag} tone="success" className="mb-3 p-0" />
          <div className="grid gap-3 sm:grid-cols-2">
            {SEASONS.map(([se, name, e]) => (
              <div key={se} className="grid content-start gap-1 rounded-[8px] bg-foreground/[.03] p-3">
                <span className="text-[13px] font-semibold">
                  {e} {name}
                </span>
                {seasons
                  .filter(x => x.season === se)
                  .map(x => (
                    <div key={x.id} className="group flex items-center gap-1">
                      <input
                        className={field}
                        readOnly={readOnly}
                        value={x.text}
                        aria-label={name}
                        onChange={ev =>
                          up(d => {
                            const y = d.seasons?.find(z => z.id === x.id);
                            if (y) y.text = ev.target.value.slice(0, 200);
                          }, x.id)
                        }
                      />
                      {!readOnly && (
                        <button
                          type="button"
                          aria-label="Sil"
                          className={del}
                          onClick={() =>
                            up(d => {
                              d.seasons = d.seasons!.filter(z => z.id !== x.id);
                            }, x.id)
                          }
                        >
                          <X className="size-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                {!readOnly && (
                  <button
                    type="button"
                    className="w-fit text-[12.5px] text-primary hover:underline"
                    onClick={() => {
                      const nid = 'e' + uid();
                      up(d => {
                        d.seasons = [...(d.seasons || []), { id: nid, season: se, text: '' }];
                      }, nid);
                    }}
                  >
                    + ekle
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ---------------- İçerik bütçesi ---------------- */

export function ContentTab({ g, up, readOnly, tasks }: P) {
  const b = contentBudget(g);
  const beta = tasks?.milestones.find(m => m.id === 'm-beta') || tasks?.milestones.find(m => /beta/i.test(m.title));
  const avg = tasks && beta ? forecast(tasks, beta.id).avg : 0;
  const weeks = avg > 0 ? b.pts / avg : null;
  const left = beta?.due ? Math.max(0, daysUntil(beta.due) / 7) : null;
  const over = weeks !== null && left !== null ? b.pts - Math.floor(avg * left) : 0;
  const biggest = [...b.lines].sort((x, y) => y.pts - x.pts)[0];
  const set = (cid: string, fn: (x: NonNullable<Gdd['content']>[0]) => void) =>
    up(d => {
      const x = d.content?.find(y => y.id === cid);
      if (x) fn(x);
    }, cid);
  return (
    <div className="grid gap-4">
      <Note tone={weeks === null ? 'info' : over > 0 ? 'danger' : 'success'} icon={Package} title={`Çıkışa kadar üretilecek içerik: ${b.pts} puan`}>
        {weeks === null ? (
          <>Görevlerde birkaç hafta iş bitirince hızın ölçülür; o zaman bu içeriğin kaç hafta süreceği hesaplanır.</>
        ) : (
          <>
            Senin hızınla (haftada {String(avg).replace('.', ',')} puan) yaklaşık <b>{Math.ceil(weeks)} hafta</b>.
            {left !== null && beta && (
              <>
                {' '}
                Beta'ya ({fmtDay(beta.due)}) {Math.round(left)} hafta var.
              </>
            )}
            {over > 0 && biggest && biggest.unit > 0 && (
              <>
                {' '}
                Yetişmek için yaklaşık <b>{over} puan</b> kesmek gerek; ör. {Math.min(biggest.left, Math.ceil(over / biggest.unit))}{' '}
                {biggest.name.toLocaleLowerCase('tr')} daha az.
              </>
            )}
            {over <= 0 && left !== null && <> Yetişiyor.</>}
          </>
        )}
        <span className="mt-1 block text-[12.5px] opacity-80">Bu hesap sadece içerik üretimi; kod ve tasarım işleri görevlerdeki tahminde ayrıca var.</span>
      </Note>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="ui-table w-full min-w-[720px] text-[13.5px]">
            <thead>
              <tr>
                <th>İçerik</th>
                <th className="text-right">Hedef</th>
                <th className="text-right">Hazır</th>
                <th>Kaynak</th>
                <th>Birim boyut</th>
                <th className="w-[30%]">İlerleme</th>
                <th className="text-right">Kalan puan</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {b.lines.map(l => (
                <tr key={l.id} className="group" data-content={l.id}>
                  <td>
                    <input
                      className={field}
                      readOnly={readOnly}
                      value={l.name}
                      aria-label="İçerik adı"
                      onChange={e =>
                        set(l.id, x => {
                          x.name = e.target.value.slice(0, 60);
                        })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      className={cn(field, 'w-20 text-right')}
                      readOnly={readOnly}
                      value={l.target}
                      aria-label="Hedef"
                      onChange={e =>
                        set(l.id, x => {
                          x.target = Math.max(0, +e.target.value || 0);
                        })
                      }
                    />
                  </td>
                  <td>
                    {l.table ? (
                      <span className="block w-20 text-right tabular-nums">{l.done}</span>
                    ) : (
                      <input
                        type="number"
                        min={0}
                        className={cn(field, 'w-20 text-right')}
                        readOnly={readOnly}
                        value={l.done}
                        aria-label="Hazır"
                        onChange={e =>
                          set(l.id, x => {
                            x.done = Math.max(0, +e.target.value || 0);
                          })
                        }
                      />
                    )}
                  </td>
                  <td>
                    <NativeSelect
                      value={l.table}
                      disabled={readOnly}
                      onChange={e =>
                        set(l.id, x => {
                          x.table = e.target.value;
                        })
                      }
                      aria-label="Kaynak"
                    >
                      <option value="">Elle</option>
                      {(g.tables || []).map(t => (
                        <option key={t.id} value={t.id}>
                          Tablo: {t.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </td>
                  <td>
                    <NativeSelect
                      value={l.size}
                      disabled={readOnly}
                      onChange={e =>
                        set(l.id, x => {
                          x.size = e.target.value as any;
                        })
                      }
                      aria-label="Birim boyut"
                    >
                      {SIZES.map(([sz, , h]) => (
                        <option key={sz} value={sz}>
                          {sz} · {h}
                        </option>
                      ))}
                    </NativeSelect>
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <Progress value={l.target ? Math.min(100, (l.done / l.target) * 100) : 0} />
                      <span className="w-10 shrink-0 text-right text-[12.5px] tabular-nums text-muted-foreground">
                        %{l.target ? Math.min(100, Math.round((l.done / l.target) * 100)) : 0}
                      </span>
                    </div>
                  </td>
                  <td className="text-right font-semibold tabular-nums">{l.pts}</td>
                  <td>
                    {!readOnly && (
                      <button
                        type="button"
                        aria-label="Satırı sil"
                        className={del}
                        onClick={() =>
                          up(d => {
                            d.content = d.content!.filter(y => y.id !== l.id);
                          }, l.id)
                        }
                      >
                        <Trash className="size-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!readOnly && (
          <div className="p-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const nid = 'c' + uid();
                up(d => {
                  d.content = [...(d.content || []), { id: nid, name: 'Yeni içerik', target: 10, done: 0, size: 'M', table: '' }];
                }, nid);
              }}
            >
              <Plus />
              İçerik türü ekle
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ---------------- Temeller: sütunlar, benzer oyunlar, kararlar, sözlük, tek sayfa ---------------- */

export function BasicsTab({ g, up, readOnly, openSec }: P) {
  const { me } = useApp();
  const [comp, setComp] = useState<{ id: string; auto: boolean } | null>(null);
  const openC = comp && (g.comps || []).find(x => x.id === comp.id);
  const [dfilter, setDfilter] = useState<'all' | 'open'>('all');
  const decisions = useMemo(() => (g.decisions || []).filter(x => dfilter === 'all' || x.status !== 'decided'), [g, dfilter]);
  const setD = (did: string, fn: (x: Decision) => void) =>
    up(d => {
      const x = d.decisions?.find(y => y.id === did);
      if (x) fn(x);
    }, did);
  const importBoard = async () => {
    try {
      const r = await api<{ cards: any[] }>('cards_by_type', { query: { type: 'decision' } });
      const have = new Set((g.decisions || []).map(x => x.card?.id).filter(Boolean));
      const add = (r.cards || [])
        .filter(c => !have.has(c.id) && c._boardId)
        .map(c => ({
          id: 'd' + uid(),
          title: String(c.text || 'Karar').slice(0, 200),
          why: String(c.desc || c.notes || '').slice(0, 3000),
          alts: '',
          status: (c.status === 'approved' || c.status === 'done' ? 'decided' : c.status === 'revise' ? 'revisit' : 'open') as Decision['status'],
          date: todayIso(),
          sec: '',
          card: { board: Number(c._boardId), id: String(c.id) },
        }));
      if (!add.length) {
        toast('Panoda yeni karar kartı yok.');
        return;
      }
      up(d => {
        d.decisions = [...(d.decisions || []), ...add];
      });
      for (const a of add) up(() => {}, a.id);
      toast.success(`${add.length} karar panodan alındı.`);
    } catch (e: any) {
      if (e?.message !== 'auth') toast.error(e?.message || 'Alınamadı.');
    }
  };
  if (openC) return <CompPage g={g} c={openC} up={up} readOnly={readOnly} autoStart={comp!.auto} onBack={() => setComp(null)} />;
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <CardHeader
            title="Tasarım sütunları"
            sub="Her kararı yönlendiren 3–4 ilke. Özellikler bunlara göre puanlanır."
            icon={Star}
            tone="warning"
            className="mb-3 p-0"
          />
          <div className="grid gap-2">
            {(g.pillars || []).map((p, i) => (
              <div
                key={p.id}
                className="group grid gap-1.5 rounded-[8px] bg-foreground/[.03] p-3 sm:grid-cols-[24px_minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-center"
              >
                <span className="text-[13px] font-bold text-warning">{i + 1}</span>
                <input
                  className={cn(field, 'font-semibold')}
                  readOnly={readOnly}
                  value={p.name}
                  placeholder="Sütun"
                  aria-label="Sütun adı"
                  onChange={e =>
                    up(d => {
                      const x = d.pillars?.find(y => y.id === p.id);
                      if (x) x.name = e.target.value.slice(0, 60);
                    }, p.id)
                  }
                />
                <input
                  className={field}
                  readOnly={readOnly}
                  value={p.desc}
                  placeholder="Ne demek, neyi dışarıda bırakır?"
                  aria-label="Açıklama"
                  onChange={e =>
                    up(d => {
                      const x = d.pillars?.find(y => y.id === p.id);
                      if (x) x.desc = e.target.value.slice(0, 400);
                    }, p.id)
                  }
                />
                {!readOnly && (
                  <button
                    type="button"
                    aria-label="Sütunu sil"
                    className={del}
                    onClick={() =>
                      up(d => {
                        d.pillars = d.pillars!.filter(y => y.id !== p.id);
                      }, p.id)
                    }
                  >
                    <Trash className="size-3.5" />
                  </button>
                )}
              </div>
            ))}
            {!readOnly && (g.pillars || []).length < 6 && (
              <Button
                variant="ghost"
                size="sm"
                className="w-fit"
                onClick={() => {
                  const nid = 'p' + uid();
                  up(d => {
                    d.pillars = [...(d.pillars || []), { id: nid, name: '', desc: '' }];
                  }, nid);
                }}
              >
                <Plus />
                Sütun ekle
              </Button>
            )}
            {(g.pillars || []).length > 4 && <p className="text-[12.5px] text-warning-foreground">4'ten fazla sütun genelde odağı dağıtır.</p>}
          </div>
        </Card>
        <Card className="grid content-start gap-3 p-4 sm:p-5">
          <CardHeader title="Tek sayfalık tanıtım" sub="Yayıncıya, fona ya da arkadaşa gönderilecek özet" icon={FilePdf} tone="pink" className="p-0" />
          <label className="grid gap-1">
            <span className="text-[12.5px] font-semibold">Tek cümlelik tanıtım</span>
            <Textarea
              rows={2}
              readOnly={readOnly}
              value={g.tagline || ''}
              maxLength={200}
              placeholder="ör. Kendi adanı kur; doğru ortamı hazırlarsan sevimli yaratıklar gelir."
              onChange={e =>
                up(d => {
                  d.tagline = e.target.value.replace(/\n/g, ' ').slice(0, 200);
                }, '#meta')
              }
            />
          </label>
          <p className="text-[12.5px] text-muted-foreground">
            PDF; tanıtım cümlesi, sütunlar, temel döngü, çıkıştaki özellikler (oyuncu fantezisiyle), benzer oyunlar, hedef kitle ve fiyattan otomatik oluşur.
          </p>
          <Button onClick={() => pdfToast(() => pitchPdf(g, me.user))}>
            <Download />
            Tek sayfa PDF
          </Button>
        </Card>
      </div>

      <Card className="p-4 sm:p-5">
        <CardHeader title="Benzer oyunlar" sub="Neyi alıyoruz, neyi farklı yapıyoruz?" icon={Sparkle} tone="info" className="mb-3 p-0" />
        <div className="grid gap-2">
          {(g.comps || []).map(c => (
            <div
              key={c.id}
              data-comp={c.id}
              className="group grid gap-1.5 sm:grid-cols-[minmax(0,.8fr)_minmax(0,1.3fr)_minmax(0,1.3fr)_auto_auto] sm:items-center"
            >
              <input
                className={cn(field, 'font-semibold')}
                readOnly={readOnly}
                value={c.name}
                placeholder="Oyun"
                aria-label="Oyun"
                onChange={e =>
                  up(d => {
                    const x = d.comps?.find(y => y.id === c.id);
                    if (x) x.name = e.target.value.slice(0, 80);
                  }, c.id)
                }
              />
              <input
                className={field}
                readOnly={readOnly}
                value={c.take}
                placeholder="Aldığımız"
                aria-label="Aldığımız"
                onChange={e =>
                  up(d => {
                    const x = d.comps?.find(y => y.id === c.id);
                    if (x) x.take = e.target.value.slice(0, 600);
                  }, c.id)
                }
              />
              <input
                className={field}
                readOnly={readOnly}
                value={c.differ}
                placeholder="Farklı yaptığımız"
                aria-label="Farklı yaptığımız"
                onChange={e =>
                  up(d => {
                    const x = d.comps?.find(y => y.id === c.id);
                    if (x) x.differ = e.target.value.slice(0, 600);
                  }, c.id)
                }
              />
              {(() => {
                const n = DOSSIER_STEPS.filter(([k]) => c.dossier?.steps[k]).length;
                if (n)
                  return (
                    <Button size="sm" variant={n === 5 ? 'secondary' : 'ghost'} disabled={!c.name.trim()} onClick={() => setComp({ id: c.id, auto: false })}>
                      <Newspaper />
                      {n === 5 ? 'Dosyayı aç' : `Dosya ${n}/5`}
                    </Button>
                  );
                return readOnly ? (
                  <span />
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!c.name.trim()}
                    title={c.name.trim() ? "Web'de araştır ve dosyasını hazırla" : 'Önce oyunun adını yaz'}
                    onClick={() => setComp({ id: c.id, auto: true })}
                  >
                    <Robot />
                    Araştır
                  </Button>
                );
              })()}
              {!readOnly && (
                <button
                  type="button"
                  aria-label="Sil"
                  className={del}
                  onClick={() =>
                    up(d => {
                      d.comps = d.comps!.filter(y => y.id !== c.id);
                    }, c.id)
                  }
                >
                  <Trash className="size-3.5" />
                </button>
              )}
            </div>
          ))}
          {!(g.comps || []).length && (
            <p className="text-[13px] text-muted-foreground">
              ör. Animal Crossing: ada ve ziyaretçi hissi · farkımız: gerçek bir gölün doğası, savaş ve görev listesi yok.
            </p>
          )}
          {!readOnly && (
            <Button
              variant="ghost"
              size="sm"
              className="w-fit"
              onClick={() => {
                const nid = 'k' + uid();
                up(d => {
                  d.comps = [...(d.comps || []), { id: nid, name: '', take: '', differ: '' }];
                }, nid);
              }}
            >
              <Plus />
              Oyun ekle
            </Button>
          )}
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <CardHeader
            title="Karar kaydı ve açık sorular"
            sub="Ne karar verdik, neden, neyi elediğimiz. Altı ay sonra 'bunu neden böyle yaptık?' sorusunun cevabı."
            icon={Gavel}
            tone="primary"
            className="mr-auto p-0"
          />
          <Button variant={dfilter === 'open' ? 'soft' : 'ghost'} size="sm" onClick={() => setDfilter(f => (f === 'open' ? 'all' : 'open'))}>
            Sadece açık
          </Button>
          {!readOnly && (
            <Button variant="secondary" size="sm" onClick={importBoard}>
              Panodaki kararları al
            </Button>
          )}
          {!readOnly && (
            <Button
              size="sm"
              onClick={() => {
                const nid = 'd' + uid();
                up(d => {
                  d.decisions = [{ id: nid, title: '', why: '', alts: '', status: 'open', date: todayIso(), sec: '' }, ...(d.decisions || [])];
                }, nid);
              }}
            >
              <Plus />
              Karar / soru
            </Button>
          )}
        </div>
        <div className="grid gap-2">
          {decisions.map(x => (
            <div
              key={x.id}
              data-decision={x.id}
              className={cn(
                'group grid gap-2 rounded-[8px] p-3',
                x.status === 'open' ? 'bg-warning/[.08]' : x.status === 'revisit' ? 'bg-destructive/[.05]' : 'bg-foreground/[.03]',
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className={cn(field, 'min-w-[200px] flex-1 font-semibold')}
                  readOnly={readOnly}
                  value={x.title}
                  placeholder="Karar ya da soru"
                  aria-label="Karar"
                  onChange={e =>
                    setD(x.id, y => {
                      y.title = e.target.value.slice(0, 200);
                    })
                  }
                />
                <select
                  className="h-9 rounded-[10px] bg-card px-2 text-[13px] shadow-card"
                  disabled={readOnly}
                  value={x.status}
                  aria-label="Durum"
                  onChange={e =>
                    setD(x.id, y => {
                      y.status = e.target.value as Decision['status'];
                      y.date = todayIso();
                    })
                  }
                >
                  {DSTATUS.map(([v, n]) => (
                    <option key={v} value={v}>
                      {n}
                    </option>
                  ))}
                </select>
                <select
                  className="h-9 max-w-[180px] rounded-[10px] bg-card px-2 text-[13px] shadow-card"
                  disabled={readOnly}
                  value={x.sec}
                  aria-label="Bölüm"
                  onChange={e =>
                    setD(x.id, y => {
                      y.sec = e.target.value;
                    })
                  }
                >
                  <option value="">Bölüm yok</option>
                  {g.sections.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
                {x.sec && (
                  <button type="button" className="text-[12.5px] text-primary hover:underline" onClick={() => openSec(x.sec)}>
                    bölüme git
                  </button>
                )}
                {x.card && (
                  <a
                    className="text-[12.5px] text-primary hover:underline"
                    href={x.card.board === 1 ? '#/pano' : `#/pano/${x.card.board}`}
                    onClick={() => {
                      try {
                        sessionStorage.setItem('moganbox-focus-card', x.card!.id);
                      } catch {
                        /* yok */
                      }
                    }}
                  >
                    panoda
                  </a>
                )}
                <span className="text-[12.5px] text-muted-foreground">{x.date && fmtDay(x.date)}</span>
                {!readOnly && (
                  <button
                    type="button"
                    aria-label="Sil"
                    className={del}
                    onClick={() =>
                      up(d => {
                        d.decisions = d.decisions!.filter(y => y.id !== x.id);
                      }, x.id)
                    }
                  >
                    <Trash className="size-3.5" />
                  </button>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Textarea
                  rows={2}
                  readOnly={readOnly}
                  value={x.why}
                  placeholder="Neden? (gerekçe, veri, test sonucu)"
                  onChange={e =>
                    setD(x.id, y => {
                      y.why = e.target.value.slice(0, 3000);
                    })
                  }
                  className="text-[13.5px]"
                />
                <Textarea
                  rows={2}
                  readOnly={readOnly}
                  value={x.alts}
                  placeholder="Elenen seçenekler"
                  onChange={e =>
                    setD(x.id, y => {
                      y.alts = e.target.value.slice(0, 2000);
                    })
                  }
                  className="text-[13.5px]"
                />
              </div>
            </div>
          ))}
          {!decisions.length && (
            <p className="py-4 text-center text-[13px] text-muted-foreground">{dfilter === 'open' ? 'Açık soru yok.' : 'Henüz karar yok.'}</p>
          )}
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <CardHeader
          title="Terimler sözlüğü"
          sub="Oyundaki özel kelimeler. Belgede altı noktalı çizilir; çeviride tutarlılık sağlar."
          icon={Sparkle}
          tone="teal"
          className="mb-3 p-0"
        />
        <div className="grid gap-2">
          {(g.glossary || []).map(t => (
            <div key={t.id} className="group grid gap-1.5 sm:grid-cols-[minmax(0,.6fr)_minmax(0,2fr)_auto] sm:items-center">
              <input
                className={cn(field, 'font-semibold')}
                readOnly={readOnly}
                value={t.term}
                placeholder="Terim"
                aria-label="Terim"
                onChange={e =>
                  up(d => {
                    const x = d.glossary?.find(y => y.id === t.id);
                    if (x) x.term = e.target.value.slice(0, 60);
                  }, t.id)
                }
              />
              <input
                className={field}
                readOnly={readOnly}
                value={t.def}
                placeholder="Tanım"
                aria-label="Tanım"
                onChange={e =>
                  up(d => {
                    const x = d.glossary?.find(y => y.id === t.id);
                    if (x) x.def = e.target.value.slice(0, 600);
                  }, t.id)
                }
              />
              {!readOnly && (
                <button
                  type="button"
                  aria-label="Sil"
                  className={del}
                  onClick={() =>
                    up(d => {
                      d.glossary = d.glossary!.filter(y => y.id !== t.id);
                    }, t.id)
                  }
                >
                  <Trash className="size-3.5" />
                </button>
              )}
            </div>
          ))}
          {!readOnly && (
            <Button
              variant="ghost"
              size="sm"
              className="w-fit"
              onClick={() => {
                const nid = 'g' + uid();
                up(d => {
                  d.glossary = [...(d.glossary || []), { id: nid, term: '', def: '' }];
                }, nid);
              }}
            >
              <Plus />
              Terim ekle
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
