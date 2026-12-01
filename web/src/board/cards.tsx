import { Fragment, memo, useEffect, useLayoutEffect, useRef } from 'react';
import { ArrowSquareOut, CaretDown, Copy, Flask, FolderSimple, Gavel, ImageSquare } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { ChartView, DrawView } from './extras';
import { imageSrc } from './images';
import { FrameTasks, TaskBadge } from './taskLinks';
import { categoryOf, colorName, RESULTS, PRIORITIES, hostOf, NOTE_COLORS, rgbText, ROUTINE, statusOf, tagHue, type Card } from './model';

/** Etiket hapı; renk tonu etiketin adından gelir (her yerde aynı etiket aynı renkte). */
export function Tag({ name, hue, className, ...props }: { name: string; hue?: number } & React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={cn('bd-tag', className)} style={{ '--h': hue ?? tagHue(name) } as React.CSSProperties} {...props}>
      {name}
    </span>
  );
}

type Props = {
  c: Card;
  kids: number;
  chain?: string;
  selected: boolean;
  dim: boolean;
  editing: boolean;
  thinking: boolean;
  flash: boolean;
  readOnly: boolean;
  share: string;
  onEditDone: (id: string, value: string | null) => void;
};

/**
 * Tek bir kart. Konum ve boyut dışarıdan gelir; kartın kendisi yalnızca içeriğini çizer.
 * memo: sürüklenen kart dışındakiler yeniden çizilmez.
 */
