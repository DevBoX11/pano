import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  ArrowSquareOut,
  CalendarCheck,
  CheckSquare,
  DotsSixVertical,
  FileText,
  Lock,
  LockOpen,
  Play,
  Scissors,
  SquaresFour,
  Timer,
  Trash,
  ArrowBendDownRight,
  ClockClockwise,
  X,
} from '@phosphor-icons/react';
import { COLS, DISCS, FREQS, PRIO, SEVS, SIZES, TODAY_MAX, newTask, type Board, type Col, type Sev, type Task } from '@/lib/tasks';
import { cn, fmtTime, isDate, todayIso, uid } from '@/lib/utils';
import { DatePicker } from '@/components/ui/date-picker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Card, Note, Segmented } from '@/components/ui/misc';
import { FOCUS_CHOICES, startFocus } from './focus';

export const fmtMins = (m = 0) => (m < 60 ? `${m} dk` : `${Math.floor(m / 60)} sa${m % 60 ? ` ${m % 60} dk` : ''}`);

/** Görevin panodaki kartına gider. */
function showOnBoard(card: { board: number | string; id: string }) {
  try {
    sessionStorage.setItem('moganbox-focus-card', card.id);
  } catch {
    /* yok */
  }
  location.hash = card.board === 1 || card.board === '1' ? '#/pano' : `#/pano/${card.board}`;
}

type Upd = (fn: (d: Board) => void, touched?: string) => void;

