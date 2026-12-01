import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/app';
import { can } from '@/lib/access';
import { toast } from 'sonner';
import { Copy, DownloadSimple, LinkSimple, Sparkle, Trash } from '@phosphor-icons/react';
import { api, SERVER_VERSION } from '@/lib/api';
import { cn, download, fmtTime, sqlDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Note, Segmented, Skeleton } from '@/components/ui/misc';
import { aiConfig, aiModels, saveAiConfig } from './ai';
import { Tag } from './cards';
import { CATEGORIES, cardText, clean, STATUSES, hexRgb, tagHue, TYPE_LABEL, valid, type Card } from './model';
import { colorsFor, csharp, ident, uniqueNames, unityColors } from './unity';
import { useBoard, type BoardStore } from './store';

const errText = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));
type PanelProps = { store: BoardStore; open: boolean; onOpenChange: (v: boolean) => void };

/* ================= arama ================= */
type Result = { key: string; type: Card['type']; text: string; where?: string; run: () => void };
export function SearchPanel({ store, onDone }: { store: BoardStore; onDone: () => void }) {
  const [q, setQ] = useState('');
  const [remote, setRemote] = useState<Result[]>([]);
  const ql = q.trim().toLocaleLowerCase('tr');
  const here = useMemo<Result[]>(
    () =>
      ql.length < 2
        ? []
        : store.cards
            .filter(c => cardText(c).toLocaleLowerCase('tr').includes(ql))
            .slice(0, 40)
            .map(c => ({
              key: c.id,
              type: c.type,
              text: cardText(c),
              run: () => {
                onDone();
                store.focusCard(c.id);
              },
            })),
    [ql, store, onDone],
  );
  useEffect(() => {
    if (ql.length < 2 || store.share) {
      setRemote([]);
      return;
    }
    let live = true;
    const t = setTimeout(async () => {
      try {
        const r = await api<{ results: { board: number; boardName: string; id: string; type: Card['type']; text: string }[] }>('search', {
          json: { q: q.trim() },
        });
        if (live)
          setRemote(
            r.results
              .filter(x => x.board !== store.boardId)
              .slice(0, 40)
              .map(x => ({
                key: `${x.board}:${x.id}`,
                type: x.type,
                text: x.text,
                where: x.boardName,
                run: () => {
                  onDone();
                  store.openBoard(x.board, x.boardName, { fromSearch: true, focus: x.id });
                },
              })),
          );
      } catch {
        /* sessiz */
      }
    }, 220);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [ql]); // eslint-disable-line
  const row = (r: Result) => {
    const [label, hue] = TYPE_LABEL[r.type] || ['Kart', 160];
    return (
      <button
        key={r.key}
        type="button"
        onClick={r.run}
        className="flex w-full items-center gap-2.5 rounded-[14px] px-2.5 py-2 text-left outline-none hover:bg-foreground/[.06] focus-visible:bg-primary focus-visible:text-primary-foreground"
      >
        <Tag name={label} hue={hue} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate text-[13px]">{r.text || '—'}</span>
        {r.where && <small className="shrink-0 truncate text-[11px] text-muted-foreground">{r.where}</small>}
      </button>
    );
  };
  return (
    <div className="grid gap-2 p-3">
      <Input
        autoFocus
        value={q}
        placeholder="Kartlarda ara…"
        onChange={e => setQ(e.target.value)}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            (here[0] || remote[0])?.run();
          }
        }}
      />
      <div className="grid max-h-[50vh] gap-0.5 overflow-y-auto scrollbar-thin">
        {ql.length < 2 ? (
          <p className="px-2 py-3 text-xs text-muted-foreground">En az 2 harf yaz. Başlık, not, yaratık, etiket, liste maddesi ve bağlantılarda arar.</p>
        ) : (
          <>
            <div className="px-2.5 pb-1 pt-2 text-[11.5px] font-medium text-muted-foreground">Bu pano · {here.length}</div>
            {here.length ? here.map(row) : <p className="px-2.5 pb-2 text-xs text-muted-foreground">Bu panoda bulunamadı.</p>}
            {remote.length > 0 && (
              <>
                <div className="px-2.5 pb-1 pt-3 text-[11.5px] font-medium text-muted-foreground">Diğer panolar · {remote.length}</div>
                {remote.map(row)}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ================= etiket süzgeci ================= */
export function FilterPanel({ store }: { store: BoardStore }) {
  useBoard(store);
  return (
    <div className="grid gap-3 p-4">
      <div className="flex items-center justify-between">
        <b className="text-[15px] font-semibold">Süz</b>
        {store.filter.size > 0 && (
          <Button variant="ghost" size="sm" onClick={() => store.clearFilter()}>
            Temizle
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">Seçtiklerine uymayan kartlar soluklaşır.</p>
      <FilterChips
        store={store}
        title="Durum"
        items={STATUSES.map(([id, name, hue]) => ['durum:' + id, name, hue, store.cards.filter(c => c.status === id).length] as const)}
      />
      <FilterChips
        store={store}
        title="Kategori"
        items={CATEGORIES.map(([id, name, hue]) => ['kat:' + id, name, hue, store.cards.filter(c => c.cat === id).length] as const)}
      />
      {store.tags.length > 0 && <span className="pt-1 text-[12px] font-semibold text-muted-foreground">Etiket</span>}
      <div className="flex flex-wrap gap-1.5">
        {store.tags.map(t => {
          const n = store.cards.filter(c => (c.tags || []).includes(t)).length,
            on = store.filter.has(t);
          return (
            <Tag
              key={t}
              name={`${t} · ${n}`}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              onClick={() => store.toggleFilter(t)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  store.toggleFilter(t);
                }
              }}
              hue={tagHue(t)}
              className={cn('cursor-pointer', !on && store.filter.size > 0 && 'opacity-45', on && 'ring-2 ring-primary/60')}
            />
          );
        })}
      </div>
    </div>
  );
}

function FilterChips({ store, title, items }: { store: BoardStore; title: string; items: readonly (readonly [string, string, number, number])[] }) {
  const used = items.filter(i => i[3] > 0 || store.filter.has(i[0]));
  if (!used.length) return null;
  return (
    <div className="grid gap-1.5">
      <span className="pt-1 text-[12px] font-semibold text-muted-foreground">{title}</span>
      <div className="flex flex-wrap gap-1.5">
        {used.map(([key, name, hue, n]) => {
          const on = store.filter.has(key);
          return (
            <Tag
              key={key}
              name={`${name} · ${n}`}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              hue={hue}
              onClick={() => store.toggleFilter(key)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  store.toggleFilter(key);
                }
              }}
              className={cn('cursor-pointer', !on && store.filter.size > 0 && 'opacity-45', on && 'ring-2 ring-primary/60')}
            />
          );
        })}
      </div>
    </div>
  );
}

/* ================= sürüm geçmişi ================= */
type Version = { id: number; rev: number; card_count: number; note: string; created_at: string; username: string | null };
export function HistoryPanel({ store, open, onOpenChange }: PanelProps) {
  const { canDelete } = useApp();
  const [list, setList] = useState<Version[] | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    setErr('');
    try {
      if (store.unsaved) await store.save();
      setList((await api<{ versions: Version[] }>('versions', { query: { board: store.boardId } })).versions);
    } catch (e) {
      setErr(errText(e));
      setList([]);
    }
  }, [store]);
  useEffect(() => {
    if (open) {
      setList(null);
      load();
    }
  }, [open, load]);
  const restore = async (v: Version) => {
    if (confirm !== v.id) {
      setConfirm(v.id);
      setTimeout(() => setConfirm(c => (c === v.id ? null : c)), 4000);
      return;
    }
    try {
      const r = await api<{ rev: number; data: unknown }>('version_restore', { json: { board: store.boardId, id: v.id } });
      store.rev = r.rev;
      store.data = valid(r.data) ? clean(r.data) : { cards: [], links: [] };
      store.sel.clear();
      store.inspect = null;
      store.emit();
      toast.success(`Pano ${fmtTime.format(sqlDate(v.created_at))} haline döndü. Önceki hali de geçmişe kaydedildi.`);
      setConfirm(null);
      load();
    } catch (e) {
      setErr(errText(e));
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Sürüm geçmişi"
        description={`“${store.boardName}” panosu. En fazla 10 dakikada bir kendiliğinden kaydedilir, son 60 sürüm saklanır.`}
      >
        <div className="grid gap-4">
          <Button
            variant="secondary"
            className="justify-self-start"
            onClick={async () => {
              try {
                await api('version_save', { json: { board: store.boardId, note: 'Elle kaydedildi' } });
                toast.success('Bu hali geçmişe kaydedildi.');
                load();
              } catch (e) {
                setErr(errText(e));
              }
            }}
          >
            Şimdiki hali kaydet
          </Button>
          {err && (
            <p className="text-[13px] text-destructive" role="alert">
              {err}
            </p>
          )}
          {!list ? (
            <>
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </>
          ) : !list.length ? (
            <p className="text-[13px] text-muted-foreground">Henüz kayıtlı sürüm yok. Panoda bir değişiklik yapınca ilk sürüm oluşur.</p>
          ) : (
            <ul className="grid gap-1.5">
              {list.map(v => (
                <li key={v.id} className="flex items-center gap-3 rounded-[16px] bg-foreground/[.04] px-3.5 py-2.5 dark:bg-white/[.05]">
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <b className="text-[13.5px] font-semibold">{fmtTime.format(sqlDate(v.created_at))}</b>
                    <span className="truncate text-xs text-muted-foreground">
                      {v.card_count} kart · {v.note || 'Otomatik'}
                      {v.username ? ` · ${v.username}` : ''}
                    </span>
                  </div>
                  {canDelete && (
                    <Button size="sm" variant={confirm === v.id ? 'destructive' : 'secondary'} onClick={() => restore(v)}>
                      {confirm === v.id ? 'Emin misin? Dön' : 'Bu hale dön'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ================= paylaşım ================= */
type ShareLink = { id: number; token: string; created_at: string; expires_at: string | null; views: number; last_view_at: string | null };
export function SharePanel({ store, open, onOpenChange }: PanelProps) {
  const { me } = useApp();
  const mayRevoke = can(me, 'shares', 'delete');
  const [list, setList] = useState<ShareLink[] | null>(null);
  const [days, setDays] = useState(7);
  const [err, setErr] = useState('');
  const load = useCallback(
    () =>
      api<{ shares: ShareLink[] }>('shares', { query: { board: store.boardId } })
        .then(r => setList(r.shares))
        .catch(e => {
          setErr(errText(e));
          setList([]);
        }),
    [store],
  );
  useEffect(() => {
    if (open) {
      setList(null);
      setErr('');
      load();
    }
  }, [open, load]);
  const url = (t: string) => `${location.origin}${location.pathname}?s=${t}`;
  const copy = async (t: string) => {
    try {
      await navigator.clipboard.writeText(url(t));
      toast.success('Bağlantı kopyalandı.');
    } catch {
      toast.error('Kopyalanamadı.');
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Paylaş"
        description={`“${store.boardName}” panosunu ve içindeki panoları salt okunur paylaşır. Bağlantıyı alan giriş yapmadan görür, değiştiremez.`}
      >
        <div className="grid gap-5">
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Geçerlilik" className="min-w-[140px] flex-1">
              <NativeSelect value={days} onChange={e => setDays(+e.target.value)}>
                <option value={1}>1 gün</option>
                <option value={7}>7 gün</option>
                <option value={30}>30 gün</option>
                <option value={0}>Süresiz</option>
              </NativeSelect>
            </Field>
            <Button
              onClick={async () => {
                try {
                  const r = await api<{ token: string }>('share_create', { json: { board: store.boardId, days } });
                  await copy(r.token);
                  load();
                } catch (e) {
                  setErr(errText(e));
                }
              }}
            >
              <LinkSimple />
              Bağlantı oluştur
            </Button>
          </div>
          {err && (
            <p className="text-[13px] text-destructive" role="alert">
              {err}
            </p>
          )}
          {!list ? (
            <Skeleton className="h-14" />
          ) : !list.length ? (
            <p className="text-[13px] text-muted-foreground">Bu pano için etkin bir bağlantı yok.</p>
          ) : (
            <ul className="grid gap-1.5">
              {list.map(s => (
                <li key={s.id} className="flex items-center gap-2 rounded-[16px] bg-foreground/[.04] px-3.5 py-2.5 dark:bg-white/[.05]">
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <code className="truncate text-xs">…?s={s.token.slice(0, 10)}…</code>
                    <span className="text-xs text-muted-foreground">
                      {s.expires_at ? `${fmtTime.format(sqlDate(s.expires_at))} tarihine kadar` : 'Süresiz'} · {s.views} kez açıldı
                    </span>
                  </div>
                  <Button variant="ghost" size="icon-sm" aria-label="Kopyala" onClick={() => copy(s.token)}>
                    <Copy />
                  </Button>
                  {mayRevoke && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Kaldır"
                      className="hover:text-destructive"
                      onClick={async () => {
                        try {
                          await api('share_revoke', { json: { id: s.id } });
                          toast.success('Bağlantı kaldırıldı; artık açılmıyor.');
                          load();
                        } catch (e) {
                          setErr(errText(e));
                        }
                      }}
                    >
                      <Trash />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ================= Unity'ye aktarma ================= */
export function ExportPanel({ store, open, onOpenChange }: PanelProps) {
  const branchRoot = store.sel.size === 1 ? [...store.sel][0] : undefined;
  const [scope, setScope] = useState<'all' | 'branch'>('all');
  const [name, setName] = useState('Oyun Paleti');
  const list = colorsFor(store.cards, store.data.links, scope === 'branch' ? branchRoot : undefined);
  const cls = ident(name, 'MoganPaleti');
  const first = uniqueNames(list)[0];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent side="center" title="Paleti Unity'ye aktar" description="Renk kartları ve yaratık renkleri, panodaki sırasıyla.">
        <div className="grid gap-5">
          <Segmented
            value={scope}
            onChange={setScope}
            options={[
              ['all', 'Bütün pano'],
              ['branch', 'Seçili dal'],
            ]}
            disabled={!branchRoot}
          />
          <div className="flex h-10 overflow-hidden rounded-[14px]">
            {list.map(c => (
              <i key={c.hex} className="flex-1" style={{ background: c.hex }} title={`${c.name} ${c.hex}`} />
            ))}
          </div>
          <ul className="grid max-h-[180px] gap-1 overflow-y-auto text-[13px] scrollbar-thin">
            {list.length ? (
              list.map(c => (
                <li key={c.hex} className="flex items-center gap-2.5">
                  <i className="size-4 rounded-full" style={{ background: c.hex }} />
                  <span className="flex-1 truncate">{c.name}</span>
                  <code className="text-xs text-muted-foreground">{c.hex}</code>
                </li>
              ))
            ) : (
              <li className="text-muted-foreground">Bu kapsamda renk yok. Renk kartı ekle ya da bir görselden palet çıkar.</li>
            )}
          </ul>
          <Field label="Palet adı">
            <Input value={name} onChange={e => setName(e.target.value)} />
          </Field>
          <p className="text-xs text-muted-foreground">
            C# kullanımı:{' '}
            <code>
              {cls}.{first ? first.id : 'GolMavisi'}
            </code>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!list.length}
              onClick={() => {
                download(`${name.trim() || 'Oyun Paleti'}.colors`, unityColors(list), 'application/x-yaml');
                toast.success('.colors dosyası indirildi.');
              }}
            >
              <DownloadSimple />
              .colors (renk seçici)
            </Button>
            <Button
              variant="secondary"
              disabled={!list.length}
              onClick={() => {
                download(`${cls}.cs`, csharp(list, cls, SERVER_VERSION), 'text/x-csharp');
                toast.success(`${cls}.cs indirildi.`);
              }}
            >
              C# sınıfı
            </Button>
            <Button
              variant="secondary"
              disabled={!list.length}
              onClick={() =>
                download(
                  `${cls}.json`,
                  JSON.stringify({ name, colors: list.map(c => ({ name: c.name, hex: c.hex, rgb: hexRgb(c.hex) })) }, null, 2),
                  'application/json',
                )
              }
            >
              JSON
            </Button>
            <Button
              variant="ghost"
              disabled={!list.length}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(list.map(c => `${c.hex}  ${c.name}`).join('\n'));
                  toast.success('HEX listesi kopyalandı.');
                } catch {
                  toast.error('Kopyalanamadı.');
                }
              }}
            >
              <Copy />
              HEX listesini kopyala
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">.colors dosyasını Unity'de Assets/Editor klasörüne koy; renk seçicideki "Presets" bölümünde görünür.</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ================= yapay zekâ ================= */
export function AiPanel({ store, open, onOpenChange }: PanelProps) {
  useBoard(store);
  const [base, setBase] = useState(aiConfig.base);
  const [models, setModels] = useState<string[]>([]);
  const [state, setState] = useState<'idle' | 'ok' | 'err' | 'busy'>('idle');
  const [err, setErr] = useState('');
  const [count, setCount] = useState(5);
  const [hint, setHint] = useState('');
  const [free, setFree] = useState('');
  const connect = useCallback(async () => {
    setState('busy');
    setErr('');
    try {
      setModels(await aiModels());
      setState('ok');
    } catch (e) {
      setState('err');
      setErr(errText(e));
    }
  }, []);
  useEffect(() => {
    if (open && state === 'idle') connect();
  }, [open]); // eslint-disable-line
  const one = store.sel.size === 1 ? store.card([...store.sel][0]) : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Yapay zekâ" description="LM Studio ile kendi bilgisayarında çalışır; pano verisi sunucuya gitmez.">
        <div className="grid gap-6">
          <section className="grid gap-3">
            <div className="flex items-center gap-2 text-[13px]">
              <span className={cn('size-2 rounded-full', state === 'ok' ? 'bg-success' : state === 'err' ? 'bg-destructive' : 'animate-pulse bg-warning')} />
              {state === 'ok' ? `Bağlı · ${aiConfig.model}` : state === 'err' ? 'Bağlı değil' : 'Bağlanıyor…'}
            </div>
            <div className="flex gap-2">
              <Input value={base} spellCheck={false} aria-label="LM Studio adresi" onChange={e => setBase(e.target.value)} />
              <Button
                variant="secondary"
                busy={state === 'busy'}
                onClick={() => {
                  aiConfig.base = base.trim().replace(/\/+$/, '') || 'http://localhost:1234';
                  saveAiConfig();
                  connect();
                }}
              >
                Bağlan
              </Button>
            </div>
            {models.length > 0 && (
              <NativeSelect
                aria-label="Model"
                value={aiConfig.model}
                onChange={e => {
                  aiConfig.model = e.target.value;
                  saveAiConfig();
                  setModels([...models]);
                }}
              >
                {models.map(m => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </NativeSelect>
            )}
            {err && (
              <p className="text-[13px] text-destructive" role="alert">
                {err}
              </p>
            )}
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer font-medium text-foreground">Nasıl bağlanırım?</summary>
              <ol className="mt-2 grid list-decimal gap-1 pl-4">
                <li>LM Studio'da Developer bölümüne gir ve sunucuyu başlat.</li>
                <li>Aynı yerde Settings içinde “Enable CORS” seçeneğini aç.</li>
                <li>Bir model yükle. Görsel etiketleme için göz simgeli (Vision) bir model gerekir.</li>
                <li>Paneli LM Studio'nun çalıştığı bilgisayardan aç; adres http://localhost:1234 kalır.</li>
              </ol>
            </details>
          </section>
          {store.aiTask ? (
            <Note tone="info" title={`${store.aiTask}…`}>
              <Button size="sm" variant="secondary" className="mt-2" onClick={() => store.cancelAi()}>
                İptal
              </Button>
            </Note>
          ) : (
            <>
              <section className="grid gap-2">
                <h3 className="text-[15px] font-semibold">Fikir üret</h3>
                <p className="text-xs text-muted-foreground">
                  {one
                    ? `Seçili kart: ${cardText(one).slice(0, 60) || TYPE_LABEL[one.type][0]}`
                    : 'Önce panoda bir kart seç (örneğin bir dal). Fikirler ona bağlı notlar olarak eklenir.'}
                </p>
                <div className="flex gap-2">
                  <NativeSelect className="w-auto" value={count} onChange={e => setCount(+e.target.value)}>
                    {[3, 5, 8].map(n => (
                      <option key={n} value={n}>
                        {n} fikir
                      </option>
                    ))}
                  </NativeSelect>
                  <Button disabled={!one} onClick={() => one && store.aiIdeas(one.id, count)}>
                    <Sparkle />
                    Fikir üret
                  </Button>
                </div>
              </section>
              <section className="grid gap-2">
                <h3 className="text-[15px] font-semibold">Yaratık fikri</h3>
                <p className="text-xs text-muted-foreground">Ad, yaşam alanı, huy, günlük rutin ve renkleriyle hazır bir yaratık kartı.</p>
                <Input value={hint} placeholder="İsteğe bağlı: “gece çıkan”, “su altında yaşayan”…" onChange={e => setHint(e.target.value)} />
                <Button className="justify-self-start" onClick={() => store.aiCreature(hint.trim())}>
                  Yaratık tasarla
                </Button>
              </section>
              <section className="grid gap-2">
                <h3 className="text-[15px] font-semibold">Görseli etiketle</h3>
                <p className="text-xs text-muted-foreground">
                  {one?.type === 'image'
                    ? 'Seçili görsele etiketler ekler ve ne ilham verdiğini bir nota yazar.'
                    : 'Önce panoda bir görsel seç. Görsel destekli bir model gerekir.'}
                </p>
                <Button variant="secondary" className="justify-self-start" disabled={one?.type !== 'image'} onClick={() => one && store.aiTagImage(one.id)}>
                  Etiketle ve anlat
                </Button>
              </section>
              <section className="grid gap-2">
                <h3 className="text-[15px] font-semibold">Serbest istek</h3>
                <Textarea rows={3} value={free} placeholder="Örneğin: Bu bölge için sakin aktiviteler öner" onChange={e => setFree(e.target.value)} />
                <p className="text-xs text-muted-foreground">
                  {one ? 'Cevap seçili karta bağlı notlar olarak eklenir.' : 'Bir kart seçersen cevap ona bağlanır; seçmezsen panonun ortasına eklenir.'}
                </p>
                <Button className="justify-self-start" disabled={!free.trim()} onClick={() => store.aiFree(free.trim())}>
                  Gönder
                </Button>
              </section>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
