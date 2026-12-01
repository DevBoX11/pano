import { openTask } from './taskLinks';
import { toast } from 'sonner';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { CardView } from './cards';
import { strokePath } from './extras';
import {
  cullRect,
  FAR_MIN_CARDS,
  FAR_ZOOM,
  hits,
  type Rect,
  center,
  clamp,
  insideFrame,
  isFlowLink,
  linkGeom,
  pathD,
  REF_TYPES,
  TYPE_LABEL,
  type Card,
} from './model';
import { useBoard, type BoardStore } from './store';

type Drag =
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { kind: 'move'; id: string; sx: number; sy: number; moved: boolean; orig: [string, number, number][] }
  | { kind: 'resize'; id: string; sx: number; sy: number; w: number; h: number; ratio: number; moved: boolean }
  | { kind: 'link'; from: string }
  | { kind: 'marquee'; sx: number; sy: number; add: boolean }
  | { kind: 'pen'; pts: [number, number, number?][] };
type Pinch = { d: number; z: number; mx: number; my: number; vx: number; vy: number };

export type CanvasEvents = {
  /** Sağ tık ya da dokunmatikte uzun basma: bağlam menüsü. */
  onContext: (x: number, y: number, target: { card?: string; link?: string }) => void;
  /** Çift tıklama (salt okunurda görsel ve pano açma dahil). */
  onOpen: (c: Card, target: HTMLElement) => void;
  onLightbox: (src: string) => void;
  onColorPick: (id: string, anchor: DOMRect) => void;
  /** Bağa çift tıklama: etiketini yaz. */
  onLinkEdit: (id: string, x: number, y: number) => void;
};

/**
 * Sonsuz tuval: kaydırma, yakınlaştırma (tekerlek ve iki parmak), kart taşıma, boyutlandırma, kartları bağlama,
 * görsel ve bağlantı bırakma. Görünüm dönüşümü React'tan geçmeden doğrudan uygulanır (akıcı kaydırma için).
 */
