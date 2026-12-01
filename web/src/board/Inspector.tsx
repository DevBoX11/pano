import { useRef, useState } from 'react';
import { m } from 'motion/react';
import { toast } from 'sonner';
import { ArrowSquareOut, Eyedropper, Flask, LinkSimple as LinkIcon, Image as ImageIcon, MagnifyingGlassPlus, Plus, Trash, X } from '@phosphor-icons/react';
import { cn, safeHref } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Tag } from './cards';
import {
  chainOf,
  RESULTS,
  CATEGORIES,
  CHART_KINDS,
  COLOR_USES,
  colorName,
  normHex,
  paletteHeight,
  REF_KINDS,
  rgbText,
  PRIORITIES,
  STATUSES,
  extractPalette,
  FRAME_HUES,
  HABITATS,
  NOTE_COLORS,
  normUrl,
  PEN_COLORS,
  PALETTE,
  ROUTINE,
  ROUTINE_HINT,
  todoHeight,
  TYPE_LABEL,
  uid,
  type Card,
} from './model';
import { useBoard, type BoardStore } from './store';

/** Seçili kartın özellikleri. Değişiklikler yazarken kaydedilir; panel açık kaldıkça hepsi tek bir geri alma adımıdır. */
export function Inspector({ store, onLightbox }: { store: BoardStore; onLightbox: (src: string) => void }) {
  useBoard(store);
  const c = store.card(store.inspect);
  if (!c) return null;
  const set = (patch: Partial<Card> | ((k: Card) => Partial<Card>)) => store.edit(c.id, patch);

  return (
    <m.aside
      data-ui
      key={c.id}
      aria-label={`${TYPE_LABEL[c.type][0]} özellikleri`}
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.25, ease: [0.2, 0.9, 0.3, 1] }}
      className="lg lg-thick absolute inset-x-2 bottom-[88px] z-20 grid max-h-[62vh] grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-[28px] !bg-[hsl(var(--popover)/.97)] sm:inset-x-auto sm:bottom-3 sm:right-3 sm:top-[128px] sm:max-h-none sm:w-[340px] lg:bottom-3 lg:right-3 lg:top-[60px] lg:w-[320px] lg:rounded-[12px]"
    >
      <header className="flex items-center justify-between gap-2 px-5 pb-2 pt-4">
        <h2 className="text-[17px] font-semibold">{TYPE_LABEL[c.type][0]}</h2>
        <Button variant="ghost" size="icon-sm" aria-label="Kapat" onClick={() => store.closeInspector()}>
          <X />
        </Button>
      </header>
      <div className="grid content-start gap-5 overflow-y-auto px-5 pb-5 scrollbar-thin">
        {c.type === 'board' && (
          <>
            <Field label="Pano adı">
              <Input
                value={c.text || ''}
                onChange={e => {
                  const v = e.target.value;
                  set({ text: v });
                  if (c.boardId !== undefined) store.renameBoard(c.boardId, v);
                }}
              />
            </Field>
            <Button onClick={() => store.openBoard(c.boardId, c.text)}>Panoyu aç</Button>
            <p className="text-xs text-muted-foreground">Bu kartı silmek içindeki panoyu silmez; panoya yine aramayla ulaşabilirsin.</p>
          </>
        )}
        {c.type === 'frame' && (
          <>
            <Field label="Başlık">
              <Input value={c.text || ''} onChange={e => set({ text: e.target.value })} />
            </Field>
            <Field label="Renk">
              <div className="flex flex-wrap gap-2">
                {FRAME_HUES.map(hue => (
                  <button
                    key={hue}
                    type="button"
                    aria-label={`Ton ${hue}`}
                    onClick={() => set({ hue })}
                    className={cn(
                      'size-8 rounded-[10px] transition-transform active:scale-95',
                      (c.hue ?? 160) === hue && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
                    )}
                    style={{ background: `hsl(${hue} 45% 60%)` }}
                  />
                ))}
              </div>
            </Field>
            <Button variant="secondary" onClick={() => store.selectFrameContents(c.id)}>
              İçindekileri seç
            </Button>
          </>
        )}
        {(c.type === 'category' || c.type === 'sub') && (
          <>
            <Field label="Başlık">
              <Input autoFocus value={c.text || ''} onChange={e => set({ text: e.target.value })} />
            </Field>
            <Field label="Kısa açıklama">
              <Textarea rows={3} value={c.desc || ''} placeholder="Bu başlık neyi kapsıyor?" onChange={e => set({ desc: e.target.value || undefined })} />
            </Field>
            {store.childCount(c.id) > 0 && (
              <Button variant="secondary" onClick={() => store.toggleCollapse(c.id)}>
                {c.collapsed ? `Dalı aç (${store.childCount(c.id)} kart)` : `Dalı katla (${store.childCount(c.id)} kart)`}
              </Button>
            )}
          </>
        )}
        {c.type === 'title' && (
          <Field label="Başlık">
            <Input autoFocus value={c.text || ''} onChange={e => set({ text: e.target.value })} />
          </Field>
        )}
        {c.type === 'note' && (
          <>
            <Field label="Not">
              <Textarea autoFocus rows={7} value={c.text || ''} onChange={e => set({ text: e.target.value })} />
            </Field>
            <Field label="Renk">
              <div className="flex flex-wrap gap-2">
                {NOTE_COLORS.map(([key, name, hue, sat]) => (
                  <button
                    key={key}
                    type="button"
                    aria-label={name}
                    title={name}
                    onClick={() => set({ fill: key })}
                    className={cn(
                      'size-8 rounded-full shadow-[inset_0_0_0_1px_hsl(0_0%_0%/.08)] transition-transform active:scale-95',
                      (c.fill || 'yellow') === key && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
                    )}
                    style={{ background: `hsl(${hue} ${sat}% 80%)` }}
                  />
                ))}
              </div>
            </Field>
          </>
        )}
        {c.type === 'draw' && (
          <Field label="Renk">
            <div className="flex flex-wrap gap-2">
              {PEN_COLORS.map(col => (
                <button
                  key={col}
                  type="button"
                  aria-label={col}
                  onClick={() => set(k => ({ strokes: (k.strokes || []).map(s => ({ ...s, color: col })) }))}
                  className={cn(
                    'size-8 rounded-full transition-transform active:scale-95',
                    c.strokes?.[0]?.color === col && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
                  )}
                  style={{ background: col }}
                />
              ))}
            </div>
          </Field>
        )}
        {c.type === 'chart' && <ChartFields c={c} set={set} />}
        {c.type === 'color' && <ColorFields c={c} set={set} />}
        {c.type === 'image' && <ImageFields c={c} set={set} store={store} onLightbox={onLightbox} />}
        {c.type === 'palette' && <PaletteFields c={c} set={set} />}
        {c.type === 'creature' && <CreatureFields c={c} set={set} store={store} />}
        {c.type === 'todo' && <TodoFields c={c} set={set} />}
        {c.type === 'link' && <LinkFields c={c} set={set} store={store} />}
        {c.type === 'decision' && <DecisionCardFields c={c} set={set} store={store} />}
        {c.type === 'test' && <TestFields c={c} set={set} store={store} onLightbox={onLightbox} />}
        {c.type !== 'draw' && <DecisionFields c={c} set={set} />}
        <TagsField c={c} store={store} set={set} />
        <div className="flex justify-end border-t border-foreground/[.07] pt-4">
          <Button
            variant="destructive-soft"
            onClick={() => {
              store.select([c.id]);
              store.removeSelected();
            }}
          >
            <Trash />
            Kartı sil
          </Button>
        </div>
      </div>
    </m.aside>
  );
}