export const CardView = memo(function CardView({ c, kids, chain, selected, dim, editing, thinking, flash, readOnly, share, onEditDone }: Props) {
  const style: React.CSSProperties = { transform: `translate(${c.x}px, ${c.y}px)`, width: c.w, height: c.h };
  const cat = categoryOf(c.cat);
  if (cat) (style as any)['--cat'] = cat[2];
  if (c.type === 'frame') (style as any)['--h'] = cat ? cat[2] : (c.hue ?? 160);
  if (c.type === 'note') {
    const n = NOTE_COLORS.find(x => x[0] === (c.fill || 'yellow')) || NOTE_COLORS[0];
    (style as any)['--nh'] = n[2];
    (style as any)['--ns'] = `${n[3]}%`;
  }
  const edit = (cls: string, value: string, multiline = false) =>
    editing ? <EditableText className={cls} value={value} multiline={multiline} onDone={v => onEditDone(c.id, v)} /> : <div className={cls}>{value}</div>;

  return (
    <div
      data-id={c.id}
      data-cat={cat ? cat[0] : undefined}
      style={style}
      className={cn('bd-card', `bd-${c.type}`, c.root && 'bd-root', selected && 'is-sel', dim && 'is-dim', thinking && 'is-thinking', flash && 'is-flash')}
    >
      {c.type === 'title' && (
        <>
          <span className="bd-dot" {...(cat ? { role: 'img', 'aria-label': `Kategori: ${cat[1]}` } : { 'aria-hidden': true })} />
          {edit('bd-txt', c.text || '')}
        </>
      )}
      {c.type === 'note' && edit('bd-txt', c.text || '', true)}
      {c.type === 'frame' && (
        <>
          {edit('bd-txt bd-frame-title', c.text || 'Alan')}
          <FrameTasks id={c.id} />
        </>
      )}
      {c.type === 'image' && (
        <>
          <img src={imageSrc(c.src, share)} alt="" draggable={false} decoding="async" />
          {(c.title || c.kind) && (
            <div className="bd-ref-cap">
              {c.kind && <span className="bd-ref-kind">{c.kind}</span>}
              {c.title && <span className="bd-ref-title">{c.title}</span>}
            </div>
          )}
          {c.url && (
            <button type="button" className="bd-ref-src" data-open title={`Kaynak: ${c.url}`} aria-label="Kaynağı aç">
              <ArrowSquareOut size={14} weight="bold" />
            </button>
          )}
        </>
      )}
      {c.type === 'color' && (
        <>
          <div className="bd-swatch" style={{ background: c.color }} />
          <div className="bd-cname">{c.name || colorName(c.color || '')}</div>
          {c.usage && <div className="bd-cuse">{c.usage}</div>}
          <div className="bd-crow">
            {edit('bd-txt bd-hex', (c.color || '').toUpperCase())}
            <button type="button" className="bd-copy" data-copy={(c.color || '').toUpperCase()} title="HEX kodunu kopyala" aria-label="HEX kodunu kopyala">
              <Copy size={12} weight="bold" />
            </button>
          </div>
          <div className="bd-rgb">RGB {rgbText(c.color || '#000000')}</div>
        </>
      )}
      {c.type === 'palette' && <Palette c={c} />}
      {c.type === 'decision' && (
        <>
          <div className="bd-dec-head">
            <Gavel size={14} weight="fill" />
            Karar{cat && <span>· {cat[1]}</span>}
          </div>
          {edit('bd-txt bd-dec-title', c.text || 'Yeni karar')}
          {c.desc && <div className="bd-dec-desc">{c.desc}</div>}
          <div className="bd-dec-foot">
            {chain && (
              <span className="bd-dec-chain">
                <ImageSquare size={13} weight="bold" />
                {chain.split('|')[0]} referans · <Flask size={13} weight="bold" />
                {chain.split('|')[1]} test
              </span>
            )}
            {c.priority && c.priority !== 'high' && <span>{PRIORITIES.find(p => p[0] === c.priority)?.[1]} öncelik</span>}
          </div>
        </>
      )}
      {c.type === 'test' && <TestCard c={c} share={share} edit={edit} />}
      {c.type === 'category' && (
        <>
          <div className="grid min-w-0 flex-1 gap-1">
            <span className="bd-cat-label">{cat ? 'Kategori' : 'Kategori seçilmedi'}</span>
            {edit('bd-txt bd-cat-title', c.text || 'Kategori')}
            {c.desc && <span className="bd-cat-desc">{c.desc}</span>}
          </div>
          {kids > 0 && <Fold c={c} kids={kids} readOnly={readOnly} />}
        </>
      )}
      {c.type === 'sub' && (
        <>
          <span className="bd-sub-dot" aria-hidden />
          {edit('bd-txt bd-sub-title', c.text || 'Alt başlık')}
          {kids > 0 && <Fold c={c} kids={kids} readOnly={readOnly} />}
        </>
      )}
      {c.type === 'board' && (
        <>
          <span className="bd-board-icon">
            <FolderSimple size={22} weight="fill" />
          </span>
          <div className="grid min-w-0 gap-0.5">
            {edit('bd-txt bd-board-name', c.text || 'Yeni pano')}
            <div className="bd-board-meta">{c.count || 0} kart · açmak için çift tıkla</div>
          </div>
        </>
      )}
      {c.type === 'creature' && <Creature c={c} share={share} />}
      {c.type === 'todo' && <Todo c={c} readOnly={readOnly} />}
      {c.type === 'link' && <LinkCard c={c} share={share} />}
      {c.type === 'draw' && <DrawView c={c} />}
      {c.type === 'chart' && <ChartView c={c} />}
      {(c.status || c.priority === 'high') && <StatusPill c={c} />}
      {c.task && <TaskBadge id={c.task} />}
      {!!c.tags?.length && (
        <div className="bd-tags">
          {c.tags.slice(0, 4).map(t => (
            <Tag key={t} name={t} />
          ))}
        </div>
      )}
      {!readOnly && <span className="bd-port" aria-hidden />}
      {!readOnly && c.type !== 'color' && c.type !== 'draw' && <span className="bd-resize" aria-hidden />}
    </div>
  );
});

