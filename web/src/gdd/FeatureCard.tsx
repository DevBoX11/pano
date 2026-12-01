import { toast } from 'sonner';
import { ArrowSquareOut, CheckCircle, Circle, ListChecks, Plus, Scissors, ClockClockwise, Warning, X } from '@phosphor-icons/react';
import { pillarFit, RISKS, type Feature, type Gdd, type Score, type Section } from '@/lib/gdd';
import { NOTE_TAGS, newTask, pointsOf, type Board } from '@/lib/tasks';
import { cn, uid } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Badge, Progress, Segmented } from '@/components/ui/misc';
import { mutateTasks } from '@/tasks/ops';

export type Up = (fn: (d: Gdd) => void, touched?: string) => void;
const SCORE_TXT = ['Yok', 'Biraz', 'Güçlü'];

/** Bir özelliğe bağlı görevler, maliyet ve oyun testi notları. */
export function featureStats(sec: Section, tasks: Board | null) {
  const list = (tasks?.tasks || []).filter(t => t.feat === sec.id && t.scope !== 'cut');
  const done = list.filter(t => t.col === 'done');
  const notes = (tasks?.tests || []).flatMap(p => p.notes.filter(n => n.feature === sec.id).map(n => ({ ...n, who: p.name })));
  return { n: list.length, d: done.length, pts: list.reduce((s, t) => s + pointsOf(t), 0), dpts: done.reduce((s, t) => s + pointsOf(t), 0), notes };
}

const Area = ({
  label,
  hint,
  value,
  onChange,
  readOnly,
  rows = 3,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  readOnly: boolean;
  rows?: number;
}) => (
  <label className="grid gap-1">
    <span className="text-[12.5px] font-semibold">{label}</span>
    <Textarea rows={rows} readOnly={readOnly} value={value} placeholder={hint} onChange={e => onChange(e.target.value)} className="text-[14px] leading-6" />
  </label>
);