export function TaskDialog({
  b,
  id,
  readOnly,
  onClose,
  update,
  onMove,
  onOpenDoc,
  docked,
}: {
  /** Geniş masaüstünde içeriğin sağında inceleme paneli olarak durur (pencere açmaz). */
  docked?: boolean;
  b: Board;
  id: string | null;
  readOnly: boolean;
  onClose: () => void;
  update: Upd;
  onMove: (t: Task, c: Col) => void;
  onOpenDoc: () => void;
}) {
  const t = id ? b.tasks.find(x => x.id === id) : null;
  const [confirm, setConfirm] = useState(false);
  const [scopeAsk, setScopeAsk] = useState<'later' | 'cut' | null>(null);
  const [scopeNote, setScopeNote] = useState('');
  const [blockOpen, setBlockOpen] = useState(false);
  useEffect(() => {
    setConfirm(false);
    setScopeAsk(null);
    setScopeNote('');
    setBlockOpen(false);
  }, [id]);
  const devices = useMemo(() => [...new Set(b.tasks.map(x => x.bug?.device).filter(Boolean) as string[])].slice(0, 12), [b]);
  const builds = useMemo(() => [...new Set(b.tasks.map(x => x.bug?.build).filter(Boolean) as string[])].slice(0, 12), [b]);
  const set = (fn: (x: Task) => void) => {
    if (t)
      update(d => {
        const x = d.tasks.find(y => y.id === t.id);
        if (x) fn(x);
      }, t.id);
  };
  const todayCount = b.tasks.filter(x => x.today === todayIso() && x.col !== 'done').length;

  if (!t) return null;
  const title = t.kind === 'bug' ? 'Hata' : 'Görev';
  const meta = [
    t.created && `Eklendi ${fmtTime.format(new Date(t.created))}`,
    t.doneAt && `bitti ${fmtTime.format(new Date(t.doneAt))}`,
    t.spent ? `odak ${fmtMins(t.spent)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const body = (
    <div className="grid gap-5">
      {t.scope && (
        <Note
          tone={t.scope === 'cut' ? 'danger' : 'info'}
          icon={t.scope === 'cut' ? Scissors : ClockClockwise}
          title={t.scope === 'cut' ? 'Kesildi: bu oyunda yok' : 'Sonraya bırakıldı'}
        >
          {t.scopeNote || 'Tahtada ve ilerlemede sayılmaz.'}{' '}
          {!readOnly && (
            <button
              className="font-semibold underline"
              onClick={() =>
                set(x => {
                  delete x.scope;
                  delete x.scopeNote;
                })
              }
            >
              Tahtaya geri al
            </button>
          )}
        </Note>
      )}
      <Field label="Başlık">
        <Textarea
          rows={2}
          autoFocus={!t.title}
          readOnly={readOnly}
          value={t.title}
          placeholder={t.kind === 'bug' ? 'Ne bozuk? (ör. Olta atınca oyun donuyor)' : 'Ne yapılacak?'}
          maxLength={300}
          onChange={e =>
            set(x => {
              x.title = e.target.value.replace(/\s*\n+\s*/g, ' ');
            })
          }
          className="text-[15px] font-medium"
        />
      </Field>
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        <Field label="Tür">
          <Segmented
            value={t.kind === 'bug' ? 'bug' : 'task'}
            disabled={readOnly}
            options={[
              ['task', 'Görev'],
              ['bug', 'Hata'],
            ]}
            onChange={v =>
              set(x => {
                if (v === 'bug') {
                  x.kind = 'bug';
                  x.bug = x.bug || { sev: 3, steps: '', expected: '', actual: '', device: '', build: '', freq: '' };
                  if (!x.disc) x.disc = 'code';
                } else {
                  delete x.kind;
                }
              })
            }
          />
        </Field>
        <Field label="Durum">
          <Segmented value={t.col} options={COLS} disabled={readOnly} onChange={c => onMove(t, c)} />
        </Field>
      </div>

      {t.kind === 'bug' && t.bug && <BugFields t={t} set={set} readOnly={readOnly} devices={devices} builds={builds} />}

      <Field label="Disiplin">
        <div className="flex flex-wrap gap-1.5">
          {DISCS.map(([d, name, h]) => (
            <button
              key={d}
              type="button"
              disabled={readOnly}
              aria-pressed={t.disc === d}
              onClick={() =>
                set(x => {
                  if (x.disc === d) delete x.disc;
                  else x.disc = d;
                })
              }
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors',
                t.disc === d ? 'text-white' : 'bg-foreground/[.05] hover:bg-foreground/[.09]',
              )}
              style={t.disc === d ? { background: `hsl(${h} 60% 48%)` } : undefined}
            >
              <span className="size-2 rounded-full" style={{ background: `hsl(${h} 65% 52%)`, boxShadow: t.disc === d ? '0 0 0 1.5px white' : undefined }} />
              {name}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Boyut">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            value={t.size || ('' as any)}
            disabled={readOnly}
            options={SIZES.map(([s]) => [s, s] as [any, string])}
            onChange={v =>
              set(x => {
                x.size = v;
              })
            }
          />
          <span className="text-[13px] text-muted-foreground">{t.size ? SIZES.find(s => s[0] === t.size)?.[2] : 'Seçilmedi: tahminde M sayılır'}</span>
        </div>
      </Field>
      {t.size === 'XL' && (
        <Note tone="warning" title="Bu tek görev için büyük">
          2–3 göreve bölmek tahmini çok iyileştirir. Aşağıya alt görevler yaz, sonra her birini "Ayrı görev yap" ile çıkar.
        </Note>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Kilometre taşı">
          <NativeSelect
            value={t.ms}
            disabled={readOnly}
            onChange={e =>
              set(x => {
                x.ms = e.target.value;
              })
            }
          >
            <option value="">Yok</option>
            {b.milestones.map(m => (
              <option key={m.id} value={m.id}>
                {m.title || 'Adsız'}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Bitiş tarihi">
          <DatePicker
            value={t.due}
            disabled={readOnly}
            aria-label="Bitiş tarihi"
            onChange={v =>
              set(x => {
                x.due = isDate(v) ? v : '';
              })
            }
          />
        </Field>
      </div>
      <Field label="Öncelik">
        <Segmented
          value={t.prio}
          options={PRIO}
          disabled={readOnly}
          onChange={v =>
            set(x => {
              x.prio = v;
            })
          }
        />
      </Field>

      <Subtasks t={t} set={set} update={update} readOnly={readOnly} />
      <Blocker t={t} b={b} set={set} readOnly={readOnly} open={blockOpen} setOpen={setBlockOpen} />

      <Field label="Notlar">
        <Textarea
          rows={5}
          readOnly={readOnly}
          value={t.notes}
          placeholder="Ayrıntılar, bağlantılar, fikirler…"
          maxLength={5000}
          onChange={e =>
            set(x => {
              x.notes = e.target.value;
            })
          }
        />
      </Field>

      {!readOnly && t.col !== 'done' && !t.scope && (
        <Card className="grid gap-3 p-3.5 shadow-none">
          <div className="flex flex-wrap items-center gap-2">
            <Timer weight="fill" className="size-4 text-primary" />
            <span className="mr-auto text-[13px] font-medium">
              Odaklan{t.spent ? <span className="font-normal text-muted-foreground"> · şimdiye kadar {fmtMins(t.spent)}</span> : null}
            </span>
            {FOCUS_CHOICES.map(m => (
              <Button
                key={m}
                size="sm"
                variant="secondary"
                onClick={() => {
                  startFocus(t.id, t.title || 'Adsız görev', m);
                  if (t.col === 'todo') onMove(t, 'doing');
                  onClose();
                }}
              >
                <Play weight="fill" />
                {m} dk
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <CalendarCheck weight="fill" className="size-4 text-success-fg" />
            <span className="mr-auto text-[13px] font-medium">
              {t.today === todayIso() ? 'Bugünün işlerinde' : 'Bugünün işleri'}{' '}
              <span className="font-normal text-muted-foreground">
                ({todayCount}/{TODAY_MAX})
              </span>
            </span>
            {t.today === todayIso() ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  set(x => {
                    delete x.today;
                  })
                }
              >
                Bugünden çıkar
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                disabled={todayCount >= TODAY_MAX}
                title={todayCount >= TODAY_MAX ? 'Bugün zaten 3 iş var' : undefined}
                onClick={() =>
                  set(x => {
                    x.today = todayIso();
                  })
                }
              >
                Bugüne ekle
              </Button>
            )}
          </div>
        </Card>
      )}

      {t.card && (
        <Card className="flex items-center gap-3 p-3 shadow-none">
          <SquaresFour weight="fill" className="size-4 text-muted-foreground" />
          <span className="flex-1 text-sm text-muted-foreground">Bu görev bir pano kartından oluşturuldu.</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              onClose();
              showOnBoard(t.card!);
            }}
          >
            <ArrowSquareOut />
            Panoda göster
          </Button>
        </Card>
      )}
      {t.src && (
        <Card className="flex items-center gap-3 p-3 shadow-none">
          <FileText className="size-4 text-muted-foreground" />
          <span className="flex-1 text-sm text-muted-foreground">Oyun tasarım belgesinden. Bitince belgede de işaretlenir.</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              onClose();
              onOpenDoc();
            }}
          >
            Belgede aç
          </Button>
        </Card>
      )}

      {!readOnly && (
        <div className="grid gap-2">
          {scopeAsk && (
            <form
              className="flex gap-2"
              onSubmit={e => {
                e.preventDefault();
                const s = scopeAsk;
                set(x => {
                  x.scope = s;
                  if (scopeNote.trim()) x.scopeNote = scopeNote.trim().slice(0, 300);
                  else delete x.scopeNote;
                  delete x.today;
                });
                toast.success(s === 'cut' ? 'Kesildi. Kapsam listesinden geri alabilirsin.' : 'Sonraya bırakıldı.');
                onClose();
              }}
            >
              <Input autoFocus value={scopeNote} onChange={e => setScopeNote(e.target.value)} placeholder="Neden? (isteğe bağlı)" maxLength={300} />
              <Button type="submit" variant={scopeAsk === 'cut' ? 'destructive' : 'default'}>
                {scopeAsk === 'cut' ? 'Kes' : 'Sonraya at'}
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label="Vazgeç" onClick={() => setScopeAsk(null)}>
                <X />
              </Button>
            </form>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {!t.scope && !scopeAsk && (
              <>
                <Button variant="ghost" size="sm" onClick={() => setScopeAsk('later')}>
                  <ClockClockwise />
                  Sonraya at
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setScopeAsk('cut')}>
                  <Scissors />
                  Kes
                </Button>
              </>
            )}
            <span className="flex-1" />
            {confirm ? (
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>
                  Vazgeç
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    update(d => {
                      d.tasks = d.tasks.filter(x => x.id !== t.id);
                    });
                    onClose();
                    toast.success('Görev silindi.');
                  }}
                >
                  <Trash />
                  Evet, sil
                </Button>
              </div>
            ) : (
              <Button variant="ghost" size="sm" className="text-destructive-fg hover:text-destructive-fg" onClick={() => setConfirm(true)}>
                <Trash />
                Sil
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
  if (docked)
    return (
      <aside
        aria-label={title}
        className="surface flex w-[360px] shrink-0 flex-col overflow-hidden animate-fade-in 2xl:w-[400px]"
        onKeyDown={e => {
          // Pencere gibi: Esc paneli kapatır (açık bir menü ya da seçici kendi Esc'ini önce yakalar)
          if (e.key === 'Escape' && !e.defaultPrevented) onClose();
        }}
      >
        <div className="flex items-start gap-2 border-b border-foreground/[.07] px-3.5 py-2.5">
          <div className="grid min-w-0 flex-1 gap-0.5">
            <h2 className="text-[15px] font-semibold tracking-[-0.02em]">{title}</h2>
            {meta && <p className="truncate text-[11.5px] text-muted-foreground">{meta}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Paneli kapat"
            className="grid size-6 shrink-0 place-items-center rounded-[6px] text-muted-foreground hover:bg-foreground/[.07] hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-4 pt-3 scrollbar-thin">{body}</div>
      </aside>
    );
  return (
    <Dialog
      open
      onOpenChange={o => {
        if (!o) onClose();
      }}
    >
      <DialogContent title={title} description={meta}>
        {body}
      </DialogContent>
    </Dialog>
  );
}

function BugFields({
  t,
  set,
  readOnly,
  devices,
  builds,
}: {
  t: Task;
  set: (fn: (x: Task) => void) => void;
  readOnly: boolean;
  devices: string[];
  builds: string[];
}) {
  const g = t.bug!;
  const bug = (fn: (x: NonNullable<Task['bug']>) => void) =>
    set(x => {
      if (x.bug) fn(x.bug);
    });
  return (
    <div className="grid gap-4 rounded-[10px] bg-destructive/[.04] p-4 dark:bg-destructive/[.08]">
      <Field label="Şiddet">
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {SEVS.map(([s, name, dot]) => (
            <button
              key={s}
              type="button"
              disabled={readOnly}
              aria-pressed={g.sev === s}
              onClick={() =>
                bug(x => {
                  x.sev = s as Sev;
                })
              }
              className={cn(
                'grid gap-0.5 rounded-[12px] px-2.5 py-2 text-left text-[12.5px] leading-tight transition-colors',
                g.sev === s ? 'bg-card shadow-card ring-2 ring-destructive/40' : 'bg-foreground/[.04] hover:bg-foreground/[.07]',
              )}
            >
              <span className="text-[15px]">{dot}</span>
              <span className="font-medium">{name}</span>
            </button>
          ))}
        </div>
      </Field>
      <Field label="Ne sıklıkla?">
        <Segmented
          value={g.freq || ('' as any)}
          disabled={readOnly}
          options={FREQS as any}
          onChange={v =>
            bug(x => {
              x.freq = v;
            })
          }
        />
      </Field>
      <Field label="Tekrar adımları">
        <Textarea
          rows={4}
          readOnly={readOnly}
          value={g.steps}
          maxLength={3000}
          placeholder={'1. Göle git\n2. Oltayı at\n3. …'}
          onChange={e =>
            bug(x => {
              x.steps = e.target.value;
            })
          }
          onKeyDown={e => {
            // Enter yeni satıra bir sonraki numarayı koyar
            if (e.key !== 'Enter' || e.shiftKey || readOnly) return;
            const el = e.currentTarget,
              before = el.value.slice(0, el.selectionStart),
              line = before.split('\n').pop() || '';
            const m = line.match(/^(\d+)\.\s/);
            if (!m) return;
            e.preventDefault();
            // Metin tarayıcının kendi yoluyla eklenir: imleç yerinde kalır, hızlı yazınca harf kaçmaz
            el.setRangeText(`\n${+m[1] + 1}. `, el.selectionStart, el.selectionEnd, 'end');
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Ne olmalıydı?">
          <Textarea
            rows={2}
            readOnly={readOnly}
            value={g.expected}
            maxLength={1000}
            onChange={e =>
              bug(x => {
                x.expected = e.target.value;
              })
            }
          />
        </Field>
        <Field label="Ne oldu?">
          <Textarea
            rows={2}
            readOnly={readOnly}
            value={g.actual}
            maxLength={1000}
            onChange={e =>
              bug(x => {
                x.actual = e.target.value;
              })
            }
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Cihaz">
          <Input
            list="bug-devices"
            readOnly={readOnly}
            value={g.device}
            maxLength={80}
            placeholder="iPhone 13, iOS 18"
            onChange={e =>
              bug(x => {
                x.device = e.target.value;
              })
            }
          />
          <datalist id="bug-devices">
            {devices.map(d => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </Field>
        <Field label="Build sürümü">
          <Input
            list="bug-builds"
            readOnly={readOnly}
            value={g.build}
            maxLength={40}
            placeholder="0.4.2"
            onChange={e =>
              bug(x => {
                x.build = e.target.value;
              })
            }
          />
          <datalist id="bug-builds">
            {builds.map(d => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </Field>
      </div>
    </div>
  );
}

function Subtasks({ t, set, update, readOnly }: { t: Task; set: (fn: (x: Task) => void) => void; update: Upd; readOnly: boolean }) {
  const [text, setText] = useState('');
  const drag = useRef<number | null>(null);
  const subs = t.subs || [];
  const done = subs.filter(s => s.done).length;
  const add = () => {
    const v = text.trim();
    if (!v) return;
    set(x => {
      x.subs = [...(x.subs || []), { id: 's' + uid(), text: v.slice(0, 200), done: false }].slice(0, 50);
    });
    setText('');
  };
  const split = (sid: string) => {
    const s = subs.find(x => x.id === sid);
    if (!s) return;
    const n = newTask(s.text, 'todo', { ms: t.ms, disc: t.disc, prio: t.prio });
    update(d => {
      const x = d.tasks.find(y => y.id === t.id);
      if (x) x.subs = (x.subs || []).filter(y => y.id !== sid);
      d.tasks.push(n);
    }, t.id);
    update(() => {}, n.id);
    toast.success(`"${s.text}" ayrı görev oldu.`);
  };
  return (
    <Field
      label={
        <span className="flex items-center gap-2">
          Alt görevler
          {subs.length ? (
            <span className="font-normal tabular-nums text-muted-foreground">
              {done}/{subs.length}
            </span>
          ) : null}
        </span>
      }
    >
      <div className="grid gap-1">
        {subs.map((s, i) => (
          <div
            key={s.id}
            className="group flex items-center gap-1.5 rounded-[10px] px-1 py-0.5 hover:bg-foreground/[.04]"
            draggable={!readOnly}
            onDragStart={() => {
              drag.current = i;
            }}
            onDragOver={e => e.preventDefault()}
            onDrop={() => {
              const from = drag.current;
              drag.current = null;
              if (from === null || from === i) return;
              set(x => {
                const l = [...(x.subs || [])];
                const [m] = l.splice(from, 1);
                l.splice(i, 0, m);
                x.subs = l;
              });
            }}
          >
            {!readOnly && <DotsSixVertical className="size-3.5 shrink-0 cursor-grab text-muted-foreground opacity-0 group-hover:opacity-100" aria-hidden />}
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-[hsl(var(--primary))]"
              checked={s.done}
              disabled={readOnly}
              aria-label={s.text}
              onChange={e =>
                set(x => {
                  const y = x.subs?.find(z => z.id === s.id);
                  if (y) y.done = e.target.checked;
                })
              }
            />
            <input
              value={s.text}
              readOnly={readOnly}
              maxLength={200}
              aria-label="Alt görev"
              onChange={e =>
                set(x => {
                  const y = x.subs?.find(z => z.id === s.id);
                  if (y) y.text = e.target.value;
                })
              }
              className={cn('min-w-0 flex-1 bg-transparent px-1 py-1 text-[13px] outline-none', s.done && 'text-muted-foreground line-through')}
            />
            {!readOnly && (
              <>
                <button
                  type="button"
                  onClick={() => split(s.id)}
                  title="Ayrı görev yap"
                  aria-label="Ayrı görev yap"
                  className="rounded-md p-1 text-muted-foreground opacity-0 hover:bg-muted hover:text-foreground group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                >
                  <ArrowBendDownRight className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    set(x => {
                      x.subs = (x.subs || []).filter(y => y.id !== s.id);
                    })
                  }
                  aria-label="Alt görevi sil"
                  className="rounded-md p-1 text-muted-foreground opacity-0 hover:bg-muted hover:text-destructive-fg group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                >
                  <X className="size-3.5" />
                </button>
              </>
            )}
          </div>
        ))}
        {!readOnly && (
          <div className="flex items-center gap-1.5 px-1">
            <CheckSquare className="size-4 shrink-0 text-muted-foreground" />
            <input
              value={text}
              onChange={e => setText(e.target.value)}
              maxLength={200}
              placeholder="Alt görev ekle, Enter"
              aria-label="Alt görev ekle"
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  add();
                }
              }}
              onBlur={add}
              className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-[13px] outline-none placeholder:text-muted-foreground"
            />
          </div>
        )}
        {!subs.length && readOnly && <span className="text-[13px] text-muted-foreground">Yok</span>}
      </div>
    </Field>
  );
}

function Blocker({
  t,
  b,
  set,
  readOnly,
  open,
  setOpen,
}: {
  t: Task;
  b: Board;
  set: (fn: (x: Task) => void) => void;
  readOnly: boolean;
  open: boolean;
  setOpen: (v: boolean) => void;
}) {
  const [note, setNote] = useState('');
  const [by, setBy] = useState('');
  useEffect(() => {
    if (open) {
      setNote(t.blocked?.note || '');
      setBy(t.blocked?.by || '');
    }
  }, [open]); // eslint-disable-line
  const by0 = t.blocked?.by ? b.tasks.find(x => x.id === t.blocked!.by) : null;
  if (t.blocked && !open)
    return (
      <div className="flex items-center gap-3 rounded-[8px] bg-destructive/[.07] px-3.5 py-2.5">
        <Lock weight="fill" className="size-4 shrink-0 text-destructive-fg" />
        <div className="min-w-0 flex-1 text-[13px]">
          <div className="font-semibold text-destructive-fg">Engellendi</div>
          <div className="truncate text-muted-foreground">
            {[t.blocked.note, by0 && `Bekliyor: ${by0.title}${by0.col === 'done' ? ' (bitti)' : ''}`].filter(Boolean).join(' · ')}
          </div>
        </div>
        {!readOnly && (
          <>
            <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
              Düzenle
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                set(x => {
                  delete x.blocked;
                })
              }
            >
              <LockOpen />
              Engeli kaldır
            </Button>
          </>
        )}
      </div>
    );
  if (readOnly) return null;
  if (!open)
    return (
      <div>
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
          <Lock />
          Engellendi olarak işaretle
        </Button>
      </div>
    );
  const others = b.tasks.filter(x => x.id !== t.id && x.col !== 'done' && !x.scope);
  return (
    <div className="grid gap-2 rounded-[8px] bg-foreground/[.04] p-3.5">
      <span className="text-[13px] font-semibold">Ne bekliyor?</span>
      <Input autoFocus value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder="ör. Ses dosyaları gelsin" />
      <NativeSelect value={by} onChange={e => setBy(e.target.value)} aria-label="Beklenen görev">
        <option value="">Başka bir görevi beklemiyor</option>
        {others.map(x => (
          <option key={x.id} value={x.id}>
            {x.title || 'Adsız görev'}
          </option>
        ))}
      </NativeSelect>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Vazgeç
        </Button>
        <Button
          size="sm"
          disabled={!note.trim() && !by}
          onClick={() => {
            set(x => {
              x.blocked = { note: note.trim().slice(0, 200), by };
              delete x.today;
            });
            setOpen(false);
          }}
        >
          <Lock />
          Engelle
        </Button>
      </div>
      <p className="text-[12.5px] text-muted-foreground">Beklenen görev bitince engel kendiliğinden kalkar.</p>
    </div>
  );
}
