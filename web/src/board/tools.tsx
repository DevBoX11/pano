import { Fragment, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { toJpeg, toPng } from 'html-to-image';
import { closePdfTab, openPdfTab, savePdf } from '@/lib/pdf';
import {
  AlignBottom,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignLeft,
  AlignRight,
  AlignTop,
  ArrowsHorizontal,
  ArrowsVertical,
  FrameCorners,
} from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tip } from '@/components/ui/menu';
import { Kbd } from '@/components/ui/misc';
import { FAR_MIN_CARDS, FAR_ZOOM, bounds, categoryOf, chainOf, listDecisions, PEN_COLORS, PRIORITIES, RESULTS, statusOf } from './model';
import { useBoard, type BoardStore } from './store';

/** Birden fazla kart seçiliyken üstte çıkan hizalama çubuğu. */
export function AlignBar({ store }: { store: BoardStore }) {
  useBoard(store);
  if (store.readOnly || store.sel.size < 2) return null;
  const items: [Parameters<BoardStore['align']>[0], React.ElementType, string][] = [
    ['left', AlignLeft, 'Sola hizala'],
    ['hcenter', AlignCenterHorizontal, 'Yatayda ortala'],
    ['right', AlignRight, 'Sağa hizala'],
    ['top', AlignTop, 'Üste hizala'],
    ['vcenter', AlignCenterVertical, 'Dikeyde ortala'],
    ['bottom', AlignBottom, 'Alta hizala'],
    ['hspace', ArrowsHorizontal, 'Yatay aralıkları eşitle'],
    ['vspace', ArrowsVertical, 'Dikey aralıkları eşitle'],
  ];
  return (
    <div
      data-ui
      className="lg pointer-events-auto absolute left-1/2 top-[128px] z-10 flex h-11 -translate-x-1/2 items-center gap-0.5 rounded-full px-1.5 animate-pop-in lg:top-[60px]"
    >
      <span className="px-2.5 text-[12.5px] font-medium text-muted-foreground">{store.sel.size} kart</span>
      {items.map(([k, I, label], i) => (
        <span key={k} className="flex items-center">
          {(i === 3 || i === 6) && <span className="mx-1 h-5 w-px bg-foreground/10" />}
          <Tip label={label}>
            <Button variant="ghost" size="icon-sm" aria-label={label} onClick={() => store.align(k)}>
              <I />
            </Button>
          </Tip>
        </span>
      ))}
      <span className="mx-1 h-5 w-px bg-foreground/10" />
      <Tip label="Çerçeve içine al">
        <Button variant="ghost" size="icon-sm" aria-label="Çerçeve içine al" onClick={() => store.addFrame()}>
          <FrameCorners />
        </Button>
      </Tip>
    </div>
  );
}

/** Kalem rengi seçici (kalem açıkken dock'un üstünde). */
export function PenBar({ store }: { store: BoardStore }) {
  useBoard(store);
  if (store.tool !== 'pen') return null;
  return (
    <div
      data-ui
      className="lg pointer-events-auto absolute bottom-[148px] left-1/2 z-10 flex h-11 -translate-x-1/2 items-center gap-1.5 rounded-full px-2.5 animate-pop-in lg:bottom-[60px]"
    >
      {PEN_COLORS.map(c => (
        <button
          key={c}
          type="button"
          aria-label={`Kalem rengi ${c}`}
          onClick={() => store.setPenColor(c)}
          className={cn(
            'size-7 rounded-full transition-transform active:scale-90',
            store.pen.color === c && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
          )}
          style={{ background: c }}
        />
      ))}
      <span className="mx-1 h-5 w-px bg-foreground/10" />
      <span className="pr-1 text-[12px] text-muted-foreground">Çizmek için sürükle · Esc: bitir</span>
    </div>
  );
}