export function Canvas({ store, events }: { store: BoardStore; events: CanvasEvents }) {
  useBoard(store);
  const stage = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const pinch = useRef<Pinch | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const longPress = useRef<{ t: number; x: number; y: number }>({ t: 0, x: 0, y: 0 });
  const justDragged = useRef(false);
  const space = useRef(false);
  const [tmpLink, setTmpLink] = useState<[[number, number], [number, number]] | null>(null);
  const [panning, setPanning] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [ink, setInk] = useState<[number, number, number?][] | null>(null);
  const [vp, setVp] = useState<Rect | null>(null);
  const { data, sel, selLink, readOnly } = store;

  /* görünüm: dönüşüm ve nokta ızgarası doğrudan DOM'a yazılır */
  useLayoutEffect(() => {
    store.stageRect = () => stage.current?.getBoundingClientRect() || new DOMRect(0, 0, innerWidth, innerHeight);
    const apply = () => {
      const { x, y, z } = store.view;
      if (world.current) {
        world.current.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
        // Büyük panoda çok uzaktayken kart içleri ve gölgeler çizilmez (yazılar zaten okunmaz); başlıklar görünür kalır
        world.current.classList.toggle('is-far', z < FAR_ZOOM && store.data.cards.length > FAR_MIN_CARDS);
      }
      if (stage.current) {
        const g = 24 * z;
        stage.current.style.backgroundSize = `${g}px ${g}px`;
        stage.current.style.backgroundPosition = `${x}px ${y}px`;
        const next = cullRect(store.view, stage.current.clientWidth || innerWidth, stage.current.clientHeight || innerHeight);
        setVp(v => (v && v.x1 === next.x1 && v.y1 === next.y1 && v.x2 === next.x2 && v.y2 === next.y2 ? v : next));
      }
    };
    apply();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    if (stage.current) ro?.observe(stage.current);
    const off = store.subscribeView(apply);
    return () => {
      off();
      ro?.disconnect();
    };
  }, [store]);

  const cardIdAt = (t: EventTarget | null) => ((t as HTMLElement | null)?.closest?.('.bd-card') as HTMLElement | null)?.dataset.id;

  /* ---------- işaretçi ---------- */
  const startPinch = () => {
    const [a, b] = [...pointers.current.values()];
    pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: store.view.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, vx: store.view.x, vy: store.view.y };
  };
  const doPinch = () => {
    const [a, b] = [...pointers.current.values()];
    const p = pinch.current;
    if (!b || !p) return;
    const r = store.stageRect(),
      d = Math.hypot(a.x - b.x, a.y - b.y),
      mx = (a.x + b.x) / 2,
      my = (a.y + b.y) / 2;
    const z = clamp((p.z * d) / p.d, 0.15, 3);
    const wx = (p.mx - r.left - p.vx) / p.z,
      wy = (p.my - r.top - p.vy) / p.z;
    store.setView({ z, x: mx - r.left - wx * z, y: my - r.top - wy * z });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const t = e.target as HTMLElement;
    if (t.isContentEditable || t.closest('[data-ui]')) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    (document.activeElement as HTMLElement | null)?.isContentEditable && (document.activeElement as HTMLElement).blur();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    clearTimeout(longPress.current.t);
    if (e.pointerType !== 'mouse' && pointers.current.size === 1) {
      const sx = e.clientX,
        sy = e.clientY,
        target = t;
      longPress.current = {
        x: sx,
        y: sy,
        t: window.setTimeout(() => {
          const d = drag.current;
          if (d && 'moved' in d && d.moved) return;
          drag.current = null;
          pinch.current = null;
          pointers.current.clear();
          setPanning(false);
          longPressAt.current = Date.now();
          events.onContext(sx, sy, { card: cardIdAt(target), link: target.dataset.link });
        }, 550),
      };
    }
    if (pointers.current.size === 2) {
      const d = drag.current;
      if (d && (d.kind === 'move' || d.kind === 'resize') && d.moved) store.commit();
      drag.current = null;
      setPanning(false);
      startPinch();
      return;
    }
    if (pointers.current.size > 2) return;

    // Kalem: her yerde çizer
    if (store.tool === 'pen' && !readOnly && e.button === 0 && !space.current) {
      clearTimeout(longPress.current.t);
      longPress.current.t = 0;
      const [x, y] = store.toWorld(e.clientX, e.clientY);
      drag.current = { kind: 'pen', pts: [[x, y, e.pointerType === 'pen' ? e.pressure : undefined]] };
      setInk([[x, y]]);
      return;
    }

    const linkId = t.dataset.link;
    const id = cardIdAt(t);
    // Fareyle boş alanda sürüklemek seçim kutusu çizer (Boşluk ya da orta tuşla kaydırılır); dokunmatikte kaydırır
    if (!id && !linkId && e.pointerType === 'mouse' && e.button === 0 && !space.current && !readOnly) {
      if (!e.shiftKey) store.clearSelection();
      drag.current = { kind: 'marquee', sx: e.clientX, sy: e.clientY, add: e.shiftKey };
      return;
    }
    if (e.button === 1 || space.current || (!id && !linkId)) {
      if (!e.shiftKey && e.button !== 1 && !space.current) store.clearSelection();
      drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: store.view.x, vy: store.view.y };
      setPanning(true);
      return;
    }
    if (linkId) {
      store.selectLink(linkId);
      return;
    }
    const c = store.card(id);
    if (!c) return;
    e.preventDefault();
    if (readOnly) {
      store.select([c.id]);
      drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: store.view.x, vy: store.view.y };
      setPanning(true);
      return;
    }
    if (t.classList.contains('bd-port')) {
      drag.current = { kind: 'link', from: c.id };
      return;
    }
    if (t.classList.contains('bd-resize')) {
      drag.current = { kind: 'resize', id: c.id, sx: e.clientX, sy: e.clientY, w: c.w, h: c.h, ratio: c.type === 'image' ? c.w / c.h : 0, moved: false };
      return;
    }
    if (e.shiftKey || e.metaKey) {
      const s = new Set(sel);
      s.has(c.id) ? s.delete(c.id) : s.add(c.id);
      store.select(s);
    } else if (!sel.has(c.id)) store.select([c.id]);
    // Çerçeve taşınınca içindeki kartlar da taşınır
    const moving = new Set(store.sel);
    for (const fid of store.sel) {
      const f = store.card(fid);
      if (f?.type === 'frame') for (const k of store.cards) if (k.type !== 'frame' && insideFrame(k, f)) moving.add(k.id);
    }
    drag.current = {
      kind: 'move',
      id: c.id,
      sx: e.clientX,
      sy: e.clientY,
      moved: false,
      orig: [...moving]
        .map(i => {
          const k = store.card(i);
          return k ? ([i, k.x, k.y] as [string, number, number]) : null;
        })
        .filter(Boolean) as [string, number, number][],
    };
  };

  const longPressAt = useRef(0);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const lp = longPress.current;
      if (lp.t && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 8) {
        clearTimeout(lp.t);
        lp.t = 0;
      }
      if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch.current) {
        doPinch();
        return;
      }
      const d = drag.current;
      if (!d) return;
      if (d.kind === 'link') {
        const c = store.card(d.from);
        if (c) setTmpLink([center(c), store.toWorld(e.clientX, e.clientY)]);
        return;
      }
      if (d.kind === 'pen') {
        const [x, y] = store.toWorld(e.clientX, e.clientY);
        d.pts.push([x, y, e.pointerType === 'pen' ? e.pressure : undefined]);
        setInk([...d.pts]);
        return;
      }
      if (d.kind === 'marquee') {
        const r = store.stageRect();
        setMarquee({
          x: Math.min(d.sx, e.clientX) - r.left,
          y: Math.min(d.sy, e.clientY) - r.top,
          w: Math.abs(e.clientX - d.sx),
          h: Math.abs(e.clientY - d.sy),
        });
        return;
      }
      const dx = e.clientX - d.sx,
        dy = e.clientY - d.sy,
        z = store.view.z;
      if (d.kind === 'pan') {
        store.setView({ ...store.view, x: d.vx + dx, y: d.vy + dy });
        return;
      }
      if (d.kind === 'move') {
        if (!d.moved) {
          if (Math.hypot(dx, dy) < 4) return;
          d.moved = true;
          store.pushHistory();
          store.endEditSession();
          store.bringToFront(d.id);
        }
        let mx = dx / z,
          my = dy / z;
        if (store.snap && !e.altKey) {
          const lead = d.orig.find(o => o[0] === d.id) || d.orig[0];
          mx = store.snapValue(lead[1] + mx) - lead[1];
          my = store.snapValue(lead[2] + my) - lead[2];
        }
        const pos = new Map(d.orig.map(([id, x, y]) => [id, [Math.round(x + mx), Math.round(y + my)]]));
        store.data = {
          ...store.data,
          cards: store.data.cards.map(c => {
            const p = pos.get(c.id);
            return p ? { ...c, x: p[0], y: p[1] } : c;
          }),
        };
        store.emit();
        return;
      }
      if (d.kind === 'resize') {
        if (!d.moved) {
          d.moved = true;
          store.pushHistory();
          store.endEditSession();
        }
        const c = store.card(d.id);
        if (!c) return;
        let w = Math.max(80, d.w + dx / z);
        if (store.snap && !e.altKey) w = Math.max(72, store.snapValue(c.x + w) - c.x);
        store.replace(d.id, { w: Math.round(w), h: Math.round(d.ratio ? w / d.ratio : Math.max(44, d.h + dy / z)) });
        store.emit();
      }
    };
    const up = (e: PointerEvent) => {
      clearTimeout(longPress.current.t);
      longPress.current.t = 0;
      pointers.current.delete(e.pointerId);
      if (pinch.current) {
        if (pointers.current.size < 2) pinch.current = null;
        return;
      }
      const d = drag.current;
      if (!d) return;
      drag.current = null;
      setPanning(false);
      if (d.kind === 'pen') {
        setInk(null);
        store.addDrawing(d.pts);
        return;
      }
      if (d.kind === 'marquee') {
        setMarquee(null);
        if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) {
          const [x1, y1] = store.toWorld(d.sx, d.sy),
            [x2, y2] = store.toWorld(e.clientX, e.clientY);
          store.selectRect(x1, y1, x2, y2, d.add);
          justDragged.current = true;
          setTimeout(() => {
            justDragged.current = false;
          }, 0);
        }
        return;
      }
      if ((d.kind === 'move' || d.kind === 'resize') && d.moved) {
        store.commit();
        justDragged.current = true;
        setTimeout(() => {
          justDragged.current = false;
        }, 0);
      } else if (d.kind === 'link') {
        setTmpLink(null);
        const to = cardIdAt(document.elementFromPoint(e.clientX, e.clientY));
        if (to) store.connect(d.from, to);
      }
    };
    // Uzun basmanın ardından gelen yapay tıklama, yeni açılan menüye çarpmasın
    const swallow = (e: MouseEvent) => {
      if (Date.now() - longPressAt.current < 800) {
        e.preventDefault();
        e.stopPropagation();
        longPressAt.current = 0;
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const a = e.target as HTMLElement;
      if (a.isContentEditable || /INPUT|TEXTAREA|SELECT|BUTTON/.test(a.tagName)) return;
      e.preventDefault();
      space.current = true;
      stage.current?.classList.add('is-space');
    };
    const keyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        space.current = false;
        stage.current?.classList.remove('is-space');
      }
    };
    const blur = () => {
      space.current = false;
      stage.current?.classList.remove('is-space');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    document.addEventListener('click', swallow, true);
    document.addEventListener('keydown', key);
    document.addEventListener('keyup', keyUp);
    window.addEventListener('blur', blur);
    // Tekerlek ve dokunmatik yüzey kaydırır; Ctrl/Cmd ile (ve iki parmakla kıstırınca) yakınlaştırır (Figma, FigJam, Miro gibi)
    const el = stage.current!;
    const wheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('[data-ui]')) return;
      e.preventDefault();
      const r = el.getBoundingClientRect(),
        unit = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey) store.zoomAt(e.clientX - r.left, e.clientY - r.top, store.view.z * Math.exp(-e.deltaY * unit * 0.01));
      else
        store.setView({
          ...store.view,
          x: store.view.x - (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit,
          y: store.view.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * unit,
        });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.removeEventListener('click', swallow, true);
      document.removeEventListener('keydown', key);
      document.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', blur);
      el.removeEventListener('wheel', wheel);
    };
  }, [store]); // eslint-disable-line

  const onClick = (e: React.MouseEvent) => {
    if (justDragged.current) return;
    const t = e.target as HTMLElement,
      c = store.card(cardIdAt(t));
    if (!c) return;
    const taskId = (t.closest('[data-task-open]') as HTMLElement | null)?.dataset.taskOpen;
    if (taskId) {
      openTask(taskId);
      return;
    }
    const copy = (t.closest('[data-copy]') as HTMLElement | null)?.dataset.copy;
    if (copy) {
      navigator.clipboard?.writeText(copy).then(
        () => toast.success(`${copy} kopyalandı`),
        () => toast.error('Kopyalanamadı'),
      );
      return;
    }
    if (t.classList.contains('bd-swatch') && !readOnly) events.onColorPick(c.id, t.getBoundingClientRect());
    else if (t.dataset.item && !readOnly) store.toggleItem(c.id, t.dataset.item);
    else if (t.closest('[data-toggle]') && !readOnly) store.toggleCollapse(c.id);
    else if (t.closest('[data-open]')) {
      if (c.url) window.open(c.url, '_blank', 'noopener');
      else if (!readOnly) store.openInspector(c.id);
    }
  };
  const onDoubleClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-ui]') || t.isContentEditable) return;
    if (t.dataset.link) {
      if (!readOnly) events.onLinkEdit(t.dataset.link, e.clientX, e.clientY);
      return;
    }
    const c = store.card(cardIdAt(t));
    if (!c) {
      if (!readOnly) store.addNote(store.toWorld(e.clientX, e.clientY));
      return;
    }
    events.onOpen(c, t);
  };
  const onDrop = (e: React.DragEvent) => {
    setDropping(false);
    e.preventDefault();
    if (readOnly) return;
    const target = store.card(cardIdAt(e.target));
    const files = [...(e.dataTransfer?.files || [])].filter(f => f.type.startsWith('image/'));
    const at = store.toWorld(e.clientX, e.clientY);
    if (files.length) {
      target?.type === 'creature'
        ? store.setCreatureImage(target.id, files[0])
        : target?.type === 'test'
          ? store.setTestImage(target.id, files[0])
          : store.addImages(files, at);
      return;
    }
    const url = ((e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || '').split('\n')[0] || '').trim();
    if (/^https?:\/\//i.test(url)) store.addLink(url, at);
  };

  const onEditDone = useCallback(
    (id: string, v: string | null) => {
      const c = store.card(id);
      store.stopEditing();
      if (!c || v === null) return;
      v = v
        .replace(/\u00a0/g, ' ')
        .trim()
        .slice(0, 4000);
      if (c.type === 'color') {
        const m = v.replace('#', '').match(/^[0-9a-f]{6}$/i);
        if (m && '#' + m[0].toUpperCase() !== c.color) store.edit(id, { color: '#' + m[0].toUpperCase() }, `edit:${id}`);
        return;
      }
      if (!v && (c.type === 'title' || c.type === 'board' || c.type === 'category' || c.type === 'sub')) v = c.text || TYPE_LABEL[c.type][0];
      if (v !== (c.text || '')) {
        store.edit(id, { text: v }, `edit:${id}`);
        if (c.type === 'board' && c.boardId !== undefined) store.renameBoard(c.boardId, v);
      }
      store.endEditSession();
    },
    [store],
  );

  const hidden = store.hidden;
  const shown = hidden.size ? data.cards.filter(c => !hidden.has(c.id)) : data.cards;
  const by = new Map(shown.map(c => [c.id, c]));
  // Yalnızca ekranın (ve çevresindeki bir payın) içindeki kartlar çizilir. Seçili ve düzenlenen kartlar her zaman çizilir.
  const all = store.renderAll || !vp;
  const inView = (c: Card) => all || sel.has(c.id) || store.editing === c.id || store.flash === c.id || hits(vp!, c.x, c.y, c.x + c.w, c.y + c.h);
  const drawn = shown.filter(inView);
  const frames = drawn.filter(c => c.type === 'frame'),
    others = drawn.filter(c => c.type !== 'frame');
  // Karar kartlarında "2 referans · 1 test" sayacı
  const chains = new Map<string, [number, number]>();
  for (const l of data.links) {
    const a = by.get(l.from),
      b = by.get(l.to);
    if (!a || !b) continue;
    for (const [dec, other] of [
      [a, b],
      [b, a],
    ] as const) {
      if (dec.type !== 'decision') continue;
      const v = chains.get(dec.id) || [0, 0];
      if (other.type === 'test') v[1]++;
      else if (REF_TYPES.includes(other.type)) v[0]++;
      chains.set(dec.id, v);
    }
  }
  const render = (c: Card) => (
    <CardView
      key={c.id}
      c={c}
      chain={c.type === 'decision' ? (chains.get(c.id) || [0, 0]).join('|') : undefined}
      kids={c.type === 'category' || c.type === 'sub' ? store.childCount(c.id) : 0}
      selected={sel.has(c.id)}
      dim={store.isDim(c)}
      editing={store.editing === c.id}
      thinking={store.aiCard === c.id}
      flash={store.flash === c.id}
      readOnly={readOnly}
      share={store.share}
      onEditDone={onEditDone}
    />
  );

  return (
    <div
      ref={stage}
      className={cn('bd-stage', store.tool === 'pen' && !readOnly && 'is-pen', panning && 'is-panning', dropping && 'is-drop', readOnly && 'is-readonly')}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={e => {
        if ((e.target as HTMLElement).closest('[data-ui]')) return;
        e.preventDefault();
        const t = e.target as HTMLElement;
        events.onContext(e.clientX, e.clientY, { card: cardIdAt(t), link: t.dataset.link });
      }}
      onDragOver={e => {
        if ([...(e.dataTransfer?.types || [])].some(t => t === 'Files' || t === 'text/uri-list')) {
          e.preventDefault();
          setDropping(true);
        }
      }}
      onDragLeave={e => {
        if (e.target === stage.current) setDropping(false);
      }}
      onDrop={onDrop}
    >
      <div ref={world} className="bd-world">
        <svg className="bd-links" aria-hidden>
          <defs>
            <marker id="bd-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" className="bd-arrowhead" />
            </marker>
          </defs>
          {data.links.map(l => {
            const a = by.get(l.from),
              b = by.get(l.to);
            if (!a || !b) return null;
            if (!all && selLink !== l.id && !hits(vp!, Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x + a.w, b.x + b.w), Math.max(a.y + a.h, b.y + b.h)))
              return null;
            const flow = isFlowLink(a, b),
              arrow = l.arrow || flow;
            // Zincir bağları her zaman referans → karar → test yönünde çizilir
            const back = flow && ((a.type === 'decision' && b.type !== 'test') || a.type === 'test');
            const { d, mid } = back ? linkGeom(b, a, arrow) : linkGeom(a, b, arrow);
            return (
              <g key={l.id}>
                <path
                  className={cn(
                    'bd-ln',
                    isFlowLink(a, b) && 'is-flow',
                    selLink === l.id && 'is-sel',
                    l.dashed && 'is-dash',
                    (store.isDim(a) || store.isDim(b)) && 'is-dim',
                  )}
                  d={d}
                  markerEnd={arrow ? 'url(#bd-arrow)' : undefined}
                />
                {l.label && (
                  <text className="bd-ln-label" x={mid[0]} y={mid[1]} dy="0.35em" textAnchor="middle">
                    {l.label}
                  </text>
                )}
                {!readOnly && <path className="bd-hit" data-link={l.id} d={d} />}
              </g>
            );
          })}
          {tmpLink && <path className="bd-ln is-tmp" d={pathD(tmpLink[0], tmpLink[1])} />}
        </svg>
        {ink && (
          <svg className="bd-links" aria-hidden>
            <path d={strokePath(ink, store.pen.size)} fill={store.pen.color} />
          </svg>
        )}
        {frames.map(render)}
        {others.map(render)}
      </div>
      {marquee && <div className="bd-marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} />}
    </div>
  );
}
