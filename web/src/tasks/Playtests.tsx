import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  ArrowLeft,
  ArrowRight,
  Bug,
  CheckCircle,
  Image as ImageIcon,
  ListChecks,
  Lock,
  LockOpen,
  Plus,
  SquaresFour,
  Star,
  Trash,
  UsersThree,
  X,
} from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { NOTE_TAGS, newTask, tasksClean, tasksMerge, tasksTemplate, type Board, type NoteTag, type Playtest, type TestNote } from '@/lib/tasks';
import { useSyncedDoc } from '@/lib/useSyncedDoc';
import { cn, fmtDay, todayIso, uid } from '@/lib/utils';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Badge, Card, Empty, Note, Skeleton } from '@/components/ui/misc';
import { BOARD_SCHEMA, bounds, freeSpot, type Card as BoardCard } from '@/board/model';
import { playtestCards } from '@/board/templates';
import { uploadImage } from '@/board/images';
import { gddClean } from '@/lib/gdd';

const TAG_TONE: Record<NoteTag, string> = { joy: 'bg-success/[.12]', confused: 'bg-orange/[.13]', bug: 'bg-destructive/[.1]', idea: 'bg-info/[.12]' };
const clock = (iso: string) => (iso ? new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '');
const STOP = new Set(
  'bir için ama çok daha gibi sonra şimdi oyun oyunu oyuncu nasıl neden nerede biraz zaman olarak olan olur oldu değil yerine kadar daha bunu şunu buraya orada'.split(
    ' ',
  ),
);

/** Kafa karışıklığı notlarında en sık geçen kelimeler; her kelime oturum başına bir kez sayılır. */
export function confusionHotspots(tests: Playtest[], last = 5) {
  const recent = [...tests]
    .filter(t => t.notes.length)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, last);
  const count = new Map<string, Set<string>>();
  for (const t of recent)
    for (const n of t.notes) {
      if (n.tag !== 'confused') continue;
      for (const w of n.text.toLocaleLowerCase('tr').match(/[\p{L}]{4,}/gu) || []) if (!STOP.has(w)) count.set(w, (count.get(w) || new Set()).add(t.id));
    }
  return {
    sessions: recent.length,
    top: [...count.entries()]
      .map(([w, s]) => [w, s.size] as const)
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4),
  };
}