/** Bağ etiketini yerinde yazma kutusu. */
export function LinkLabelEditor({ store, at, onClose }: { store: BoardStore; at: { id: string; x: number; y: number } | null; onClose: () => void }) {
  const [v, setV] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (at) {
      setV(store.data.links.find(l => l.id === at.id)?.label || '');
      setTimeout(() => ref.current?.select(), 20);
    }
  }, [at, store]);
  if (!at) return null;
  const done = (save: boolean) => {
    if (save) store.setLink(at.id, { label: v.trim().slice(0, 40) || undefined });
    onClose();
  };
  return (
    <div
      data-ui
      className="lg lg-thick fixed z-50 flex items-center gap-1.5 rounded-full p-1.5 animate-pop-in"
      style={{ left: Math.max(8, Math.min(at.x - 130, innerWidth - 270)), top: Math.max(8, at.y - 26) }}
    >
      <Input
        ref={ref}
        value={v}
        maxLength={40}
        placeholder="Bağ etiketi (ör. açar, gerektirir)"
        className="h-9 w-[200px] rounded-full"
        onChange={e => setV(e.target.value)}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Enter') done(true);
          if (e.key === 'Escape') done(false);
        }}
        onBlur={() => done(true)}
      />
    </div>
  );
}

/**
 * Panonun tamamının resmi. Ekran dışındaki kartlar normalde çizilmez; resim için hepsi bir anlığına çizilir.
 * jpeg: PDF için daha küçük dosya. maxSide: resmin uzun kenarı (piksel).
 */
async function renderBoard(store: BoardStore, world: HTMLElement, o: { jpeg?: boolean; maxSide?: number } = {}) {
  const b = bounds(store.cards),
    pad = 48,
    W = b.w + pad * 2,
    H = b.h + pad * 2;
  const scale = Math.min(2, (o.maxSide ?? 6000) / Math.max(W, H));
  const bg = getComputedStyle(document.body).backgroundColor || '#f5f5f7';
  store.renderAll = true;
  store.emit();
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  world.classList.remove('is-far');
  // SVG çizgilerinin stilleri resme taşınmaz; hesaplanmış değerler geçici olarak doğrudan öğelere yazılır
  const svgNodes = [...world.querySelectorAll<SVGElement>('svg path, svg text')];
  const saved = svgNodes.map(n => n.getAttribute('style'));
  for (const n of svgNodes) {
    const cs = getComputedStyle(n);
    n.setAttribute(
      'style',
      [
        'fill',
        'stroke',
        'stroke-width',
        'stroke-dasharray',
        'stroke-linecap',
        'stroke-linejoin',
        'opacity',
        'paint-order',
        'font-size',
        'font-weight',
        'font-family',
      ]
        .map(k => `${k}:${cs.getPropertyValue(k)}`)
        .join(';'),
    );
  }
  try {
    const opts = {
      width: W,
      height: H,
      pixelRatio: scale,
      backgroundColor: bg,
      skipFonts: true,
      cacheBust: false,
      quality: 0.9,
      style: { transform: `translate(${pad - b.x1}px, ${pad - b.y1}px) scale(1)`, transformOrigin: '0 0' },
      filter: (n: HTMLElement) =>
        !(n instanceof HTMLElement && (n.classList.contains('bd-port') || n.classList.contains('bd-resize') || n.classList.contains('bd-hit'))),
      imagePlaceholder: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
    };
    const url = o.jpeg ? await toJpeg(world, opts) : await toPng(world, opts);
    return { url, w: W, h: H };
  } finally {
    store.renderAll = false;
    store.emit();
    world.classList.toggle('is-far', store.view.z < FAR_ZOOM && store.data.cards.length > FAR_MIN_CARDS);
    svgNodes.forEach((n, i) => {
      const v = saved[i];
      if (v === null) n.removeAttribute('style');
      else n.setAttribute('style', v);
    });
  }
}
const fileName = (store: BoardStore) => (store.boardName || 'pano').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'pano';

