import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowSquareOut, Flask, ImageSquare, X } from '@phosphor-icons/react';
import { cn, safeHref } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, NativeSelect } from '@/components/ui/input';
import { imageSrc } from './images';
import { CATEGORIES, categoryOf, chainOf, listDecisions, PRIORITIES, RESULTS, STATUSES, statusOf, type Card, type DecisionQuery } from './model';
import { useBoard, type BoardStore } from './store';

const fmtDay = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });

/** Panodaki tüm kararlar: ara, duruma/kategoriye/önceliğe göre süz, karta git. */
export function DecisionsPanel({ store, open, onOpenChange }: { store: BoardStore; open: boolean; onOpenChange: (v: boolean) => void }) {
  useBoard(store);
  const [f, setF] = useState<DecisionQuery>({});
  const list = useMemo(() => (open ? listDecisions(store.data, f) : []), [open, store.data, f]);
  const total = useMemo(() => store.data.cards.filter(c => c.type === 'decision').length, [store.data]);
  const set = (p: Partial<DecisionQuery>) => setF(o => ({ ...o, ...p }));
  const go = (id: string) => {
    onOpenChange(false);
    setTimeout(() => store.focusCard(id), 120);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Kararlar" description={total ? `Bu panoda ${total} karar var. Karta gitmek için satıra bas.` : undefined}>
        <div className="grid min-h-0 gap-3">
          <Input type="search" value={f.q || ''} placeholder="Kararlarda ara…" aria-label="Kararlarda ara" onChange={e => set({ q: e.target.value })} />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 [&_select]:text-[13px]">
            <NativeSelect aria-label="Durum" value={f.status || ''} onChange={e => set({ status: e.target.value as DecisionQuery['status'] })}>
              <option value="">Durum</option>
              {STATUSES.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect aria-label="Kategori" value={f.cat || ''} onChange={e => set({ cat: e.target.value as DecisionQuery['cat'] })}>
              <option value="">Kategori</option>
              {CATEGORIES.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect aria-label="Öncelik" value={f.priority || ''} onChange={e => set({ priority: e.target.value as DecisionQuery['priority'] })}>
              <option value="">Öncelik</option>
              {PRIORITIES.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </NativeSelect>
          </div>
          {!total ? (
            <p className="py-6 text-center text-[13px] text-muted-foreground">
              Henüz karar yok. Bir görsele sağ tıklayıp “Bu referanstan karar oluştur” de ya da “Daha fazla” menüsünden Karar ekle.
            </p>
          ) : !list.length ? (
            <p className="py-6 text-center text-[13px] text-muted-foreground">Bu süzgece uyan karar yok.</p>
          ) : (
            <ul className="-mx-1 grid gap-1.5 overflow-y-auto px-1 pb-1 scrollbar-thin" data-testid="decision-list">
              {list.map(c => (
                <Row key={c.id} c={c} store={store} onGo={go} />
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Row({ c, store, onGo }: { c: Card; store: BoardStore; onGo: (id: string) => void }) {
  const st = statusOf(c.status),
    cat = categoryOf(c.cat);
  const ch = chainOf(store.data, c.id);
  const last = ch.tests.sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0))[0];
  const r = last && RESULTS.find(x => x[0] === (last.result || 'pending'));
  const when = c.updated || c.created;
  return (
    <li>
      <button
        type="button"
        onClick={() => onGo(c.id)}
        className="grid w-full gap-1 rounded-[16px] bg-foreground/[.04] px-3.5 py-2.5 text-left transition-colors hover:bg-foreground/[.08] dark:bg-white/[.05] dark:hover:bg-white/[.09]"
      >
        <span className="flex min-w-0 items-center gap-2">
          {st && <i className="size-2 shrink-0 rounded-full" style={{ background: `hsl(${st[2]} ${st[3]}% 50%)` }} title={st[1]} aria-label={st[1]} />}
          <b className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{c.text || 'Adsız karar'}</b>
          {c.priority === 'high' && <span className="shrink-0 rounded-full bg-destructive/12 px-2 py-px text-[11px] font-medium text-destructive">Yüksek</span>}
        </span>
        {c.desc && <span className="line-clamp-2 text-[12.5px] text-secondary-foreground">{c.desc}</span>}
        <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-muted-foreground">
          {st && <span>{st[1]}</span>}
          {cat && (
            <span style={{ color: `hsl(${cat[2]} 55% 42%)` }} className="dark:brightness-150">
              {cat[1]}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <ImageSquare size={12} />
            {ch.refs.length} referans
          </span>
          <span className="inline-flex items-center gap-1">
            <Flask size={12} />
            {ch.tests.length} test
            {r && (
              <b className="font-medium" style={{ color: `hsl(${r[2]} 60% 42%)` }}>
                · {r[1]}
              </b>
            )}
          </span>
          {when && <span className="ml-auto">{fmtDay.format(when)}</span>}
        </span>
      </button>
    </li>
  );
}

/** 2–4 görseli tam ekranda yan yana gösterir (ör. farklı kamera yükseklikleri). */
export function CompareView({ store, ids, onClose }: { store: BoardStore; ids: string[]; onClose: () => void }) {
  const cards = ids.map(id => store.card(id)).filter((c): c is Card => !!c?.src);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  if (cards.length < 2) return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal
      aria-label="Yan yana karşılaştırma"
      className="fixed inset-0 z-[100] grid grid-rows-[auto_minmax(0,1fr)] bg-black/95 backdrop-blur-md p-3 text-white animate-fade-in sm:p-5"
    >
      <header className="flex items-center justify-between gap-3 pb-3">
        <b className="text-[15px] font-semibold">Yan yana karşılaştırma · {cards.length} görsel</b>
        <Button variant="ghost" size="icon" aria-label="Kapat" autoFocus className="text-white hover:bg-white/10" onClick={onClose}>
          <X />
        </Button>
      </header>
      <div
        className={cn(
          'grid min-h-0 gap-3',
          cards.length === 2 ? 'grid-cols-1 md:grid-cols-2' : cards.length === 3 ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-2',
        )}
      >
        {cards.map(c => {
          const r = c.type === 'test' ? RESULTS.find(x => x[0] === (c.result || 'pending')) : undefined;
          return (
            <figure key={c.id} className="m-0 grid min-h-0 grid-rows-[minmax(0,1fr)_auto] overflow-hidden rounded-[18px] bg-white/[.06]">
              <div className="grid min-h-0 place-items-center bg-black/30 p-2">
                <img src={imageSrc(c.src!, store.share)} alt={c.title || c.text || ''} className="max-h-full max-w-full rounded-[10px] object-contain" />
              </div>
              <figcaption className="grid gap-0.5 px-4 py-3">
                <span className="flex items-center gap-2">
                  <b className="min-w-0 flex-1 truncate text-[14px] font-semibold">{c.title || c.text || 'Görsel'}</b>
                  {r && (
                    <span className="shrink-0 rounded-full px-2 py-px text-[11px] font-medium" style={{ background: `hsl(${r[2]} 60% 50% / .25)` }}>
                      {r[1]}
                    </span>
                  )}
                  {safeHref(c.url) && (
                    <a
                      href={safeHref(c.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Kaynağı aç"
                      className="shrink-0 opacity-70 hover:opacity-100"
                    >
                      <ArrowSquareOut size={16} />
                    </a>
                  )}
                </span>
                {(c.kind || c.device) && <span className="text-[12px] text-white/60">{c.kind || c.device}</span>}
                {c.desc && <span className="line-clamp-3 text-[12.5px] text-white/80">{c.desc}</span>}
              </figcaption>
            </figure>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}