export function PlaytestsTab() {
  const { readOnly } = useApp();
  const doc = useSyncedDoc<Board>({ docId: 2, clean: tasksClean, template: tasksTemplate, merge: tasksMerge, readOnly, onError: m => toast.error(m) });
  const b = doc.data;
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  if (!b) return <Skeleton className="h-64 rounded-[10px]" />;
  const tests = [...(b.tests || [])].sort((x, y) => y.date.localeCompare(x.date));
  const cur = open ? tests.find(t => t.id === open) : null;
  if (cur) return <Session b={b} t={cur} update={doc.update} readOnly={readOnly} onBack={() => setOpen(null)} />;
  const hot = confusionHotspots(tests);
  const scored = tests
    .filter(t => t.fun > 0)
    .slice(0, 10)
    .reverse();

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto max-w-[60ch] text-[13px] text-muted-foreground">
          Birine oyunu oynat, sessizce izle ve gördüğünü tek satırla not al. Oturum sonunda notlar tek tıkla hata ve göreve dönüşür.
        </p>
        {!readOnly && (
          <Button onClick={() => setCreating(true)}>
            <Plus />
            Yeni oturum
          </Button>
        )}
      </div>
      {(hot.top.length > 0 || scored.length > 1) && (
        <div className="grid gap-3 lg:grid-cols-2">
          {hot.top.length > 0 && (
            <Note tone="warning" title={`Son ${hot.sessions} testte en sık kafa karıştıran`}>
              {hot.top.map(([w, n], i) => (
                <span key={w}>
                  {i ? ', ' : ''}
                  <b>{w}</b> ({n} kişi)
                </span>
              ))}
              . Bu kelimeler kafa karışıklığı notlarında birden fazla oturumda geçti.
            </Note>
          )}
          {scored.length > 1 && (
            <Card className="flex items-center gap-4 p-4">
              <Star weight="fill" className="size-5 shrink-0 text-warning" />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold">Eğlence puanı</div>
                <div className="text-[12.5px] text-muted-foreground">
                  Ortalama {(scored.reduce((s, t) => s + t.fun, 0) / scored.length).toFixed(1).replace('.', ',')} / 5 · son {scored.length} oturum
                </div>
              </div>
              <div className="flex h-10 items-end gap-1" aria-label="Oturum puanları">
                {scored.map(t => (
                  <span key={t.id} title={`${t.name}: ${t.fun}`} className="w-2.5 rounded-t bg-warning/80" style={{ height: `${t.fun * 20}%` }} />
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
      {!tests.length ? (
        <Card>
          <Empty icon={UsersThree} title="Henüz oyun testi yok" className="py-14">
            İlk testi bir arkadaşınla yap: hedefini yaz ("İlk 10 dakika anlaşılıyor mu?"), telefonu ver, sadece izle ve not al.
          </Empty>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {tests.map(t => {
            const c = Object.fromEntries(NOTE_TAGS.map(([k]) => [k, t.notes.filter(n => n.tag === k).length])) as Record<NoteTag, number>;
            const pending = t.notes.filter(n => n.tag !== 'joy' && !n.task).length;
            return (
              <button
                key={t.id}
                type="button"
                data-test={t.id}
                onClick={() => setOpen(t.id)}
                className="ui-card grid gap-3 p-4 text-left transition-shadow hover:shadow-soft"
              >
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/[.12] text-[15px] font-semibold text-primary">
                    {(t.name || '?').slice(0, 1).toLocaleUpperCase('tr')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-semibold">{t.name || 'Adsız testçi'}</div>
                    <div className="truncate text-[12.5px] text-muted-foreground">
                      {[fmtDay(t.date), t.device, t.build && `build ${t.build}`].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  {t.closed ? (
                    <Badge tone="muted">
                      <Lock weight="fill" />
                      Kapandı
                    </Badge>
                  ) : (
                    <Badge tone="success">Açık</Badge>
                  )}
                </div>
                {t.goal && <p className="line-clamp-2 text-[13px] text-secondary-foreground">{t.goal}</p>}
                <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
                  {NOTE_TAGS.map(([k, , e]) => (
                    <span key={k} className={cn('rounded-full px-2 py-0.5 tabular-nums', TAG_TONE[k])}>
                      {e} {c[k]}
                    </span>
                  ))}
                  {t.fun > 0 && (
                    <span className="ml-auto flex items-center gap-0.5 text-warning">
                      <Star weight="fill" className="size-3.5" />
                      {t.fun}
                    </span>
                  )}
                </div>
                {pending > 0 && <span className="text-[12.5px] font-medium text-primary">{pending} not göreve dönüştürülmeyi bekliyor</span>}
              </button>
            );
          })}
        </div>
      )}
      <NewSession
        open={creating}
        b={b}
        onClose={() => setCreating(false)}
        onCreate={t => {
          doc.update(d => {
            d.tests = [...(d.tests || []), t];
          }, t.id);
          setCreating(false);
          setOpen(t.id);
        }}
      />
    </>
  );
}

function NewSession({ open, b, onClose, onCreate }: { open: boolean; b: Board; onClose: () => void; onCreate: (t: Playtest) => void }) {
  const [f, setF] = useState({ name: '', device: '', build: '', goal: '' });
  useEffect(() => {
    if (open) setF({ name: '', device: '', build: '', goal: '' });
  }, [open]);
  const builds = [...new Set((b.tests || []).map(t => t.build).filter(Boolean))];
  const devices = [...new Set((b.tests || []).map(t => t.device).filter(Boolean))];
  return (
    <Dialog
      open={open}
      onOpenChange={o => {
        if (!o) onClose();
      }}
    >
      {open && (
        <DialogContent title="Yeni oyun testi" description="Kim, hangi cihazda, hangi build'i oynuyor ve neyi öğrenmek istiyorsun?">
          <form
            className="grid gap-4"
            onSubmit={e => {
              e.preventDefault();
              onCreate({
                id: 'p' + uid(),
                name: f.name.trim().slice(0, 80) || 'Testçi',
                device: f.device.trim().slice(0, 80),
                build: f.build.trim().slice(0, 40),
                date: todayIso(),
                goal: f.goal.trim().slice(0, 300),
                notes: [],
                fun: 0,
                best: '',
                closed: false,
              });
            }}
          >
            <Field label="Testçinin adı ya da takma adı">
              <Input autoFocus value={f.name} maxLength={80} placeholder="ör. Ayşe" onChange={e => setF({ ...f, name: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Cihaz">
                <Input list="pt-devices" value={f.device} maxLength={80} placeholder="iPhone 13" onChange={e => setF({ ...f, device: e.target.value })} />
                <datalist id="pt-devices">
                  {devices.map(d => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </Field>
              <Field label="Build">
                <Input list="pt-builds" value={f.build} maxLength={40} placeholder="0.4.2" onChange={e => setF({ ...f, build: e.target.value })} />
                <datalist id="pt-builds">
                  {builds.map(d => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </Field>
            </div>
            <Field label="Test hedefi">
              <Textarea
                rows={2}
                value={f.goal}
                maxLength={300}
                placeholder="İlk 10 dakika anlaşılıyor mu?"
                onChange={e => setF({ ...f, goal: e.target.value })}
              />
            </Field>
            <Button type="submit">
              <Plus />
              Oturumu başlat
            </Button>
          </form>
        </DialogContent>
      )}
    </Dialog>
  );
}

type Upd = (fn: (d: Board) => void, touched?: string) => void;
function Session({ b, t, update, readOnly, onBack }: { b: Board; t: Playtest; update: Upd; readOnly: boolean; onBack: () => void }) {
  // Notu tasarım belgesindeki bir özelliğe bağlamak için özellik listesi
  const [feats, setFeats] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    api<{ data: unknown }>('doc_load', { query: { doc: 1 } })
      .then(r => setFeats((gddClean(r.data)?.sections || []).filter(x => x.kind === 'feature').map(x => ({ id: x.id, title: x.title }))))
      .catch(() => {});
  }, []);
  const [tag, setTag] = useState<NoteTag>('confused');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const addShot = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const card = await uploadImage(file);
      if (card?.src) {
        const src = card.src;
        set(x => {
          x.shots = [...(x.shots || []), src].slice(0, 20);
        });
      } else toast.error('Bu dosya bir görsel değil.');
    } catch (e: any) {
      if (e?.message !== 'auth') toast.error(e?.message || 'Görsel yüklenemedi.');
    } finally {
      setUploading(false);
    }
  };
  const set = (fn: (x: Playtest) => void) =>
    update(d => {
      const x = d.tests?.find(y => y.id === t.id);
      if (x) fn(x);
    }, t.id);
  const add = () => {
    const v = text.trim();
    if (!v) return;
    set(x => {
      x.notes.push({ id: 'n' + uid(), at: new Date().toISOString(), tag, text: v.slice(0, 500) });
    });
    setText('');
  };
  const source = `Oyun testi: ${t.name || 'Testçi'} · ${fmtDay(t.date)}${t.goal ? ` · hedef: ${t.goal}` : ''}`;
  const toTask = (n: TestNote) => {
    const feat = n.feature ? { feat: n.feature } : {};
    const task =
      n.tag === 'bug'
        ? newTask(n.text.slice(0, 300), 'todo', {
            ...feat,
            kind: 'bug',
            disc: 'code',
            notes: source,
            bug: { sev: 3, steps: '', expected: '', actual: n.text.slice(0, 1000), device: t.device, build: t.build, freq: '' },
          })
        : newTask(n.text.slice(0, 300), 'todo', { ...feat, disc: 'design', notes: `${n.tag === 'confused' ? 'Kafa karışıklığı' : 'Fikir'} · ${source}` });
    return task;
  };
  const convert = (list: TestNote[]) => {
    if (!list.length) return;
    const made = list.map(n => ({ n, task: toTask(n) }));
    update(d => {
      d.tasks.push(...made.map(m => m.task));
      const x = d.tests?.find(y => y.id === t.id);
      if (x)
        for (const m of made) {
          const k = x.notes.find(y => y.id === m.n.id);
          if (k) k.task = m.task.id;
        }
    }, t.id);
    for (const m of made) update(() => {}, m.task.id);
    const bugs = made.filter(m => m.n.tag === 'bug').length;
    toast.success(
      `${bugs ? `${bugs} hata` : ''}${bugs && made.length - bugs ? ', ' : ''}${made.length - bugs ? `${made.length - bugs} görev` : ''} oluşturuldu.`,
    );
  };
  const pending = t.notes.filter(n => n.tag !== 'joy' && !n.task);
  const dump = async () => {
    setBusy(true);
    try {
      for (let i = 0; i < 3; i++) {
        const r = await api<{ rev: number; data: { cards: BoardCard[]; links: unknown[] } | null }>('load', { query: { board: 1 } });
        const data = r.data && Array.isArray(r.data.cards) ? r.data : { cards: [], links: [] };
        const size = playtestCards(0, 0, '', t.notes);
        const content = data.cards.filter(c => c.type !== 'frame');
        const [x, y] = content.length ? freeSpot(data.cards, bounds(content).x2 + 120, bounds(content).y1, size.w, size.h) : [0, 0];
        const out = playtestCards(x, y, `Oyun testi bulguları: ${t.name || 'Testçi'} · ${fmtDay(t.date)}`, t.notes);
        const now = Date.now();
        const w = await api('save', {
          json: {
            board: 1,
            rev: r.rev || 0,
            data: { ...data, cards: [...data.cards, ...out.cards.map(c => ({ ...c, created: now }))], links: [...data.links, ...out.links], v: BOARD_SCHEMA },
          },
        });
        if (w.status !== 409) {
          toast.success('Notlar panoya döküldü: dört sütun, benzerlerini yan yana getir.', {
            action: {
              label: 'Panoya git',
              onClick: () => {
                try {
                  sessionStorage.setItem('moganbox-focus-card', out.cards[0].id);
                } catch {
                  /* yok */
                }
                location.hash = '#/pano';
              },
            },
          });
          return;
        }
      }
      throw new Error('Pano o sırada değişiyordu. Birazdan tekrar dene.');
    } catch (e: any) {
      toast.error(e?.message || 'Panoya dökülemedi.');
    } finally {
      setBusy(false);
    }
  };
  const taskOf = (id?: string) => (id ? b.tasks.find(x => x.id === id) : undefined);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft />
          Oturumlar
        </Button>
        <div className="mr-auto min-w-0">
          <h2 className="truncate text-[20px] font-semibold tracking-[-0.02em]">{t.name || 'Testçi'}</h2>
          <p className="truncate text-[12.5px] text-muted-foreground">
            {[fmtDay(t.date), t.device, t.build && `build ${t.build}`].filter(Boolean).join(' · ')}
          </p>
        </div>
        {!readOnly && (
          <Button variant="secondary" size="sm" busy={busy} disabled={!t.notes.length} onClick={dump}>
            <SquaresFour />
            Panoya dök
          </Button>
        )}
        {!readOnly && (
          <Button
            variant={t.closed ? 'secondary' : 'default'}
            size="sm"
            onClick={() =>
              set(x => {
                x.closed = !x.closed;
              })
            }
          >
            {t.closed ? (
              <>
                <LockOpen />
                Yeniden aç
              </>
            ) : (
              <>
                <Lock />
                Oturumu kapat
              </>
            )}
          </Button>
        )}
      </div>
      {t.goal && (
        <Note tone="info" title="Test hedefi">
          {t.goal}
        </Note>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <Card className="p-4 sm:p-5">
          {!readOnly && !t.closed && (
            <form
              className="grid gap-2.5"
              onSubmit={e => {
                e.preventDefault();
                add();
              }}
            >
              <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Not türü">
                {NOTE_TAGS.map(([k, name, e]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={tag === k}
                    onClick={() => setTag(k)}
                    className={cn(
                      'grid place-items-center gap-0.5 rounded-[8px] py-2 text-[12.5px] font-medium transition-colors',
                      tag === k ? cn(TAG_TONE[k], 'ring-2 ring-foreground/15') : 'bg-foreground/[.04] text-muted-foreground hover:bg-foreground/[.07]',
                    )}
                  >
                    <span className="text-[20px] leading-none">{e}</span>
                    <span className="truncate">{name}</span>
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  value={text}
                  onChange={e => setText(e.target.value)}
                  maxLength={500}
                  autoFocus
                  placeholder="Ne gördün? Enter ile ekle"
                  aria-label="Gözlem notu"
                  className="h-11 text-[15px]"
                />
                <Button type="submit" size="lg" disabled={!text.trim()} aria-label="Notu ekle">
                  <Plus />
                </Button>
              </div>
            </form>
          )}
          <div className={cn('grid gap-1.5', !readOnly && !t.closed && 'mt-4')}>
            {!t.notes.length && (
              <p className="py-8 text-center text-[13px] text-muted-foreground">Henüz not yok. Testçi oynarken gördüklerini tek satırla yaz.</p>
            )}
            {[...t.notes].reverse().map(n => {
              const tk = taskOf(n.task),
                e = NOTE_TAGS.find(x => x[0] === n.tag)!;
              return (
                <div key={n.id} data-note={n.id} className={cn('group flex items-start gap-2.5 rounded-[8px] px-3 py-2.5', TAG_TONE[n.tag])}>
                  <span className="text-[17px] leading-6" title={e[1]}>
                    {e[2]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-wrap break-words text-[13px] leading-6">{n.text}</p>
                    <p className="text-[11.5px] text-muted-foreground">
                      {clock(n.at)}
                      {tk ? ` · ${tk.kind === 'bug' ? 'hata kaydı' : 'görev'}: ${tk.col === 'done' ? 'bitti' : tk.scope ? 'kapsam dışı' : 'açık'}` : ''}
                    </p>
                  </div>
                  {feats.length > 0 && (
                    <select
                      className="h-8 max-w-[130px] shrink-0 rounded-[8px] bg-card/70 px-1.5 text-[12.5px]"
                      disabled={readOnly}
                      value={n.feature || ''}
                      aria-label="Hangi özellik?"
                      title="Hangi özellikle ilgili?"
                      onChange={e =>
                        set(x => {
                          const k = x.notes.find(y => y.id === n.id);
                          if (k) {
                            if (e.target.value) k.feature = e.target.value;
                            else delete k.feature;
                          }
                        })
                      }
                    >
                      <option value="">Özellik…</option>
                      {feats.map(f => (
                        <option key={f.id} value={f.id}>
                          {f.title}
                        </option>
                      ))}
                    </select>
                  )}
                  {!readOnly && n.tag !== 'joy' && !n.task && (
                    <Button size="sm" variant="ghost" onClick={() => convert([n])}>
                      {n.tag === 'bug' ? (
                        <>
                          <Bug />
                          Hata yap
                        </>
                      ) : (
                        <>
                          <ListChecks />
                          Görev yap
                        </>
                      )}
                    </Button>
                  )}
                  {tk && <CheckCircle weight="fill" className="mt-1 size-4 shrink-0 text-success-fg" aria-label="Dönüştürüldü" />}
                  {!readOnly && !n.task && (
                    <button
                      type="button"
                      aria-label="Notu sil"
                      onClick={() =>
                        set(x => {
                          x.notes = x.notes.filter(y => y.id !== n.id);
                        })
                      }
                      className="rounded-md p-1 text-muted-foreground opacity-0 hover:bg-card group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        <div className="grid gap-4">
          <Card className="grid gap-3 p-4 sm:p-5">
            <h3 className="text-[15px] font-semibold">Oturum sonu</h3>
            <Field label="1–5 arası ne kadar eğlendi?">
              <div className="flex gap-1" role="radiogroup" aria-label="Eğlence puanı">
                {[1, 2, 3, 4, 5].map(s => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={t.fun === s}
                    aria-label={`${s} puan`}
                    disabled={readOnly}
                    onClick={() =>
                      set(x => {
                        x.fun = x.fun === s ? 0 : s;
                      })
                    }
                    className={cn(
                      'grid size-10 place-items-center rounded-[12px] transition-colors',
                      s <= t.fun ? 'text-warning' : 'text-muted-foreground/40 hover:text-warning/60',
                    )}
                  >
                    <Star weight="fill" className="size-6" />
                  </button>
                ))}
              </div>
            </Field>
            <Field label="En sevdiği an?">
              <Textarea
                rows={2}
                readOnly={readOnly}
                value={t.best}
                maxLength={300}
                placeholder="ör. İlk balığı yakaladığında güldü"
                onChange={e =>
                  set(x => {
                    x.best = e.target.value;
                  })
                }
              />
            </Field>
            {!readOnly && (
              <Button disabled={!pending.length} onClick={() => convert(pending)}>
                <ArrowRight />
                {pending.length ? `${pending.length} notu hata ve göreve dönüştür` : 'Dönüştürülecek not yok'}
              </Button>
            )}
            <p className="text-[12.5px] text-muted-foreground">
              🐞 notlar hata kaydı olur (cihaz ve build bu oturumdan gelir), 😕 ve 💡 notlar görev olur. 😊 notlar neyin korunması gerektiğini hatırlatır.
            </p>
          </Card>
          <Card className="grid gap-3 p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <ImageIcon weight="fill" className="size-4 text-info" />
              <h3 className="mr-auto text-[15px] font-semibold">Ekran görüntüleri</h3>
              {!readOnly && (
                <label className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'cursor-pointer', uploading && 'pointer-events-none opacity-60')}>
                  <Plus />
                  {uploading ? 'Yükleniyor…' : 'Görsel ekle'}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={e => {
                      void addShot(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>
            {t.shots?.length ? (
              <div className="grid grid-cols-3 gap-2">
                {t.shots.map(s => (
                  <div key={s} className="group relative aspect-video overflow-hidden rounded-[10px] bg-foreground/[.05]">
                    <img src={s} alt="" className="size-full object-cover" loading="lazy" />
                    {!readOnly && (
                      <button
                        type="button"
                        aria-label="Görseli çıkar"
                        onClick={() =>
                          set(x => {
                            x.shots = (x.shots || []).filter(y => y !== s);
                          })
                        }
                        className="absolute right-1 top-1 rounded-full bg-black/55 p-1 text-white opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                      >
                        <Trash className="size-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[12.5px] text-muted-foreground">Projeye yüklediğin görselleri bu oturuma iliştirebilirsin.</p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