/** Test sonucu: isteğe bağlı ekran görüntüsü, sonuç rozeti, başlık, açıklama ve cihaz. */
function TestCard({ c, share, edit }: { c: Card; share: string; edit: (cls: string, value: string, multiline?: boolean) => React.ReactNode }) {
  const r = RESULTS.find(x => x[0] === (c.result || 'pending'))!;
  return (
    <>
      {c.src && (
        <div className="bd-test-img">
          <img src={imageSrc(c.src, share)} alt="" draggable={false} decoding="async" />
        </div>
      )}
      <div className="bd-test-body">
        <div className="bd-test-head">
          <Flask size={14} weight="fill" />
          Unity testi
          <span className="bd-result" style={{ '--rh': r[2] } as React.CSSProperties}>
            {r[1]}
          </span>
        </div>
        {edit('bd-txt bd-dec-title', c.text || 'Yeni test')}
        {c.desc && <div className="bd-dec-desc">{c.desc}</div>}
        {c.device && <div className="bd-test-dev">{c.device}</div>}
      </div>
    </>
  );
}

/** Palet kartı: başlık ve iki sütunlu renk satırları. Renge basınca HEX kodu kopyalanır. */
function Palette({ c }: { c: Card }) {
  const list = c.swatches || [];
  return (
    <>
      <div className="bd-pal-head">
        <span className="bd-pal-title">{c.title || 'Renk paleti'}</span>
        <span className="bd-pal-n">{list.length} renk</span>
      </div>
      <div className="bd-pal-grid">
        {list.map(w => (
          <button
            key={w.id}
            type="button"
            className="bd-pal-sw"
            data-copy={w.hex}
            title={`${w.name || colorName(w.hex)} · ${w.hex} · RGB ${rgbText(w.hex)} (kopyala)`}
          >
            <i style={{ background: w.hex }} aria-hidden />
            <span className="grid min-w-0 gap-[2px] text-left">
              <b>{w.name || colorName(w.hex)}</b>
              <code>{w.hex}</code>
              <small>RGB {rgbText(w.hex)}</small>
              {w.usage && <small className="bd-pal-use">{w.usage}</small>}
            </span>
          </button>
        ))}
        {!list.length && <span className="col-span-2 text-xs text-muted-foreground">Renk eklemek için çift tıkla</span>}
      </div>
    </>
  );
}

/** Dalı katla / aç düğmesi. Katlıyken gizlenen kart sayısını gösterir. */
function Fold({ c, kids, readOnly }: { c: Card; kids: number; readOnly: boolean }) {
  return (
    <button
      type="button"
      data-toggle
      className={cn('bd-fold', c.collapsed && 'is-closed')}
      disabled={readOnly}
      aria-expanded={!c.collapsed}
      aria-label={c.collapsed ? `${kids} kartı göster` : 'Dalı katla'}
      title={c.collapsed ? `${kids} kartı göster` : 'Dalı katla'}
    >
      {c.collapsed ? <span>+{kids}</span> : <CaretDown size={14} weight="bold" />}
    </button>
  );
}

/** Kartın sağ üst köşesinde, kenara oturan küçük durum hapı. Yüksek öncelik ünlemle gösterilir. */
function StatusPill({ c, inline }: { c: Pick<Card, 'status' | 'priority'>; inline?: boolean }) {
  const s = statusOf(c.status);
  return (
    <span className={cn('bd-status', inline && 'is-inline')} style={s ? ({ '--sh': s[2], '--ss': `${s[3]}%` } as React.CSSProperties) : undefined}>
      {c.priority === 'high' && (
        <b className="bd-prio" title="Yüksek öncelik" aria-label="Yüksek öncelik">
          !
        </b>
      )}
      {s && (
        <>
          <i aria-hidden />
          {s[1]}
        </>
      )}
    </span>
  );
}