export function FeatureCard({
  g,
  sec,
  up,
  readOnly,
  tasks,
  onTasks,
}: {
  g: Gdd;
  sec: Section;
  up: Up;
  readOnly: boolean;
  tasks: Board | null;
  onTasks: () => void;
}) {
  const f = sec.feature!;
  const set = (fn: (x: Feature) => void) =>
    up(d => {
      const s = d.sections.find(y => y.id === sec.id);
      if (s?.feature) {
        fn(s.feature);
        s.updated = new Date().toISOString();
        if (s.status === 'empty') s.status = 'draft';
      }
    }, sec.id);
  const pillars = g.pillars || [];
  const fit = pillarFit(f, pillars);
  const st = featureStats(sec, tasks);
  const toTask = async (ids: string[]) => {
    const items = f.accept.filter(a => ids.includes(a.id) && !a.task);
    if (!items.length) return;
    const made = items.map(a => ({ a, t: newTask(a.text, 'todo', { feat: sec.id, notes: `Kabul kriteri · ${sec.title}`, disc: 'code' }) }));
    try {
      await mutateTasks(b => {
        b.tasks.push(...made.map(m => m.t));
      });
      set(x => {
        for (const m of made) {
          const k = x.accept.find(y => y.id === m.a.id);
          if (k) k.task = m.t.id;
        }
      });
      toast.success(`${made.length} görev oluşturuldu.`, {
        action: {
          label: 'Görevlere git',
          onClick: () => {
            location.hash = '#/gorevler';
          },
        },
      });
      onTasks();
    } catch (e: any) {
      toast.error(e?.message || 'Görev oluşturulamadı.');
    }
  };
  const taskOf = (id?: string) => (id ? tasks?.tasks.find(t => t.id === id) : undefined);
  const pending = f.accept.filter(a => !a.task && a.text.trim());

  return (
    <div className="grid gap-4 rounded-[10px] bg-foreground/[.03] p-4 dark:bg-white/[.04] sm:p-5" data-feature={sec.id}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="primary">Özellik kartı</Badge>
        {f.scope === 'cut' ? (
          <Badge tone="danger">
            <Scissors />
            Kesildi
          </Badge>
        ) : f.scope === 'later' ? (
          <Badge tone="info">
            <ClockClockwise />
            Çıkıştan sonra
          </Badge>
        ) : (
          <Badge tone="success">Çıkışta var</Badge>
        )}
        {pillars.length > 0 && <Badge tone={fit >= 50 ? 'success' : fit > 0 ? 'warning' : 'danger'}>Sütun uyumu %{fit}</Badge>}
        {st.n > 0 && (
          <Badge tone="muted">
            {st.d}/{st.n} görev · {st.dpts}/{st.pts} puan
          </Badge>
        )}
        {f.risk === 2 && (
          <Badge tone="danger">
            <Warning weight="fill" />
            Yüksek risk
          </Badge>
        )}
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Area
          label="Oyuncu fantezisi"
          hint="Oyuncu ne hissediyor? ör. Göl kıyısında, gün batarken sakin bir bekleyiş ve ani bir heyecan"
          value={f.fantasy}
          onChange={v =>
            set(x => {
              x.fantasy = v;
            })
          }
          readOnly={readOnly}
          rows={2}
        />
        <Area
          label="Amaç"
          hint="Bu özellik oyuna ne katıyor, neden var?"
          value={f.goal}
          onChange={v =>
            set(x => {
              x.goal = v;
            })
          }
          readOnly={readOnly}
          rows={2}
        />
        <Area
          label="Kurallar"
          hint="Nasıl çalışır? Adım adım: olta atılır, 2-8 sn bekleme, çekme anında dokun…"
          value={f.rules}
          onChange={v =>
            set(x => {
              x.rules = v;
            })
          }
          readOnly={readOnly}
          rows={4}
        />
        <Area
          label="Kenar durumlar"
          hint="Yağmurda, gece, envanter doluyken, oyuncu uygulamadan çıkınca ne olur?"
          value={f.edges}
          onChange={v =>
            set(x => {
              x.edges = v;
            })
          }
          readOnly={readOnly}
          rows={4}
        />
        <Area
          label="Ayar değerleri"
          hint="Denge için değişecek sayılar: bekleme süresi, nadirlik oranları… (tablolar Ekonomi sekmesinde)"
          value={f.tuning}
          onChange={v =>
            set(x => {
              x.tuning = v;
            })
          }
          readOnly={readOnly}
          rows={2}
        />
        <Area
          label="Başarı ölçütü"
          hint="Ölçülebilir olsun: testçilerin %70'i ilk denemede balık tutabiliyor"
          value={f.success}
          onChange={v =>
            set(x => {
              x.success = v;
            })
          }
          readOnly={readOnly}
          rows={2}
        />
      </div>

      {pillars.length > 0 && (
        <div className="grid gap-2">
          <span className="text-[12.5px] font-semibold">Hangi tasarım sütununa hizmet ediyor?</span>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {pillars.map(p => (
              <div key={p.id} className="flex items-center gap-2 rounded-[12px] bg-card px-3 py-1.5 shadow-card">
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium" title={p.desc}>
                  {p.name}
                </span>
                <Segmented
                  value={(f.score[p.id] || 0) as Score}
                  disabled={readOnly}
                  options={SCORE_TXT.map((t, i) => [i as Score, t] as [Score, string])}
                  onChange={v =>
                    set(x => {
                      x.score = { ...x.score, [p.id]: v };
                    })
                  }
                />
              </div>
            ))}
          </div>
          {fit === 0 && <p className="text-[12.5px] text-destructive-fg">Hiçbir sütuna hizmet etmiyor: kesmeyi ya da sonraya bırakmayı düşün.</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <label className="grid gap-1">
          <span className="text-[12.5px] font-semibold">Kapsam</span>
          <Segmented
            value={f.scope}
            disabled={readOnly}
            options={[
              ['', 'Çıkışta'],
              ['later', 'Sonra'],
              ['cut', 'Kesildi'],
            ]}
            onChange={v =>
              set(x => {
                x.scope = v;
              })
            }
          />
        </label>
        <label className="grid gap-1">
          <span className="text-[12.5px] font-semibold">Risk</span>
          <Segmented
            value={f.risk}
            disabled={readOnly}
            options={RISKS}
            onChange={v =>
              set(x => {
                x.risk = v;
              })
            }
          />
        </label>
        {f.risk > 0 && (
          <input
            value={f.riskNote}
            readOnly={readOnly}
            onChange={e =>
              set(x => {
                x.riskNote = e.target.value.slice(0, 1000);
              })
            }
            placeholder="Risk ne? Nasıl azaltılır?"
            className="h-9 min-w-[220px] flex-1 self-end rounded-[10px] bg-card px-3 text-[13.5px] shadow-card outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        )}
      </div>

      <div className="grid gap-1.5">
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] font-semibold">Kabul kriterleri</span>
          <span className="text-[12.5px] text-muted-foreground">"Bitti" demek için ne doğru olmalı?</span>
          <span className="flex-1" />
          {!readOnly && pending.length > 0 && (
            <Button size="sm" variant="secondary" onClick={() => toTask(pending.map(a => a.id))}>
              <ListChecks />
              {pending.length} kriteri göreve çevir
            </Button>
          )}
        </div>
        {f.accept.map(a => {
          const t = taskOf(a.task);
          return (
            <div key={a.id} className="group flex items-center gap-2 rounded-[10px] px-1.5 py-1 hover:bg-foreground/[.03]">
              {t?.col === 'done' ? (
                <CheckCircle weight="fill" className="size-4 shrink-0 text-success-fg" />
              ) : (
                <Circle className={cn('size-4 shrink-0', t ? 'text-primary' : 'text-muted-foreground')} />
              )}
              <input
                value={a.text}
                readOnly={readOnly}
                maxLength={300}
                aria-label="Kabul kriteri"
                onChange={e =>
                  set(x => {
                    const k = x.accept.find(y => y.id === a.id);
                    if (k) k.text = e.target.value;
                  })
                }
                className={cn('min-w-0 flex-1 bg-transparent py-1 text-[14px] outline-none', t?.col === 'done' && 'text-muted-foreground line-through')}
              />
              {t ? (
                <a
                  href="#/gorevler"
                  onClick={() => {
                    try {
                      sessionStorage.setItem('moganbox-open-task', t.id);
                    } catch {
                      /* yok */
                    }
                  }}
                  className="flex shrink-0 items-center gap-1 text-[12.5px] text-primary hover:underline"
                >
                  {t.col === 'done' ? 'bitti' : t.col === 'doing' ? 'yapılıyor' : 'görev'}
                  <ArrowSquareOut className="size-3" />
                </a>
              ) : (
                !readOnly &&
                a.text.trim() && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                    onClick={() => toTask([a.id])}
                  >
                    Göreve çevir
                  </Button>
                )
              )}
              {!readOnly && (
                <button
                  type="button"
                  aria-label="Kriteri sil"
                  onClick={() =>
                    set(x => {
                      x.accept = x.accept.filter(y => y.id !== a.id);
                    })
                  }
                  className="rounded-md p-1 text-muted-foreground opacity-0 hover:bg-muted group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          );
        })}
        {!readOnly && (
          <form
            className="flex items-center gap-2 px-1.5"
            onSubmit={e => {
              e.preventDefault();
              const el = e.currentTarget.elements.namedItem('k') as HTMLInputElement;
              const v = el.value.trim();
              if (!v) return;
              set(x => {
                x.accept = [...x.accept, { id: 'a' + uid(), text: v.slice(0, 300) }].slice(0, 40);
              });
              el.value = '';
            }}
          >
            <Plus className="size-4 shrink-0 text-muted-foreground" />
            <input
              name="k"
              placeholder="Kriter ekle, Enter (ör. Balık 2-8 sn içinde vurur)"
              aria-label="Kriter ekle"
              maxLength={300}
              className="min-w-0 flex-1 bg-transparent py-1.5 text-[14px] outline-none placeholder:text-muted-foreground"
            />
          </form>
        )}
        {st.n > 0 && <Progress value={st.pts ? (st.dpts / st.pts) * 100 : 0} tone={st.d === st.n ? 'success' : 'primary'} className="mt-1" />}
      </div>

      {st.notes.length > 0 && (
        <div className="grid gap-1.5">
          <span className="text-[12.5px] font-semibold">Oyun testlerinden ({st.notes.length} not)</span>
          <div className="flex flex-wrap gap-1.5 text-[12.5px]">
            {NOTE_TAGS.map(([k, n, e]) => {
              const c = st.notes.filter(x => x.tag === k).length;
              return c ? (
                <span key={k} className="rounded-full bg-card px-2 py-0.5 shadow-card">
                  {e} {n}: {c}
                </span>
              ) : null;
            })}
          </div>
          {st.notes
            .slice(-3)
            .reverse()
            .map(n => (
              <p key={n.id} className="truncate text-[13px] text-muted-foreground">
                {NOTE_TAGS.find(x => x[0] === n.tag)?.[2]} {n.text} <span className="opacity-70">· {n.who}</span>
              </p>
            ))}
        </div>
      )}
    </div>
  );
}