type Set = (patch: Partial<Card> | ((k: Card) => Partial<Card>)) => void;

const fmtStamp = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Tasarım kararı alanları: her kart türünde durum, öncelik ve kategori. Aynı seçeneğe tekrar basmak kaldırır. */
function DecisionFields({ c, set }: { c: Card; set: Set }) {
  return (
    <div className="grid gap-4 border-t border-foreground/[.07] pt-4">
      <Field label="Durum">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Durum">
          {STATUSES.map(([id, name, hue, sat]) => {
            const on = c.status === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set({ status: on ? undefined : id })}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-colors',
                  on
                    ? 'text-foreground shadow-[0_0_0_1.5px_hsl(var(--sh)_var(--ss)_50%)]'
                    : 'bg-foreground/[.05] text-secondary-foreground hover:bg-foreground/[.09] dark:bg-white/[.07]',
                )}
                style={{ '--sh': hue, '--ss': `${sat}%`, ...(on ? { background: `hsl(${hue} ${sat}% 50% / .14)` } : {}) } as React.CSSProperties}
              >
                <i className="size-2 rounded-full" style={{ background: `hsl(${hue} ${sat}% 50%)` }} aria-hidden />
                {name}
              </button>
            );
          })}
        </div>
      </Field>
      <div className="grid gap-4">
        <Field label="Öncelik">
          <div className="inline-flex rounded-full bg-foreground/[.06] p-[3px] dark:bg-white/[.08]" role="radiogroup" aria-label="Öncelik">
            {PRIORITIES.map(([id, name]) => {
              const on = c.priority === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => set({ priority: on ? undefined : id })}
                  className={cn(
                    'h-7 rounded-full px-3 text-[12.5px] font-medium transition-colors',
                    on ? (id === 'high' ? 'bg-destructive text-white' : 'bg-card text-foreground shadow-sm') : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {name}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Kategori">
          <NativeSelect value={c.cat || ''} onChange={e => set({ cat: (e.target.value || undefined) as Card['cat'] })}>
            <option value="">Kategori yok</option>
            {CATEGORIES.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      {(c.created || c.updated) && (
        <p className="text-[11.5px] leading-relaxed text-muted-foreground">
          {c.created && <>Oluşturuldu: {fmtStamp.format(c.created)}</>}
          {c.created && c.updated && <br />}
          {c.updated && <>Son güncelleme: {fmtStamp.format(c.updated)}</>}
        </p>
      )}
    </div>
  );
}

function ColorFields({ c, set }: { c: Card; set: Set }) {
  const [hex, setHex] = useState(c.color || '');
  const apply = (v: string) => {
    set({ color: v });
    setHex(v);
  };
  return (
    <>
      <Field label="Ad">
        <Input value={c.name || ''} placeholder={colorName(c.color || '')} onChange={e => set({ name: e.target.value.trim() ? e.target.value : undefined })} />
      </Field>
      <Field label="Renk">
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label="Renk seç"
            value={(c.color || '#000000').toLowerCase()}
            onChange={e => apply(e.target.value.toUpperCase())}
            className="h-10 w-14 shrink-0 cursor-pointer rounded-[12px] border-0 bg-transparent p-0"
          />
          <Input
            className="font-mono"
            maxLength={7}
            value={hex}
            onChange={e => setHex(e.target.value)}
            onBlur={() => {
              const m = hex
                .trim()
                .replace('#', '')
                .match(/^[0-9a-f]{6}$/i);
              if (m) apply('#' + m[0].toUpperCase());
              else {
                setHex(c.color || '');
                toast.error('HEX kodu 6 haneli olmalı, örneğin #8FD0E0.');
              }
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }}
          />
        </div>
      </Field>
      <p className="-mt-3 text-xs text-muted-foreground">Ad boş kalırsa renge otomatik bir ad verilir.</p>
      <Field label="Kullanım">
        <Input list="bd-uses" value={c.usage || ''} placeholder="Gökyüzü, çatı, arayüz…" onChange={e => set({ usage: e.target.value || undefined })} />
      </Field>
      <CopyRow hex={c.color || '#000000'} />
      <UsesList />
    </>
  );
}

const copyText = (v: string) =>
  navigator.clipboard?.writeText(v).then(
    () => toast.success(`${v} kopyalandı`),
    () => toast.error('Kopyalanamadı'),
  );
function UsesList() {
  return (
    <datalist id="bd-uses">
      {COLOR_USES.map(u => (
        <option key={u} value={u} />
      ))}
    </datalist>
  );
}
/** HEX ve RGB değerleri, kopyalama düğmeleriyle. */
function CopyRow({ hex }: { hex: string }) {
  const rgb = rgbText(hex);
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        onClick={() => copyText(hex)}
        className="grid gap-0.5 rounded-[14px] bg-foreground/[.05] px-3 py-2 text-left transition-colors hover:bg-foreground/[.09] dark:bg-white/[.07]"
      >
        <span className="text-[11px] text-muted-foreground">HEX · kopyala</span>
        <code className="text-[13px] font-semibold">{hex}</code>
      </button>
      <button
        type="button"
        onClick={() => copyText(`rgb(${rgb})`)}
        className="grid gap-0.5 rounded-[14px] bg-foreground/[.05] px-3 py-2 text-left transition-colors hover:bg-foreground/[.09] dark:bg-white/[.07]"
      >
        <span className="text-[11px] text-muted-foreground">RGB · kopyala</span>
        <code className="text-[13px] font-semibold">{rgb}</code>
      </button>
    </div>
  );
}

/** Palet: başlık ve renk listesi. Satırlar düzenlenir, silinir, yenisi eklenir; kart yüksekliği renk sayısına uyar. */
function PaletteFields({ c, set }: { c: Card; set: Set }) {
  const list = c.swatches || [];
  const put = (next: NonNullable<Card['swatches']>) => set({ swatches: next, h: paletteHeight(next.length) });
  const patch = (id: string, p: Partial<NonNullable<Card['swatches']>[number]>) => put(list.map(w => (w.id === id ? { ...w, ...p } : w)));
  return (
    <>
      <Field label="Palet adı">
        <Input value={c.title || ''} placeholder="Doğa ve çevre" onChange={e => set({ title: e.target.value })} />
      </Field>
      <Field label={`Renkler (${list.length})`}>
        <div className="grid gap-2">
          {list.map(w => (
            <SwatchRow key={w.id} w={w} onChange={p => patch(w.id, p)} onRemove={() => put(list.filter(x => x.id !== w.id))} />
          ))}
          <Button
            variant="secondary"
            disabled={list.length >= 24}
            onClick={() => put([...list, { id: uid(), name: '', hex: PALETTE[list.length % PALETTE.length] }])}
          >
            <Plus />
            Renk ekle
          </Button>
        </div>
      </Field>
      <UsesList />
      <p className="text-xs text-muted-foreground">Kartta bir renge basınca HEX kodu kopyalanır.</p>
    </>
  );
}

function SwatchRow({
  w,
  onChange,
  onRemove,
}: {
  w: NonNullable<Card['swatches']>[number];
  onChange: (p: Partial<NonNullable<Card['swatches']>[number]>) => void;
  onRemove: () => void;
}) {
  const [hex, setHex] = useState(w.hex);
  return (
    <div className="grid gap-1.5 rounded-[16px] bg-foreground/[.035] p-2.5 dark:bg-white/[.05]">
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label="Renk seç"
          value={w.hex.toLowerCase()}
          onChange={e => {
            const v = e.target.value.toUpperCase();
            setHex(v);
            onChange({ hex: v });
          }}
          className="h-9 w-11 shrink-0 cursor-pointer rounded-[10px] border-0 bg-transparent p-0"
        />
        <Input className="h-9" value={w.name} placeholder={colorName(w.hex)} aria-label="Renk adı" onChange={e => onChange({ name: e.target.value })} />
        <Button variant="ghost" size="icon-sm" aria-label="Rengi sil" onClick={onRemove}>
          <Trash />
        </Button>
      </div>
      <div className="flex items-center gap-2">
        <Input
          className="h-8 w-[92px] shrink-0 font-mono text-[12.5px]"
          maxLength={7}
          value={hex}
          aria-label="HEX kodu"
          onChange={e => setHex(e.target.value)}
          onBlur={() => {
            const v = normHex(hex);
            if (v) {
              setHex(v);
              onChange({ hex: v });
            } else {
              setHex(w.hex);
              toast.error('HEX kodu 6 haneli olmalı, örneğin #8FD0E0.');
            }
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
        <Input
          className="h-8 text-[12.5px]"
          list="bd-uses"
          value={w.usage || ''}
          placeholder="Kullanım"
          aria-label="Kullanım"
          onChange={e => onChange({ usage: e.target.value || undefined })}
        />
        <button
          type="button"
          className="shrink-0 rounded-md px-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
          title="RGB kopyala"
          onClick={() => copyText(`rgb(${rgbText(w.hex)})`)}
        >
          RGB
        </button>
      </div>
    </div>
  );
}

/** Karar kartı: başlık, karar metni, notlar ve bağlı zincir (referanslar → bu karar → testler). */
function DecisionCardFields({ c, set, store }: { c: Card; set: Set; store: BoardStore }) {
  const ch = chainOf(store.data, c.id);
  return (
    <>
      <Field label="Karar">
        <Input autoFocus value={c.text || ''} placeholder="Kamera yüksekliği 9 m" onChange={e => set({ text: e.target.value })} />
      </Field>
      <Field label="Gerekçe ve ayrıntı">
        <Textarea
          rows={4}
          value={c.desc || ''}
          placeholder="Neden böyle karar verdik? Hangi değer, hangi ölçü?"
          onChange={e => set({ desc: e.target.value || undefined })}
        />
      </Field>
      <Field label="Notlar (isteğe bağlı)">
        <Textarea
          rows={3}
          value={c.notes || ''}
          placeholder="Toplantı notu, açık sorular, bağlantılar…"
          onChange={e => set({ notes: e.target.value || undefined })}
        />
      </Field>
      <ChainList title="Dayandığı referanslar" list={ch.refs} store={store} empty="Bir görseli, paleti ya da notu bu karta bağla." />
      <ChainList title="Test kayıtları" list={ch.tests} store={store} empty="Henüz test yok." />
      <Button
        variant="secondary"
        onClick={() => {
          store.select([c.id]);
          store.addTest();
        }}
      >
        <Flask />
        Test kaydı ekle
      </Button>
    </>
  );
}

function ChainList({ title, list, store, empty }: { title: string; list: Card[]; store: BoardStore; empty: string }) {
  return (
    <Field label={`${title} (${list.length})`}>
      {list.length ? (
        <div className="grid gap-1">
          {list.map(k => {
            const r = k.type === 'test' ? RESULTS.find(x => x[0] === (k.result || 'pending')) : undefined;
            return (
              <button
                key={k.id}
                type="button"
                onClick={() => store.focusCard(k.id)}
                className="flex min-w-0 items-center gap-2 rounded-xl bg-foreground/[.04] px-3 py-2 text-left text-[13px] hover:bg-foreground/[.08] dark:bg-white/[.06]"
              >
                <LinkIcon size={14} className="shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{k.title || k.text || TYPE_LABEL[k.type][0]}</span>
                {r ? (
                  <span className="shrink-0 text-[11.5px] font-medium" style={{ color: `hsl(${r[2]} 60% 42%)` }}>
                    {r[1]}
                  </span>
                ) : (
                  <span className="shrink-0 text-[11.5px] text-muted-foreground">{TYPE_LABEL[k.type][0]}</span>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{empty}</p>
      )}
    </Field>
  );
}

/** Test sonucu: sonuç, cihaz, ekran görüntüsü ve gözlem notu. */
function TestFields({ c, set, store, onLightbox }: { c: Card; set: Set; store: BoardStore; onLightbox: (s: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const ch = chainOf(store.data, c.id);
  return (
    <>
      <Field label="Ne test edildi?">
        <Input autoFocus value={c.text || ''} placeholder="9 m kamera, iPhone 13" onChange={e => set({ text: e.target.value })} />
      </Field>
      <Field label="Sonuç">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Sonuç">
          {RESULTS.map(([id, name, hue]) => {
            const on = (c.result || 'pending') === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set({ result: id })}
                className={cn(
                  'h-8 rounded-full px-3 text-[12.5px] font-medium transition-colors',
                  on ? 'text-foreground' : 'bg-foreground/[.05] text-secondary-foreground hover:bg-foreground/[.09] dark:bg-white/[.07]',
                )}
                style={on ? { background: `hsl(${hue} 60% 50% / .16)`, boxShadow: `0 0 0 1.5px hsl(${hue} 60% 45%)` } : undefined}
              >
                {name}
              </button>
            );
          })}
        </div>
      </Field>
      <Field label="Gözlem">
        <Textarea rows={4} value={c.desc || ''} placeholder="Ne gördük? Ne değişmeli?" onChange={e => set({ desc: e.target.value || undefined })} />
      </Field>
      <Field label="Notlar (isteğe bağlı)">
        <Textarea rows={2} value={c.notes || ''} placeholder="Ölçüm değerleri, FPS, bellek…" onChange={e => set({ notes: e.target.value || undefined })} />
      </Field>
      <Field label="Cihaz / sürüm">
        <Input value={c.device || ''} placeholder="iPhone 13 · Unity 6 · build 0.4" onChange={e => set({ device: e.target.value || undefined })} />
      </Field>
      <Field label="Ekran görüntüsü">
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => file.current?.click()}>
            <ImageIcon />
            {c.src ? 'Değiştir' : 'Yükle'}
          </Button>
          {c.src && (
            <Button variant="secondary" onClick={() => onLightbox(c.src!)}>
              <MagnifyingGlassPlus />
              Büyüt
            </Button>
          )}
          {c.src && (
            <Button variant="ghost" size="icon" aria-label="Görüntüyü kaldır" onClick={() => set({ src: undefined })}>
              <Trash />
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Görseli karta sürükleyip bırakabilirsin.</p>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={e => {
            const f = e.target.files?.[0];
            if (f) store.setTestImage(c.id, f);
            e.target.value = '';
          }}
        />
      </Field>
      <ChainList title="Bağlı karar" list={ch.decisions} store={store} empty="Bu testi bir karar kartına bağla." />
    </>
  );
}

function ImageFields({ c, set, store, onLightbox }: { c: Card; set: Set; store: BoardStore; onLightbox: (s: string) => void }) {
  const [k, setK] = useState(5);
  const [src, setSrc] = useState(c.url || '');
  return (
    <>
      <Field label="Başlık">
        <Input value={c.title || ''} placeholder="Yumuşak sarı güneş ışığı" onChange={e => set({ title: e.target.value || undefined })} />
      </Field>
      <Field label="Açıklama">
        <Textarea rows={3} value={c.desc || ''} placeholder="Bu referanstan neyi alıyoruz?" onChange={e => set({ desc: e.target.value || undefined })} />
      </Field>
      <Field label="Referans türü">
        <Input
          list="bd-refkinds"
          value={c.kind || ''}
          placeholder="Ev mimarisi, gün batımı ışığı…"
          onChange={e => set({ kind: e.target.value || undefined })}
        />
        <datalist id="bd-refkinds">
          {REF_KINDS.map(r => (
            <option key={r} value={r} />
          ))}
        </datalist>
      </Field>
      <Field label="Kaynak bağlantısı">
        <div className="flex gap-2">
          <Input
            value={src}
            placeholder="https://…"
            inputMode="url"
            onChange={e => setSrc(e.target.value)}
            onBlur={() => {
              const u = src.trim() ? normUrl(src) : '';
              if (src.trim() && !u) {
                toast.error('Geçerli bir adres yaz (https://…).');
                setSrc(c.url || '');
                return;
              }
              setSrc(u || '');
              set({ url: u || undefined });
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }}
          />
          {c.url && (
            <Button variant="secondary" size="icon" aria-label="Kaynağı aç" onClick={() => window.open(c.url, '_blank', 'noopener')}>
              <ArrowSquareOut />
            </Button>
          )}
        </div>
      </Field>
      <Field label="Palet çıkar">
        <p className="text-xs text-muted-foreground">Görseldeki ana renkleri bulur ve görsele bağlı renk kartları olarak ekler.</p>
        <div className="flex gap-2">
          <NativeSelect className="w-auto" value={k} onChange={e => setK(+e.target.value)}>
            {[3, 4, 5, 6, 8].map(n => (
              <option key={n} value={n}>
                {n} renk
              </option>
            ))}
          </NativeSelect>
          <Button onClick={() => store.paletteFromImage(c.id, k)}>
            <Eyedropper />
            Paleti çıkar
          </Button>
        </div>
      </Field>
      <Button variant="secondary" onClick={() => c.src && onLightbox(c.src)}>
        <MagnifyingGlassPlus />
        Görseli büyüt
      </Button>
    </>
  );
}

function CreatureFields({ c, set, store }: { c: Card; set: Set; store: BoardStore }) {
  const file = useRef<HTMLInputElement>(null);
  const colors = c.colors || [];
  return (
    <>
      <Field label="Ad">
        <Input autoFocus value={c.name || ''} placeholder="Örneğin Sazcık" onChange={e => set({ name: e.target.value })} />
      </Field>
      <Field label="Görsel">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => file.current?.click()}>
            <ImageIcon />
            {c.src ? 'Görseli değiştir' : 'Görsel seç'}
          </Button>
          {c.src && (
            <Button variant="ghost" size="sm" onClick={() => set({ src: undefined })}>
              Kaldır
            </Button>
          )}
        </div>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={e => {
            const f = e.target.files?.[0];
            if (f) store.setCreatureImage(c.id, f);
            e.target.value = '';
          }}
        />
        <p className="text-xs text-muted-foreground">Görseli karta sürükleyip bırakabilirsin de.</p>
      </Field>
      <Field label="Renkler">
        <div className="flex flex-wrap items-center gap-2">
          {colors.map((hx, i) => (
            <span key={i} className="relative">
              <input
                type="color"
                value={hx.toLowerCase()}
                title={colorName(hx)}
                aria-label={colorName(hx)}
                className="size-9 cursor-pointer rounded-[10px] border-0 bg-transparent p-0"
                onChange={e => set(k => ({ colors: (k.colors || []).map((x, j) => (j === i ? e.target.value.toUpperCase() : x)) }))}
              />
              <button
                type="button"
                aria-label="Rengi kaldır"
                onClick={() => set(k => ({ colors: (k.colors || []).filter((_, j) => j !== i) }))}
                className="absolute -right-1.5 -top-1.5 grid size-[18px] place-items-center rounded-full bg-foreground text-[11px] leading-none text-background"
              >
                ×
              </button>
            </span>
          ))}
          {colors.length < 6 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => set(k => ({ colors: [...(k.colors || []), PALETTE[(k.colors || []).length % PALETTE.length]] }))}
            >
              <Plus />
              Renk
            </Button>
          )}
        </div>
        {c.src && (
          <Button
            variant="ghost"
            size="sm"
            className="justify-self-start"
            onClick={async () => {
              try {
                const cols = await extractPalette(c.src!, 4);
                set({ colors: cols });
              } catch {
                toast.error('Bu görselden renk okunamadı.');
              }
            }}
          >
            <Eyedropper />
            Görselden renk al
          </Button>
        )}
      </Field>
      <Field label="Yaşam alanı">
        <NativeSelect value={c.habitat || ''} onChange={e => set({ habitat: e.target.value || undefined })}>
          <option value="">Seçilmedi</option>
          {HABITATS.map(x => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Huyu">
        <Input value={c.trait || ''} placeholder="Utangaç, meraklı, sabah insanı…" onChange={e => set({ trait: e.target.value || undefined })} />
      </Field>
      <Field label="Günlük rutin">
        <div className="grid gap-2">
          {ROUTINE.map(([key, l]) => (
            <label key={key} className="grid grid-cols-[52px_1fr] items-center gap-2 text-[13px] font-medium text-muted-foreground">
              {l}
              <Input
                value={c.routine?.[key] || ''}
                placeholder={ROUTINE_HINT[key]}
                onChange={e => set(k => ({ routine: { ...(k.routine || {}), [key]: e.target.value } }))}
              />
            </label>
          ))}
        </div>
      </Field>
      <Field label="Notlar">
        <Textarea
          rows={4}
          value={c.notes || ''}
          placeholder="Hangi ortamı kurunca gelir? Neyi sever?"
          onChange={e => set({ notes: e.target.value || undefined })}
        />
      </Field>
    </>
  );
}

function ChartFields({ c, set }: { c: Card; set: Set }) {
  const data = c.chart || { kind: 'bar' as const, rows: [] };
  const rows = data.rows;
  const setRows = (fn: (r: typeof rows) => typeof rows) => set(k => ({ chart: { ...(k.chart || data), rows: fn((k.chart || data).rows) } }));
  return (
    <>
      <Field label="Başlık">
        <Input value={c.title || ''} onChange={e => set({ title: e.target.value })} />
      </Field>
      <Field label="Tür">
        <div className="grid grid-cols-4 gap-1 rounded-full bg-foreground/[.06] p-1">
          {CHART_KINDS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={data.kind === k}
              onClick={() => set(x => ({ chart: { ...(x.chart || data), kind: k } }))}
              className={cn(
                'h-7 rounded-full text-[12.5px] font-medium transition-colors',
                data.kind === k ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Veriler">
        <div className="grid gap-1.5">
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                value={r.label}
                placeholder="Etiket"
                aria-label={`Satır ${i + 1} etiketi`}
                onChange={e => setRows(x => x.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))}
              />
              <Input
                className="w-24 shrink-0 text-right tabular-nums"
                inputMode="decimal"
                value={String(r.value)}
                aria-label={`Satır ${i + 1} değeri`}
                onChange={e => {
                  const v = e.target.value.replace(',', '.');
                  setRows(x => x.map((y, j) => (j === i ? { ...y, value: (v === '' || v === '-' ? 0 : Number(v)) || 0 } : y)));
                }}
              />
              <Button variant="ghost" size="icon-sm" aria-label="Satırı sil" onClick={() => setRows(x => x.filter((_, j) => j !== i))}>
                <X />
              </Button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setRows(x => [...x, { label: '', value: 0 }])}>
            <Plus />
            Satır ekle
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              try {
                const text = await navigator.clipboard.readText();
                const parsed = text
                  .split(/\r?\n/)
                  .map(l => l.split(/\t|;|,(?=\s*-?\d)/))
                  .filter(p => p.length >= 2 && p[0].trim())
                  .map(p => ({ label: p[0].trim().slice(0, 40), value: Number(p[1].trim().replace(',', '.')) || 0 }));
                if (!parsed.length) {
                  toast.error('Panoda iki sütunlu veri bulunamadı (etiket ve sayı).');
                  return;
                }
                setRows(() => parsed.slice(0, 60));
                toast.success(`${parsed.length} satır yapıştırıldı.`);
              } catch {
                toast.error('Panoya erişilemedi. Tarayıcı izin isterse izin ver.');
              }
            }}
          >
            Tablodan yapıştır
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Excel ya da Google E-Tablolar'dan iki sütunu (etiket, sayı) kopyalayıp “Tablodan yapıştır”a basabilirsin.
        </p>
      </Field>
    </>
  );
}

function TodoFields({ c, set }: { c: Card; set: Set }) {
  const list = useRef<HTMLDivElement>(null);
  const items = c.items || [];
  const focus = (i: number) => setTimeout(() => list.current?.querySelectorAll('input')[i]?.focus(), 20);
  const addAt = (at: number) => {
    set(k => {
      const it = [...(k.items || [])];
      it.splice(at, 0, { id: uid(), text: '', done: false });
      return { items: it, h: todoHeight({ ...k, items: it }) };
    });
    focus(at);
  };
  const remove = (i: number) => {
    set(k => {
      const it = (k.items || []).filter((_, j) => j !== i);
      return { items: it, h: todoHeight({ ...k, items: it }) };
    });
    focus(Math.max(0, i - 1));
  };
  return (
    <>
      <Field label="Başlık">
        <Input value={c.title || ''} onChange={e => set({ title: e.target.value })} />
      </Field>
      <Field label="Maddeler">
        <div ref={list} className="grid gap-1.5">
          {items.map((it, i) => (
            <div key={it.id} className="flex items-center gap-2">
              <button
                type="button"
                role="checkbox"
                aria-checked={it.done}
                aria-label="Tamamlandı"
                className={cn('bd-chk', it.done && 'is-on')}
                onClick={() => set(k => ({ items: (k.items || []).map((x, j) => (j === i ? { ...x, done: !x.done } : x)) }))}
              />
              <Input
                autoFocus={i === items.length - 1 && !it.text}
                value={it.text}
                placeholder="Örneğin: Sazlık modelini yap"
                aria-label={`Madde ${i + 1}`}
                onChange={e => set(k => ({ items: (k.items || []).map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) }))}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addAt(i + 1);
                  } else if (e.key === 'Backspace' && !it.text && items.length > 1) {
                    e.preventDefault();
                    remove(i);
                  }
                }}
              />
              <Button variant="ghost" size="icon-sm" aria-label="Maddeyi sil" onClick={() => remove(i)}>
                <X />
              </Button>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" onClick={() => addAt(items.length)}>
            <Plus />
            Madde ekle
          </Button>
          <span className="text-xs text-muted-foreground">Enter: yeni madde</span>
        </div>
      </Field>
    </>
  );
}

function LinkFields({ c, set, store }: { c: Card; set: Set; store: BoardStore }) {
  const [url, setUrl] = useState(c.url || '');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    const u = normUrl(url);
    if (!u) {
      toast.error('Geçerli bir adres yaz, örneğin https://youtube.com/…');
      return;
    }
    setBusy(true);
    set({ url: u });
    await store.fillLink(c.id, u);
    setBusy(false);
  };
  return (
    <>
      <Field label="Adres">
        <div className="flex gap-2">
          <Input
            type="url"
            inputMode="url"
            autoFocus={!c.url}
            value={url}
            placeholder="https://…"
            onChange={e => setUrl(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                go();
              }
            }}
          />
          <Button busy={busy} onClick={go}>
            Getir
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">YouTube, Pinterest, ArtStation ya da herhangi bir site. Başlık ve kapak görseli kendiliğinden gelir.</p>
      </Field>
      <Field label="Başlık">
        <Input value={c.title || ''} onChange={e => set({ title: e.target.value })} />
      </Field>
      {safeHref(c.url) && (
        <a
          className="inline-flex h-9 items-center gap-1.5 justify-self-start rounded-full bg-foreground/[.06] px-4 text-[13px] font-medium hover:bg-foreground/[.1]"
          href={safeHref(c.url)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Bağlantıyı aç <ArrowSquareOut size={14} />
        </a>
      )}
    </>
  );
}

function TagsField({ c, store, set }: { c: Card; store: BoardStore; set: Set }) {
  const [v, setV] = useState('');
  const cur = new Set(c.tags || []);
  const toggle = (t: string) =>
    set(k => {
      const s = new Set(k.tags || []);
      s.has(t) ? s.delete(t) : s.add(t);
      return { tags: [...s] };
    });
  return (
    <Field label="Etiketler">
      <div className="flex flex-wrap gap-1.5">
        {store.tags.map(t => (
          <Tag
            key={t}
            name={t}
            role="button"
            tabIndex={0}
            aria-pressed={cur.has(t)}
            onClick={() => toggle(t)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggle(t);
              }
            }}
            className={cn('cursor-pointer transition-opacity', !cur.has(t) && 'opacity-45 hover:opacity-80')}
          />
        ))}
      </div>
      <Input
        value={v}
        maxLength={24}
        placeholder="Yeni etiket yaz, Enter"
        onChange={e => setV(e.target.value)}
        onKeyDown={e => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const t = v.trim();
          if (!t) return;
          set(k => ({ tags: [...new Set([...(k.tags || []), t])] }));
          setV('');
        }}
      />
    </Field>
  );
}