function Creature({ c, share }: { c: Card; share: string }) {
  const routine = ROUTINE.filter(([k]) => c.routine?.[k]);
  return (
    <>
      <div className="bd-cr-img">{c.src ? <img src={imageSrc(c.src, share)} alt="" draggable={false} /> : 'Görsel sürükle'}</div>
      <div className="bd-cr-head">
        <div className="bd-cr-name">{c.name || 'Adsız yaratık'}</div>
        <div className="flex shrink-0 gap-[3px]">
          {(c.colors || []).slice(0, 6).map((hx, i) => (
            <i key={i} className="bd-cr-dot" style={{ background: hx }} />
          ))}
        </div>
      </div>
      <div className="bd-cr-body">
        {c.habitat && <Tag name={c.habitat} hue={168} className="justify-self-start" />}
        {c.trait && <div className="italic text-muted-foreground">{c.trait}</div>}
        {routine.length > 0 && (
          <dl className="bd-cr-rt">
            {routine.map(([k, l]) => (
              <Fragment key={k}>
                <dt>{l}</dt>
                <dd>{c.routine![k]}</dd>
              </Fragment>
            ))}
          </dl>
        )}
      </div>
    </>
  );
}

function Todo({ c, readOnly }: { c: Card; readOnly: boolean }) {
  const items = c.items || [],
    done = items.filter(i => i.done).length;
  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <div className="bd-td-title">{c.title || 'Yapılacaklar'}</div>
        <div className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {done}/{items.length}
        </div>
      </div>
      <div className="bd-td-bar">
        <i style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} />
      </div>
      <ul className="bd-td-list">
        {items.map(it => (
          <li key={it.id} className={cn(it.done && 'is-done')}>
            <span role="checkbox" aria-checked={!!it.done} data-item={readOnly ? undefined : it.id} className={cn('bd-chk', it.done && 'is-on')} />
            <span>{it.text || '…'}</span>
          </li>
        ))}
        {!items.length && <li className="text-xs text-muted-foreground">Madde eklemek için çift tıkla</li>}
      </ul>
    </>
  );
}

function LinkCard({ c, share }: { c: Card; share: string }) {
  return (
    <>
      {c.image && (
        <div className="bd-lk-img">
          <img
            src={imageSrc(c.image, share)}
            alt=""
            draggable={false}
            referrerPolicy="no-referrer"
            onError={e => {
              const p = (e.target as HTMLElement).parentElement;
              if (p) {
                p.classList.add('is-broken');
                p.textContent = 'Önizleme görseli yüklenemedi';
              }
            }}
          />
        </div>
      )}
      <div className="grid shrink-0 gap-1 px-3 pb-3 pt-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[11.5px] text-muted-foreground">{c.site || hostOf(c.url) || 'bağlantı'}</span>
          <button type="button" className="bd-lk-open" data-open title={c.url || ''}>
            Aç <ArrowSquareOut size={12} weight="bold" />
          </button>
        </div>
        <div className="bd-lk-title">{c.title || c.url || 'Adres eklemek için çift tıkla'}</div>
      </div>
    </>
  );
}

/**
 * Kartın üstünde yerinde metin düzenleme. Enter (notta Shift+Enter yeni satır) kaydeder, Esc vazgeçer,
 * dışarı tıklamak kaydeder. onDone(null) vazgeçildi demektir.
 */
function EditableText({ value, className, multiline, onDone }: { value: string; className: string; multiline: boolean; onDone: (v: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  const finish = (v: string | null) => {
    if (finished.current) return;
    finished.current = true;
    onDone(v);
  };
  useLayoutEffect(() => {
    const el = ref.current!;
    el.textContent = value;
    try {
      el.contentEditable = 'plaintext-only';
    } catch {
      /* eski tarayıcı */
    }
    if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
    el.focus();
    const r = document.createRange();
    r.selectNodeContents(el);
    const s = getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
  }, []); // eslint-disable-line
  useEffect(
    () => () => {
      if (!finished.current && ref.current) onDone(ref.current.innerText);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnızca kapanırken bir kez çalışır
    [],
  );
  return (
    <div
      ref={ref}
      className={cn(className, 'is-editing')}
      spellCheck={false}
      suppressContentEditableWarning
      onBlur={e => finish(e.currentTarget.innerText)}
      onPointerDown={e => e.stopPropagation()}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          finish(null);
        } else if (e.key === 'Enter' && !e.shiftKey && !multiline) {
          e.preventDefault();
          finish(e.currentTarget.innerText);
        }
      }}
    />
  );
}