/** Panonun tamamını PNG resmi olarak indirir (sunum ve paylaşım için). */
export async function exportPng(store: BoardStore, world: HTMLElement | null) {
  if (!world || !store.cards.length) {
    toast('Panoda dışa aktarılacak kart yok.');
    return;
  }
  const id = toast.loading('Resim hazırlanıyor…');
  try {
    const { url } = await renderBoard(store, world);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName(store)}.png`;
    document.body.append(a);
    a.click();
    a.remove();
    toast.success('Pano resim olarak indirildi.', { id });
  } catch {
    toast.error('Resim oluşturulamadı. Çok büyük görseller varsa biraz uzaklaşıp tekrar dene.', { id });
  }
}

/** Panoyu PDF olarak indirir: ilk sayfada panonun resmi, varsa ardından kararlar tablosu. */
export async function exportPdf(store: BoardStore, world: HTMLElement | null, by?: string) {
  if (!world || !store.cards.length) {
    toast('Panoda dışa aktarılacak kart yok.');
    return;
  }
  openPdfTab(); // tıklama anında: açılır pencere engeline takılmasın
  const id = toast.loading('PDF hazırlanıyor…');
  try {
    const img = await renderBoard(store, world, { jpeg: true, maxSide: 3600 });
    const decisions = listDecisions(store.data);
    const name = store.boardName || 'Pano';
    await savePdf(fileName(store), { title: name, by, landscape: true }, w => {
      w.title(
        name,
        `${store.cards.length} kart · ${store.data.links.length} bağ${decisions.length ? ` · ${decisions.length} karar` : ''} · ${new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}`,
      );
      w.image(img.url, img.w, img.h, w.bottom - w.y - 2);
      if (decisions.length) {
        w.newPage();
        w.heading('Kararlar', 1);
        w.table({
          head: ['Karar', 'Durum', 'Kategori', 'Öncelik', 'Dayanak', 'Son test', 'Gerekçe'],
          widths: [60, 24, 30, 18, 20, 26, 'auto'],
          size: 8.5,
          body: decisions.map(c => {
            const ch = chainOf(store.data, c.id);
            const last = [...ch.tests].sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0))[0];
            return [
              c.text || 'Adsız karar',
              statusOf(c.status)?.[1] || '',
              categoryOf(c.cat)?.[1] || '',
              PRIORITIES.find(p => p[0] === c.priority)?.[1] || '',
              `${ch.refs.length} referans`,
              last ? `${RESULTS.find(r => r[0] === (last.result || 'pending'))?.[1]}${ch.tests.length > 1 ? ` (${ch.tests.length} test)` : ''}` : 'Test yok',
              [c.desc, c.notes].filter(Boolean).join('\n'),
            ];
          }),
        });
      }
    });
    toast.success('Pano PDF olarak indirildi ve yeni sekmede açıldı.', { id });
  } catch (e) {
    console.error(e);
    closePdfTab();
    toast.error('PDF oluşturulamadı. Çok büyük görseller varsa biraz uzaklaşıp tekrar dene.', { id });
  }
}

const SHORTCUTS: [string, string][] = [
  ['Boş alanda sürükle', 'Seçim kutusu'],
  ['Boşluk + sürükle / orta tuş', 'Kaydır'],
  ['Tekerlek / iki parmak', 'Kaydır'],
  ['Ctrl + tekerlek / kıstır', 'Yakınlaştır'],
  ['Çift tıkla (boş alan)', 'Not ekle'],
  ['Çift tıkla (bağ)', 'Bağa etiket yaz'],
  ['Tab', 'Sıradaki kart: referans → karar → test, kategori → alt başlık'],
  ['1 – 6 / 0', 'Seçili kartlara durum ver / kaldır'],
  ['N / D / T', 'Not / karar / test sonucu ekle'],
  ['P', 'Kalem'],
  ['V / Esc', 'Seçme aracı'],
  ['E', 'Seçili kartı düzenle'],
  ['Enter', 'Yazıyı düzenle / panoyu aç'],
  ['Ctrl C / X / V', 'Kopyala / kes / yapıştır'],
  ['Ctrl D', 'Kopyasını oluştur'],
  ['Ctrl Z / Ctrl Shift Z', 'Geri al / yinele'],
  ['Ctrl A', 'Tümünü seç'],
  ['Ctrl F', 'Ara'],
  ['Delete', 'Sil'],
  ['Alt + sürükle', 'Izgarayı geçici kapat'],
  ['?', 'Bu liste'],
];
export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent side="center" title="Klavye ve fare kısayolları">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[13px]">
          {SHORTCUTS.map(([k, v]) => (
            <Fragment key={k}>
              <dt>
                <Kbd>{k}</Kbd>
              </dt>
              <dd className="text-muted-foreground">{v}</dd>
            </Fragment>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
