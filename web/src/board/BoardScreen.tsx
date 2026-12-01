import { Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppCtx } from '@/lib/app';
import { toast } from 'sonner';
import {
  ArrowArcLeft,
  ArrowArcRight,
  ArrowsOut,
  CaretDown,
  CaretRight,
  DotsThree,
  ChartBar,
  CheckSquare,
  ClockCounterClockwise,
  Cube,
  Cursor,
  DownloadSimple,
  FilePdf,
  Export,
  FolderSimple,
  FrameCorners,
  FunnelSimple,
  GridFour,
  Image as ImageIcon,
  Keyboard,
  LinkSimple,
  MagnifyingGlass,
  MapTrifold,
  Minus,
  Note,
  ListBullets,
  PaintBucket,
  Gavel,
  Flask,
  VideoCamera,
  Columns,
  Palette,
  PencilSimple,
  SquaresFour,
  Plus,
  ShareNetwork,
  Sparkle,
  TextT,
  Trash,
  TreeStructure,
  TreeView,
} from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Popover, PopoverContent, PopoverTrigger, Tip } from '@/components/ui/menu';
import { Kbd } from '@/components/ui/misc';
import { useMotionPrefs } from '@/lib/motion';
import { Canvas, type CanvasEvents } from './Canvas';
import { ContextMenu, type MenuEntry, type MenuState } from './ContextMenu';
import { imageSrc } from './images';
import { Inspector } from './Inspector';
import { Minimap } from './Minimap';
import { STATUSES, type Card } from './model';
import { CompareView, DecisionsPanel } from './decisions';
import { AiPanel, ExportPanel, FilterPanel, HistoryPanel, SearchPanel, SharePanel } from './panels';
import { AlignBar, exportPdf, exportPng, LinkLabelEditor, PenBar, ShortcutsDialog } from './tools';
import { BoardStore, ROOT_BOARD, useBoard, useBoardView } from './store';
import { TEMPLATES, TRAP } from './templates';
import { linkState, openTask, setFrameProgress, setTaskBoard } from './taskLinks';
import { TaskFromCards } from './TaskFromCards';
import { insideFrame } from './model';
import { lastWeek, type Board as TaskBoard } from '@/lib/tasks';
import { loadTasks, mutateTasks } from '@/tasks/ops';
import { fmtMins } from '@/tasks/TaskDialog';
import { ListChecks, Scissors, Layout as PhTemplate } from '@phosphor-icons/react';

const SAVE_LABEL = { saved: 'Kaydedildi', pending: 'Kaydediliyor…', saving: 'Kaydediliyor…', error: 'Kaydedilemedi' } as const;

type Panel = 'history' | 'share' | 'export' | 'ai' | 'decisions' | null;

/** Adres çubuğundaki alt pano: #/pano/12 */
const hashBoard = () => {
  const m = location.hash.match(/^#\/pano\/([A-Za-z0-9]+)$/);
  return m ? (/^\d+$/.test(m[1]) ? +m[1] : m[1]) : ROOT_BOARD;
};

/**
 * Pano ekranı: tuval, araç çubukları, düzenleme paneli, menüler.
 * Paylaşım bağlantısıyla açıldığında (share) ve görüntüleyici hesaplarda salt okunurdur.
 */
export function BoardScreen({ readOnly, share = '' }: { readOnly: boolean; share?: string }) {
  const me = useContext(AppCtx)?.me; // paylaşım bağlantısında yoktur
  const { evo } = useMotionPrefs();
  const store = useMemo(() => new BoardStore(readOnly || !!share, share), [readOnly, share]);
  useBoard(store);
  const [menu, setMenu] = useState<MenuState>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [search, setSearch] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [linkEdit, setLinkEdit] = useState<{ id: string; x: number; y: number } | null>(null);
  const [keys, setKeys] = useState(false);
  const [compare, setCompare] = useState<string[] | null>(null);
  const [taskFrom, setTaskFrom] = useState<string[] | null>(null);
  const [tasks, setTasks] = useState<TaskBoard | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const fileAt = useRef<[number, number] | undefined>(undefined);
  const colorInput = useRef<HTMLInputElement>(null);
  const colorFor = useRef<string | null>(null);
  const ro = store.readOnly;

  useEffect(() => {
    const id = hashBoard();
    store.onBoardChange = bid => {
      try {
        history.replaceState(
          null,
          '',
          share ? location.search + (bid === store.crumbs[0].id ? '' : `#/pano/${bid}`) : bid === ROOT_BOARD ? '#/pano' : `#/pano/${bid}`,
        );
      } catch {
        /* yok */
      }
    };
    store.start(
      id,
      id !== ROOT_BOARD && !share
        ? [
            { id: ROOT_BOARD, name: 'Ana pano' },
            { id, name: '' },
          ]
        : undefined,
    );
    const stop = store.startPolling();
    const leave = (e: BeforeUnloadEvent) => {
      if (store.unsaved) {
        store.save();
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', leave);
    return () => {
      stop();
      window.removeEventListener('beforeunload', leave);
      store.save();
    };
  }, [store, share]);

  /* ---------- görev bağı ---------- */
  const refreshTasks = useCallback(() => {
    if (share || !me) return;
    loadTasks()
      .then(b => {
        setTasks(b);
        setTaskBoard(b);
      })
      .catch(() => {});
  }, [share, me]);
  useEffect(() => {
    refreshTasks();
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshTasks();
    }, 30000);
    window.addEventListener('moganbox-tasks-changed', refreshTasks);
    document.addEventListener('visibilitychange', refreshTasks);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('moganbox-tasks-changed', refreshTasks);
      document.removeEventListener('visibilitychange', refreshTasks);
      setTaskBoard(null);
    };
  }, [refreshTasks]);
  // Çerçeve ilerlemesi: içindeki görevli kartlardan bitenler (kesilen / sonraya atılanlar sayılmaz)
  useEffect(() => {
    const m = new Map<string, { d: number; n: number }>();
    if (tasks)
      for (const f of store.cards.filter(c => c.type === 'frame')) {
        let d = 0,
          n = 0;
        for (const k of store.cards) {
          if (!k.task || k.type === 'frame' || !insideFrame(k, f)) continue;
          const s = linkState(k.task);
          if (!s || s.state === 'cut' || s.state === 'later') continue;
          n++;
          if (s.state === 'done') d++;
        }
        if (n) m.set(f.id, { d, n });
      }
    setFrameProgress(m);
  }, [store.version, tasks]); // eslint-disable-line
  // Görevden "Panoda göster": pano yüklenince o karta git
  useEffect(() => {
    if (store.loading) return;
    let id: string | null = null;
    try {
      id = sessionStorage.getItem('moganbox-focus-card');
    } catch {
      /* yok */
    }
    if (id && store.card(id)) {
      try {
        sessionStorage.removeItem('moganbox-focus-card');
      } catch {
        /* yok */
      }
      window.setTimeout(() => store.focusCard(id!), 120);
    }
  }, [store.loading, store.version]); // eslint-disable-line
  const linkable = (c: Card) => !['frame', 'draw', 'board'].includes(c.type);
  const frameOf = (c: Card) => store.cards.find(f => f.type === 'frame' && f.id !== c.id && insideFrame(c, f) && (f.text || '').trim() === TRAP);
  const cutTask = (taskId: string) =>
    mutateTasks(b => {
      const t = b.tasks.find(x => x.id === taskId);
      if (t) {
        t.scope = 'cut';
        t.scopeNote = 'Etki/efor matrisinde zaman tuzağı';
        delete t.today;
      }
    })
      .then(() => {
        toast.success('Görev kesildi. Görevler → Kapsam bölümünden geri alabilirsin.');
        refreshTasks();
      })
      .catch(e => toast.error(e.message));
  const unlinkTask = (c: Card) => store.edit(c.id, { task: undefined }, `unlink:${c.id}`);
  const templateItems = (): MenuEntry[] => [
    { head: 'Şablonlar' },
    ...TEMPLATES.map(([id, name]) => ({
      label: name,
      icon: PhTemplate,
      run: () => {
        const lw = id === 'retro' && tasks ? lastWeek(tasks) : null;
        store.addTemplate(id, lw ? { week: { count: lw.count, pts: lw.pts, min: lw.min ? fmtMins(lw.min) : '—', top: lw.top } } : {});
      },
    })),
  ];

  /* ---------- menüler ---------- */
  const pickImages = (at?: [number, number]) => {
    fileAt.current = at;
    file.current?.click();
  };
  const copyHex = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      toast.success(`${hex} kopyalandı.`);
    } catch {
      toast.error('Kopyalanamadı.');
    }
  };
  const openCard = useCallback(
    (c: Card, target?: HTMLElement) => {
      if (c.type === 'board') store.openBoard(c.boardId, c.text);
      else if (c.type === 'image' && c.src) setLightbox(imageSrc(c.src, store.share));
      else if (c.type === 'link' && ro) {
        if (c.url) window.open(c.url, '_blank', 'noopener');
      } else if (ro) return;
      else if (c.type === 'title' || c.type === 'note') store.startEditing(c.id);
      else if (c.type === 'color' && target?.classList.contains('bd-hex')) store.startEditing(c.id);
      else if (c.type === 'frame' && target?.classList.contains('bd-frame-title')) store.startEditing(c.id);
      else store.openInspector(c.id);
    },
    [store, ro],
  );

  const addItems = (pos?: [number, number]): MenuEntry[] => {
    const at = (fn: () => void) => () => (pos ? store.at(pos, fn) : fn());
    return [
      { label: 'Dal', icon: TextT, run: at(() => store.addTitle()) },
      { label: 'Not', icon: Note, run: at(() => store.addNote(pos)) },
      { label: 'Görsel…', icon: ImageIcon, run: () => pickImages(pos) },
      { label: 'Renk', icon: PaintBucket, run: at(() => store.addColor()) },
      { label: 'Renk paleti', icon: Palette, run: at(() => store.addPalette()) },
      { label: 'Başlangıç paletleri (8 renk)', icon: Palette, run: at(() => store.addStarterPalettes()) },
      { label: 'Yaratık', icon: Cube, run: at(() => store.addCreature()) },
      { label: 'Yapılacaklar listesi', icon: CheckSquare, run: at(() => store.addTodo()) },
      { label: 'Bağlantı', icon: LinkSimple, run: at(() => store.addLink('', pos)) },
      { label: 'Grafik', icon: ChartBar, run: at(() => store.addChart()) },
      { label: 'Kalemle çiz', icon: PencilSimple, key: 'P', run: () => store.setTool('pen') },
      '-',
      { label: 'Kategori', icon: SquaresFour, run: at(() => store.addCategory()) },
      { label: 'Alt başlık', icon: ListBullets, run: at(() => store.addSub()) },
      { label: 'Karar', icon: Gavel, run: at(() => store.addDecision()) },
      { label: 'Test sonucu', icon: Flask, run: at(() => store.addTest()) },
      { label: 'Kamera ve ölçek bölümü', icon: VideoCamera, run: at(() => store.addCameraSection()) },
      { label: 'Game Design Hub şablonu (yeni pano)', icon: TreeStructure, run: at(() => store.addHubBoard()) },
      '-',
      { label: 'Pano (içine girilebilen)', icon: FolderSimple, run: at(() => store.addBoard()) },
      { label: store.sel.size > 1 ? 'Çerçeve (seçilenleri sarar)' : 'Çerçeve', icon: FrameCorners, run: at(() => store.addFrame()) },
      '-',
      ...templateItems(),
    ];
  };

  const selImages = () => [...store.sel].filter(id => store.card(id)?.type === 'image' || (store.card(id)?.type === 'test' && !!store.card(id)?.src));
  const fromRef = (c: Card) => ({
    label: 'Bu referanstan karar oluştur',
    icon: Gavel,
    run: () => {
      store.select([c.id]);
      store.addDecision(c.title || (c.type === 'note' ? '' : c.text) ? `Karar: ${c.title || c.text}`.slice(0, 80) : undefined);
    },
  });
  const onContext: CanvasEvents['onContext'] = (x, y, t) => {
    const c = store.card(t.card);
    if (ro) {
      setMenu({
        x,
        y,
        items: [
          c?.type === 'board' && { label: 'Panoyu aç', run: () => openCard(c) },
          c?.type === 'image' && { label: 'Görseli büyüt', run: () => openCard(c) },
          c?.type === 'link' && !!c.url && { label: 'Bağlantıyı aç', run: () => window.open(c.url, '_blank', 'noopener') },
          c?.type === 'color' && { label: 'HEX kodunu kopyala', run: () => copyHex(c.color || '') },
          { label: 'Tümünü göster', run: () => store.fit() },
          { label: 'Ara', key: 'Ctrl F', run: () => setSearch(true) },
        ],
      });
      return;
    }
    if (t.link && !c) {
      const l = store.data.links.find(k => k.id === t.link);
      if (!l) return;
      store.selectLink(l.id);
      setMenu({
        x,
        y,
        items: [
          { label: l.label ? 'Etiketi düzenle' : 'Etiket yaz', run: () => setLinkEdit({ id: l.id, x, y }) },
          { label: l.arrow ? 'Ok ucunu kaldır' : 'Ok ucu ekle', run: () => store.setLink(l.id, { arrow: !l.arrow || undefined }) },
          { label: l.dashed ? 'Düz çizgi yap' : 'Kesik çizgi yap', run: () => store.setLink(l.id, { dashed: !l.dashed || undefined }) },
          { label: 'Yönünü çevir', run: () => store.setLink(l.id, { from: l.to, to: l.from }) },
          '-',
          { label: 'Bağı sil', key: 'Del', danger: true, icon: Trash, run: () => store.removeSelected() },
        ],
      });
      return;
    }
    if (!c) {
      const pos = store.toWorld(x, y);
      setMenu({
        x,
        y,
        items: [
          { head: 'Buraya ekle' },
          ...addItems(pos),
          '-',
          { label: 'Yapay zekâ: yaratık fikri', icon: Sparkle, run: () => store.aiCreature('', pos) },
          '-',
          {
            label: 'Yapıştır',
            key: 'Ctrl V',
            run: () => {
              if (!store.pasteCards()) toast('Kopyalanmış kart yok.');
            },
          },
          { label: 'Tümünü göster', run: () => store.fit() },
          { label: 'Tümünü seç', key: 'Ctrl A', disabled: !store.cards.length, run: () => store.selectAll() },
          { label: 'Resim olarak indir (PNG)', icon: DownloadSimple, run: () => exportPng(store, root.current?.querySelector('.bd-world') as HTMLElement) },
          { label: 'PDF olarak indir', icon: FilePdf, run: () => exportPdf(store, root.current?.querySelector('.bd-world') as HTMLElement, me?.user) },
          { label: "Paleti Unity'ye aktar", run: () => setPanel('export') },
        ],
      });
      return;
    }
    if (!store.sel.has(c.id)) store.select([c.id]);
    if (store.sel.size > 1) {
      setMenu({
        x,
        y,
        items: [
          { head: `${store.sel.size} kart seçili` },
          ...(selImages().length >= 2
            ? [{ label: `Yan yana karşılaştır (${Math.min(4, selImages().length)})`, icon: Columns, run: () => setCompare(selImages().slice(0, 4)) }]
            : []),
          { label: 'Kopyala', key: 'Ctrl C', run: () => store.copySelection() },
          { label: 'Kopyalarını oluştur', key: 'Ctrl D', run: () => store.duplicateSelected() },
          { label: 'Çerçeve içine al', icon: FrameCorners, run: () => store.addFrame() },
          !share &&
            !!me && {
              label: `Görev oluştur (${
                [...store.sel].filter(id => {
                  const k = store.card(id);
                  return k && linkable(k) && !k.task;
                }).length
              })`,
              icon: ListChecks,
              disabled: ![...store.sel].some(id => {
                const k = store.card(id);
                return k && linkable(k) && !k.task;
              }),
              run: () =>
                setTaskFrom(
                  [...store.sel].filter(id => {
                    const k = store.card(id);
                    return k && linkable(k) && !k.task;
                  }),
                ),
            },
          { head: 'Durum ver' },
          ...STATUSES.map(([id, name], i) => ({ label: name, key: String(i + 1), run: () => store.setStatusFor([...store.sel], id) })),
          { label: 'Durumu kaldır', key: '0', run: () => store.setStatusFor([...store.sel], undefined) },
          '-',
          { label: 'Sola hizala', run: () => store.align('left') },
          { label: 'Üste hizala', run: () => store.align('top') },
          { label: 'Seçimi kaldır', key: 'Esc', run: () => store.clearSelection() },
          '-',
          { label: `${store.sel.size} kartı sil`, key: 'Del', danger: true, icon: Trash, run: () => store.removeSelected() },
        ],
      });
      return;
    }
    const linked = store.data.links.filter(l => l.from === c.id || l.to === c.id).length;
    const byType: Partial<Record<Card['type'], MenuEntry[]>> = {
      board: [{ label: 'Panoyu aç', key: 'Enter', run: () => openCard(c) }],
      frame: [
        { label: 'Başlığı düzenle', key: 'Enter', run: () => store.startEditing(c.id) },
        { label: 'İçindekileri seç', run: () => store.selectFrameContents(c.id) },
        ...(!share && me
          ? [
              (() => {
                const inside = store.cards.filter(k => k.id !== c.id && linkable(k) && !k.task && insideFrame(k, c)).map(k => k.id);
                return { label: `İçindekileri göreve çevir (${inside.length})`, icon: ListChecks, disabled: !inside.length, run: () => setTaskFrom(inside) };
              })(),
            ]
          : []),
      ],
      title: [{ label: 'Metni düzenle', key: 'Enter', run: () => store.startEditing(c.id) }],
      note: [{ label: 'Metni düzenle', key: 'Enter', run: () => store.startEditing(c.id) }, fromRef(c)],
      category: [
        { label: 'Başlığı düzenle', key: 'Enter', run: () => store.startEditing(c.id) },
        {
          label: 'Alt başlık ekle',
          run: () => {
            store.select([c.id]);
            store.addSub();
          },
        },
      ],
      sub: [
        { label: 'Başlığı düzenle', key: 'Enter', run: () => store.startEditing(c.id) },
        {
          label: 'Alt başlık ekle',
          run: () => {
            store.select([c.id]);
            store.addSub();
          },
        },
      ],
      color: [{ label: 'Rengi değiştir', run: () => pickColor(c.id) }, { label: 'HEX kodunu kopyala', run: () => copyHex(c.color || '') }, fromRef(c)],
      palette: [{ label: 'Renkleri düzenle', key: 'E', run: () => store.openInspector(c.id) }, fromRef(c)],
      image: [{ label: 'Paleti çıkar', run: () => store.paletteFromImage(c.id, 5) }, { label: 'Görseli büyüt', run: () => openCard(c) }, fromRef(c)],
      link: [
        { label: 'Bağlantıyı aç', disabled: !c.url, run: () => window.open(c.url, '_blank', 'noopener') },
        { label: 'Önizlemeyi yenile', disabled: !c.url, run: () => store.fillLink(c.id, c.url!) },
        fromRef(c),
      ],
      decision: [
        {
          label: 'Test kaydı ekle',
          icon: Flask,
          run: () => {
            store.select([c.id]);
            store.addTest();
          },
        },
        { label: 'Tüm kararlar', icon: Gavel, run: () => setPanel('decisions') },
      ],
      test: [{ label: 'Ekran görüntüsünü büyüt', disabled: !c.src, run: () => c.src && setLightbox(imageSrc(c.src, store.share)) }],
    };
    const ls = c.task ? linkState(c.task) : undefined;
    const taskItems: MenuEntry[] =
      share || !me || !linkable(c)
        ? []
        : c.task
          ? [
              {
                label: ls ? `Görevi aç (${ls.title.slice(0, 28)}${ls.title.length > 28 ? '…' : ''})` : 'Görevi aç',
                icon: ListChecks,
                disabled: !ls,
                run: () => openTask(c.task!),
              },
              !!ls &&
                ls.state !== 'cut' &&
                !!frameOf(c) && { label: 'Zaman tuzağında: kapsamdan kes', icon: Scissors, danger: true, run: () => cutTask(c.task!) },
              { label: 'Görev bağını kaldır', run: () => unlinkTask(c) },
            ]
          : [{ label: 'Görev oluştur', icon: ListChecks, run: () => setTaskFrom([c.id]) }];
    setMenu({
      x,
      y,
      items: [
        { label: 'Düzenle', key: 'E', run: () => store.openInspector(c.id) },
        ...(byType[c.type] || []),
        ...(taskItems.length ? ['-' as const, ...taskItems] : []),
        '-',
        c.type === 'image'
          ? { label: 'Yapay zekâ: etiketle ve anlat', icon: Sparkle, run: () => store.aiTagImage(c.id) }
          : { label: 'Yapay zekâ: buna fikir üret', icon: Sparkle, run: () => store.aiIdeas(c.id, 5) },
        store.childCount(c.id) > 0 && { label: c.collapsed ? `Dalı aç (${store.childCount(c.id)} kart)` : 'Dalı katla', run: () => store.toggleCollapse(c.id) },
        linked > 0 && { label: 'Dalı düzenle (otomatik yerleşim)', icon: TreeView, run: () => store.autoLayout(c.id) },
        {
          label: 'Buna bağlı dal ekle',
          run: () => {
            store.select([c.id]);
            store.addTitle();
          },
        },
        {
          label: 'Buna bağlı not ekle',
          run: () => {
            store.select([c.id]);
            store.addNote();
          },
        },
        { label: 'Kopyala', key: 'Ctrl C', run: () => store.copySelection() },
        { label: 'Kopyasını oluştur', key: 'Ctrl D', run: () => store.duplicateSelected() },
        {
          label: 'Öne getir',
          run: () => {
            store.bringToFront(c.id);
            store.emit();
            store.commit();
          },
        },
        !!linked && { label: `Bağlantılarını kaldır (${linked})`, run: () => store.unlink(c.id) },
        '-',
        { label: 'Sil', key: 'Del', danger: true, icon: Trash, run: () => store.removeSelected() },
      ],
    });
  };

  const pickColor = (id: string) => {
    const c = store.card(id),
      el = colorInput.current;
    if (!c || !el) return;
    colorFor.current = id;
    el.value = (c.color || '#8FD0E0').toLowerCase();
    try {
      el.showPicker ? el.showPicker() : el.click();
    } catch {
      el.click();
    }
  };
  const events: CanvasEvents = {
    onContext,
    onOpen: openCard,
    onLightbox: setLightbox,
    onColorPick: id => pickColor(id),
    onLinkEdit: (id, x, y) => setLinkEdit({ id, x, y }),
  };

  /* ---------- klavye ve yapıştırma ---------- */
  useEffect(() => {
    const typing = (t: EventTarget | null) => {
      const a = t as HTMLElement | null;
      return !!a && (a.isContentEditable || (/INPUT|TEXTAREA|SELECT/.test(a.tagName) && (a as HTMLInputElement).type !== 'color'));
    };
    const overlay = () => !!document.querySelector('[role=dialog]');
    const key = (e: KeyboardEvent) => {
      if (typing(e.target) || overlay()) return;
      const mod = e.ctrlKey || e.metaKey,
        k = e.key.toLowerCase();
      if (mod && k === 'f') {
        e.preventDefault();
        setSearch(true);
        return;
      }
      if (e.key === '?') {
        setKeys(true);
        return;
      }
      if (e.key === 'Escape') {
        if (store.tool === 'pen') store.setTool('select');
        else if (store.inspect) store.closeInspector();
        else store.clearSelection();
        return;
      }
      const one = store.sel.size === 1 ? store.card([...store.sel][0]) : undefined;
      if (ro) {
        if (e.key === 'Enter' && one?.type === 'board') openCard(one);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !mod) {
        e.preventDefault();
        store.removeSelected();
      } else if (mod && k === 'z') {
        e.preventDefault();
        e.shiftKey ? store.redo() : store.undo();
      } else if (mod && k === 'y') {
        e.preventDefault();
        store.redo();
      } else if (mod && k === 'd') {
        e.preventDefault();
        store.duplicateSelected();
      } else if (mod && (k === 'c' || k === 'x') && store.sel.size) {
        e.preventDefault();
        store.copySelection(k === 'x');
      } else if (!mod && k === 'p') {
        e.preventDefault();
        store.setTool(store.tool === 'pen' ? 'select' : 'pen');
      } else if (!mod && k === 'v') {
        store.setTool('select');
      } else if (mod && k === 'a') {
        e.preventDefault();
        store.selectAll();
      } else if (!mod && k === 'e' && one) {
        e.preventDefault();
        store.openInspector(one.id);
      } else if (e.key === 'Tab' && !mod && one && (document.activeElement === document.body || !!document.activeElement?.closest('.bd-stage'))) {
        e.preventDefault();
        store.addNext();
      } else if (!mod && !e.altKey && /^[0-6]$/.test(e.key) && store.sel.size) {
        e.preventDefault();
        store.setStatusFor([...store.sel], e.key === '0' ? undefined : STATUSES[+e.key - 1][0]);
      } else if (!mod && !e.shiftKey && k === 'n') {
        e.preventDefault();
        store.addNote();
      } else if (!mod && !e.shiftKey && k === 'd') {
        e.preventDefault();
        store.addDecision();
      } else if (!mod && !e.shiftKey && k === 't') {
        e.preventDefault();
        store.addTest();
      } else if (e.key === 'Enter' && one) {
        e.preventDefault();
        if (one.type === 'board') openCard(one);
        else if (['title', 'note', 'color', 'frame', 'category', 'sub'].includes(one.type)) store.startEditing(one.id);
        else store.openInspector(one.id);
      }
    };
    const paste = (e: ClipboardEvent) => {
      if (ro || typing(document.activeElement) || overlay()) return;
      const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
      if (files.length) {
        e.preventDefault();
        store.addImages(files);
        return;
      }
      const text = e.clipboardData?.getData('text/plain')?.trim();
      if (!text) {
        if (store.pasteCards()) e.preventDefault();
        return;
      }
      e.preventDefault();
      if (store.pasteCards(text)) return;
      if (/^https?:\/\/\S+$/i.test(text)) store.addLink(text);
      else store.addNote(undefined, text);
    };
    document.addEventListener('keydown', key);
    document.addEventListener('paste', paste);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('paste', paste);
    };
  }, [store, ro, openCard]);

  const closeMenu = useCallback(() => setMenu(null), []);
  const one = store.sel.size === 1 ? store.card([...store.sel][0]) : undefined;

  return (
    <div ref={root} className="absolute inset-0 overflow-hidden">
      <Canvas store={store} events={events} />
      <AlignBar store={store} />
      <PenBar store={store} />

      {/* Üst sol: pano yolu ve kayıt durumu */}
      <div
        data-ui
        className="pointer-events-none absolute left-3 right-3 top-[76px] z-10 flex items-start justify-between gap-2 sm:left-4 sm:right-4 lg:left-3 lg:right-3 lg:top-2.5"
      >
        <div className="lg pointer-events-auto flex h-10 min-w-0 items-center gap-1 rounded-full pl-1.5 pr-3 lg:h-9 lg:rounded-[10px]">
          {store.crumbs.map((cr, i) => {
            const last = i === store.crumbs.length - 1;
            return (
              <span key={`${cr.id}-${i}`} className="flex min-w-0 items-center gap-1">
                {i > 0 && <CaretRight size={12} className="shrink-0 text-muted-foreground" />}
                <button
                  type="button"
                  disabled={last}
                  aria-current={last ? 'page' : undefined}
                  onClick={() => store.openBoard(cr.id, cr.name, { crumbIndex: i })}
                  className={cn(
                    'truncate rounded-full px-2.5 py-1 text-[13px] transition-colors',
                    last ? 'font-semibold' : 'text-muted-foreground hover:bg-foreground/[.06] hover:text-foreground',
                  )}
                >
                  {cr.name || 'Pano'}
                </button>
              </span>
            );
          })}
          {ro ? (
            <span className="ml-1 shrink-0 rounded-full bg-foreground/[.07] px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Salt okunur</span>
          ) : evo ? (
            // Yeni hâl: nokta kayıt durumunu gösterir; ipucu + ekran okuyucu adı
            <Tip label={`Kayıt durumu: ${SAVE_LABEL[store.status]}`}>
              <span
                role="status"
                aria-label={`Kayıt durumu: ${SAVE_LABEL[store.status]}`}
                className={cn(
                  'ml-1.5 size-2 shrink-0 rounded-full',
                  store.status === 'saved' ? 'bg-success' : store.status === 'error' ? 'bg-destructive' : 'animate-pulse bg-warning',
                )}
              />
            </Tip>
          ) : (
            <span
              title={SAVE_LABEL[store.status]}
              className={cn(
                'ml-1.5 size-2 shrink-0 rounded-full',
                store.status === 'saved' ? 'bg-success' : store.status === 'error' ? 'bg-destructive' : 'animate-pulse bg-warning',
              )}
            />
          )}
        </div>
        {evo ? (
          <EvoTopBar
            store={store}
            ro={ro}
            search={search}
            setSearch={setSearch}
            setPanel={setPanel}
            onKeys={() => setKeys(true)}
            onPng={() => exportPng(store, root.current?.querySelector('.bd-world') as HTMLElement)}
            onPdf={() => exportPdf(store, root.current?.querySelector('.bd-world') as HTMLElement, me?.user)}
          />
        ) : (
          <div className="lg pointer-events-auto flex h-10 shrink-0 items-center gap-0.5 rounded-full px-1 lg:h-9 lg:rounded-[10px]">
            <Popover open={search} onOpenChange={setSearch}>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Ara (Ctrl F)">
                  <MagnifyingGlass />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[380px] p-0">
                <SearchPanel store={store} onDone={() => setSearch(false)} />
              </PopoverContent>
            </Popover>
            <Popover>
              <Tip label="Etikete göre süz">
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label="Etikete göre süz" className="relative">
                    <FunnelSimple />
                    {store.filter.size > 0 && (
                      <span className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">
                        {store.filter.size}
                      </span>
                    )}
                  </Button>
                </PopoverTrigger>
              </Tip>
              <PopoverContent>
                <FilterPanel store={store} />
              </PopoverContent>
            </Popover>
            <Tip label="Kararlar">
              <Button variant="ghost" size="icon-sm" aria-label="Kararlar" onClick={() => setPanel('decisions')}>
                <Gavel />
              </Button>
            </Tip>
            {!ro && (
              <>
                <Tip label="Yapay zekâ">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Yapay zekâ"
                    onClick={() => setPanel('ai')}
                    className={cn(store.aiTask && 'animate-pulse text-primary')}
                  >
                    <Sparkle />
                  </Button>
                </Tip>
                <Tip label="Sürüm geçmişi">
                  <Button variant="ghost" size="icon-sm" aria-label="Sürüm geçmişi" onClick={() => setPanel('history')}>
                    <ClockCounterClockwise />
                  </Button>
                </Tip>
                <Tip label="Paleti Unity'ye aktar">
                  <Button variant="ghost" size="icon-sm" aria-label="Paleti Unity'ye aktar" onClick={() => setPanel('export')}>
                    <Export />
                  </Button>
                </Tip>
                <Tip label="Paylaş">
                  <Button variant="ghost" size="icon-sm" aria-label="Paylaş" onClick={() => setPanel('share')}>
                    <ShareNetwork />
                  </Button>
                </Tip>
              </>
            )}
            <Tip label="Resim olarak indir">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Resim olarak indir"
                onClick={() => exportPng(store, root.current?.querySelector('.bd-world') as HTMLElement)}
              >
                <DownloadSimple />
              </Button>
            </Tip>
            <Tip label="PDF olarak indir">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="PDF olarak indir"
                onClick={() => exportPdf(store, root.current?.querySelector('.bd-world') as HTMLElement, me?.user)}
              >
                <FilePdf />
              </Button>
            </Tip>
            <Tip label="Kısayollar (?)">
              <Button variant="ghost" size="icon-sm" aria-label="Kısayollar" className="hidden lg:inline-flex" onClick={() => setKeys(true)}>
                <Keyboard />
              </Button>
            </Tip>
          </div>
        )}
      </div>

      {/* Alt: ekleme araçları ve geri al */}
      {!ro && evo && <EvoShelf store={store} one={one} onImages={() => pickImages()} onMore={(x, y) => setMenu({ x, y, items: addItems() })} />}
      {!ro && !evo && (
        <div
          data-ui
          className="lg pointer-events-auto absolute bottom-[88px] left-1/2 z-10 flex h-12 -translate-x-1/2 items-center gap-0.5 rounded-full px-1.5 lg:bottom-3 lg:h-10 lg:rounded-[12px]"
        >
          <Tool
            label="Seç (V)"
            icon={Cursor}
            aria-pressed={store.tool === 'select'}
            onClick={() => store.setTool('select')}
            className={cn('hidden sm:inline-flex', store.tool === 'select' && 'bg-primary/15 text-primary')}
          />
          <Tool
            label="Kalem (P)"
            icon={PencilSimple}
            aria-pressed={store.tool === 'pen'}
            onClick={() => store.setTool(store.tool === 'pen' ? 'select' : 'pen')}
            className={cn(store.tool === 'pen' && 'bg-primary/15 text-primary')}
          />
          <span className="mx-1 h-6 w-px bg-foreground/10" />
          <Tool label="Dal" icon={TextT} onClick={() => store.addTitle()} />
          <Tool label="Not" icon={Note} onClick={() => store.addNote()} />
          <Tool label="Görsel" icon={ImageIcon} onClick={() => pickImages()} />
          <Tool label="Renk" icon={PaintBucket} onClick={() => store.addColor()} />
          <Tool label="Yaratık" icon={Cube} onClick={() => store.addCreature()} className="hidden sm:inline-flex" />
          <Tool label="Liste" icon={CheckSquare} onClick={() => store.addTodo()} className="hidden sm:inline-flex" />
          <Tool label="Bağlantı" icon={LinkSimple} onClick={() => store.addLink('')} className="hidden sm:inline-flex" />
          <Tool label="Grafik" icon={ChartBar} onClick={() => store.addChart()} className="hidden md:inline-flex" />
          <Tip label="Daha fazla" side="top">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Daha fazla ekle"
              onClick={e => {
                const r = e.currentTarget.getBoundingClientRect();
                setMenu({ x: r.left, y: r.top - 8, items: addItems() });
              }}
            >
              <Plus weight="bold" />
            </Button>
          </Tip>
          <span className="mx-1 h-6 w-px bg-foreground/10" />
          <Tool label="Geri al (Ctrl Z)" icon={ArrowArcLeft} disabled={!store.canUndo} onClick={() => store.undo()} />
          <Tool label="Yinele (Ctrl Shift Z)" icon={ArrowArcRight} disabled={!store.canRedo} onClick={() => store.redo()} className="hidden sm:inline-flex" />
          <Tool label="Sil (Delete)" icon={Trash} disabled={!store.sel.size && !store.selLink} onClick={() => store.removeSelected()} />
          {one && <Tool label="Düzenle (E)" icon={TreeStructure} onClick={() => store.openInspector(one.id)} />}
        </div>
      )}

      {/* Sağ alt: yakınlaştırma ve küçük harita */}
      <div data-ui className="pointer-events-none absolute bottom-[88px] right-3 z-10 hidden flex-col items-end gap-2 sm:flex lg:bottom-3 lg:right-3">
        {store.map && !store.inspect && (
          <div className="pointer-events-auto">
            <Minimap store={store} />
          </div>
        )}
        <ZoomBar store={store} />
      </div>

      {/* Boş pano */}
      {!store.loading && !store.loadError && !store.cards.length && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center">
          <div className="grid gap-1.5">
            <b className="text-[22px] font-semibold tracking-tight">{ro ? 'Bu pano boş' : 'Panon boş'}</b>
            {!ro && <p className="text-[14px] text-muted-foreground">Aşağıdan bir kart ekle, boş yere çift tıkla ya da görsel sürükle.</p>}
          </div>
        </div>
      )}
      {store.loadError && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center">
          <div className="lg grid max-w-sm gap-3 rounded-[28px] p-6">
            <b>Pano açılamadı</b>
            <p className="text-[13px] text-muted-foreground">{store.loadError}</p>
            <Button onClick={() => store.start(ROOT_BOARD, [{ id: ROOT_BOARD, name: 'Ana pano' }])}>Tekrar dene</Button>
          </div>
        </div>
      )}

      <Inspector store={store} onLightbox={src => setLightbox(imageSrc(src, store.share))} />
      <ContextMenu menu={menu} onClose={closeMenu} />
      <LinkLabelEditor store={store} at={linkEdit} onClose={() => setLinkEdit(null)} />
      <ShortcutsDialog open={keys} onOpenChange={setKeys} />
      <DecisionsPanel store={store} open={panel === 'decisions'} onOpenChange={v => setPanel(v ? 'decisions' : null)} />
      {compare && <CompareView store={store} ids={compare} onClose={() => setCompare(null)} />}
      {!share && <TaskFromCards store={store} ids={taskFrom} tasks={tasks} onClose={() => setTaskFrom(null)} onDone={refreshTasks} />}
      {!ro && (
        <>
          <HistoryPanel store={store} open={panel === 'history'} onOpenChange={v => setPanel(v ? 'history' : null)} />
          <SharePanel store={store} open={panel === 'share'} onOpenChange={v => setPanel(v ? 'share' : null)} />
          <ExportPanel store={store} open={panel === 'export'} onOpenChange={v => setPanel(v ? 'export' : null)} />
          <AiPanel store={store} open={panel === 'ai'} onOpenChange={v => setPanel(v ? 'ai' : null)} />
        </>
      )}
      {lightbox && (
        <button
          type="button"
          aria-label="Kapat"
          className="fixed inset-0 z-50 grid cursor-zoom-out place-items-center bg-black/80 p-6 animate-fade-in"
          onClick={() => setLightbox(null)}
          onKeyDown={e => {
            if (e.key === 'Escape') setLightbox(null);
          }}
          autoFocus
        >
          <img src={lightbox} alt="" className="max-h-full max-w-full rounded-[18px] shadow-2xl" />
        </button>
      )}
      <input
        ref={file}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={e => {
          if (e.target.files) store.addImages(e.target.files, fileAt.current);
          e.target.value = '';
        }}
      />
      <input
        ref={colorInput}
        type="color"
        aria-hidden
        tabIndex={-1}
        className="pointer-events-none fixed left-1/2 top-1/2 size-px opacity-0"
        onInput={e => {
          const id = colorFor.current;
          if (id) store.edit(id, { color: (e.target as HTMLInputElement).value.toUpperCase() }, `color:${id}`);
        }}
        onChange={() => store.endEditSession()}
      />
    </div>
  );
}

/** İpucu metni: ad ve varsa kısayolu (Kbd). */
function tipText(name: string, key?: string) {
  if (!key) return name;
  return (
    <span className="flex items-center gap-1.5">
      {name} <Kbd className="px-1 py-0">{key}</Kbd>
    </span>
  );
}

/** Sağ üst araç çubuğu, yeni tasarım (impeccable eleştirisi #4, ikinci tur "tanı, hatırlama"): sık kullanılan üç eylem
 *  (Ara, Süz, Paylaş) yazılı; Kararlar, yapay zekâ, indirme ve geçmiş "Daha fazla" menüsünde, adları ve kısayollarıyla. */
function EvoTopBar({
  store,
  ro,
  search,
  setSearch,
  setPanel,
  onKeys,
  onPng,
  onPdf,
}: {
  store: BoardStore;
  ro: boolean;
  search: boolean;
  setSearch: (v: boolean) => void;
  setPanel: (p: Panel) => void;
  onKeys: () => void;
  onPng: () => void;
  onPdf: () => void;
}) {
  const sep = <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-foreground/[.12]" />;
  return (
    <div
      role="toolbar"
      aria-label="Pano araçları"
      className="lg pointer-events-auto flex h-10 shrink-0 items-center gap-0.5 rounded-full px-1 lg:h-9 lg:rounded-[10px]"
    >
      <Popover open={search} onOpenChange={setSearch}>
        <Tip label={tipText('Panoda ara', 'Ctrl F')}>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="sm" aria-label="Ara (Ctrl F)">
              <MagnifyingGlass />
              Ara
            </Button>
          </PopoverTrigger>
        </Tip>
        <PopoverContent className="w-[380px] p-0">
          <SearchPanel store={store} onDone={() => setSearch(false)} />
        </PopoverContent>
      </Popover>
      <Popover>
        <Tip label="Etikete göre süz">
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              aria-label={store.filter.size ? `Etikete göre süz, ${store.filter.size} etiket seçili` : 'Etikete göre süz'}
              className={cn(store.filter.size > 0 && 'text-primary')}
            >
              <FunnelSimple weight={store.filter.size ? 'fill' : 'regular'} />
              Süz
              {store.filter.size > 0 && (
                <span className="grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold tabular-nums text-primary-foreground">
                  {store.filter.size}
                </span>
              )}
            </Button>
          </PopoverTrigger>
        </Tip>
        <PopoverContent>
          <FilterPanel store={store} />
        </PopoverContent>
      </Popover>
      {store.aiTask && !ro && (
        <Tip label="Yapay zekâ çalışıyor">
          <Button variant="ghost" size="icon-sm" aria-label="Yapay zekâ" onClick={() => setPanel('ai')} className="animate-pulse text-primary">
            <Sparkle />
          </Button>
        </Tip>
      )}
      {!ro && (
        <>
          {sep}
          <Button variant="ghost" size="sm" onClick={() => setPanel('share')}>
            <ShareNetwork />
            Paylaş
          </Button>
        </>
      )}
      <Menu>
        <Tip label="Daha fazla">
          <MenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Daha fazla">
              <DotsThree weight="bold" />
            </Button>
          </MenuTrigger>
        </Tip>
        <MenuContent className="w-60">
          <MenuItem onSelect={() => setPanel('decisions')}>
            <Gavel />
            Kararlar
          </MenuItem>
          {!ro && (
            <MenuItem onSelect={() => setPanel('ai')}>
              <Sparkle />
              Yapay zekâ
            </MenuItem>
          )}
          <MenuSeparator />
          <MenuItem onSelect={onPng}>
            <DownloadSimple />
            Resim olarak indir
          </MenuItem>
          <MenuItem onSelect={onPdf}>
            <FilePdf />
            PDF olarak indir
          </MenuItem>
          {!ro && (
            <MenuItem onSelect={() => setPanel('export')}>
              <Export />
              Paleti Unity'ye aktar
            </MenuItem>
          )}
          <MenuSeparator />
          {!ro && (
            <MenuItem onSelect={() => setPanel('history')}>
              <ClockCounterClockwise />
              Sürüm geçmişi
            </MenuItem>
          )}
          <MenuItem onSelect={onKeys}>
            <Keyboard />
            Kısayollar
            <span className="ml-auto">
              <Kbd>?</Kbd>
            </span>
          </MenuItem>
        </MenuContent>
      </Menu>
    </div>
  );
}

/** Alt raf, yeni tasarım: Seç / Kalem | Ekle ▾ (kart türleri adı ve kısayoluyla) | Geri al / Yinele | seçime göre Düzenle / Sil. */
function EvoShelf({
  store,
  one,
  onImages,
  onMore,
}: {
  store: BoardStore;
  one: Card | undefined;
  onImages: () => void;
  onMore: (x: number, y: number) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const more = useRef(false);
  const sep = <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-foreground/10 lg:h-5" />;
  const kinds: [string, React.ElementType, () => void, string?][] = [
    ['Dal', TextT, () => store.addTitle()],
    ['Not', Note, () => store.addNote(), 'N'],
    ['Görsel…', ImageIcon, onImages],
    ['Renk', PaintBucket, () => store.addColor()],
    ['Yaratık', Cube, () => store.addCreature()],
    ['Liste', CheckSquare, () => store.addTodo()],
    ['Bağlantı', LinkSimple, () => store.addLink('')],
    ['Grafik', ChartBar, () => store.addChart()],
    ['Karar', Gavel, () => store.addDecision(), 'D'],
    ['Test sonucu', Flask, () => store.addTest(), 'T'],
  ];
  const hasSel = store.sel.size > 0 || !!store.selLink;
  return (
    <div
      data-ui
      role="toolbar"
      aria-label="Ekleme araçları"
      className="lg pointer-events-auto absolute bottom-[88px] left-1/2 z-10 flex h-12 -translate-x-1/2 items-center gap-0.5 rounded-full px-1.5 lg:bottom-3 lg:h-10 lg:rounded-[12px]"
    >
      <EvoTool
        name="Seç"
        kbd="V"
        icon={Cursor}
        aria-pressed={store.tool === 'select'}
        onClick={() => store.setTool('select')}
        className={cn('hidden sm:inline-flex', store.tool === 'select' && 'bg-primary/15 text-primary')}
      />
      <EvoTool
        name="Kalem"
        kbd="P"
        icon={PencilSimple}
        aria-pressed={store.tool === 'pen'}
        onClick={() => store.setTool(store.tool === 'pen' ? 'select' : 'pen')}
        className={cn(store.tool === 'pen' && 'bg-primary/15 text-primary')}
      />
      {sep}
      <Menu>
        <MenuTrigger asChild>
          <Button ref={trigger} variant="ghost" className="h-9 gap-1 px-2.5 text-[13px] lg:h-8 [&_svg]:size-[18px]">
            <Plus weight="bold" />
            Ekle
            <CaretDown weight="bold" className="!size-3 text-muted-foreground" />
          </Button>
        </MenuTrigger>
        <MenuContent
          side="top"
          align="center"
          className="w-60"
          onCloseAutoFocus={e => {
            if (!more.current) return;
            // "Daha fazla…": odağı tetikleyiciye geri vermeden tam ekleme menüsünü aç
            more.current = false;
            e.preventDefault();
            const r = trigger.current?.getBoundingClientRect();
            if (r) onMore(r.left, r.top - 8);
          }}
        >
          {kinds.map(([label, I, run, key], i) => (
            <Fragment key={label}>
              {i === 8 && <MenuSeparator />}
              <MenuItem onSelect={run}>
                <I />
                {label}
                {key && (
                  <span className="ml-auto">
                    <Kbd>{key}</Kbd>
                  </span>
                )}
              </MenuItem>
            </Fragment>
          ))}
          <MenuSeparator />
          <MenuItem onSelect={() => (more.current = true)}>
            <DotsThree weight="bold" />
            Daha fazla…
          </MenuItem>
        </MenuContent>
      </Menu>
      {sep}
      <EvoTool name="Geri al" kbd="Ctrl Z" icon={ArrowArcLeft} disabled={!store.canUndo} onClick={() => store.undo()} />
      <EvoTool name="Yinele" kbd="Ctrl Shift Z" icon={ArrowArcRight} disabled={!store.canRedo} onClick={() => store.redo()} className="hidden sm:inline-flex" />
      {hasSel && (
        <>
          {sep}
          {one && <EvoTool name="Düzenle" kbd="E" icon={TreeStructure} onClick={() => store.openInspector(one.id)} />}
          <EvoTool name="Sil" kbd="Delete" icon={Trash} onClick={() => store.removeSelected()} className="text-destructive hover:text-destructive" />
        </>
      )}
    </div>
  );
}

/** Raf düğmesi (yeni tasarım): ipucunda ad ve kısayol; erişilebilir ad eski düzendeki gibi "Ad (Kısayol)". */
function EvoTool({
  name,
  kbd,
  icon: I,
  className,
  ...props
}: { name: string; kbd?: string; icon: React.ElementType } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <Tip label={tipText(name, kbd)} side="top">
      <Button variant="ghost" size="icon" aria-label={kbd ? `${name} (${kbd})` : name} className={cn('[&_svg]:size-[19px]', className)} {...props}>
        <I />
      </Button>
    </Tip>
  );
}

function Tool({ label, icon: I, className, ...props }: { label: string; icon: React.ElementType } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <Tip label={label} side="top">
      <Button variant="ghost" size="icon" aria-label={label} className={cn('[&_svg]:size-[19px]', className)} {...props}>
        <I />
      </Button>
    </Tip>
  );
}

function ZoomBar({ store }: { store: BoardStore }) {
  const view = useBoardView(store);
  useBoard(store);
  return (
    <div className="lg pointer-events-auto flex h-10 items-center gap-0.5 rounded-full px-1 lg:h-9 lg:rounded-[10px]">
      <Button variant="ghost" size="icon-sm" aria-label="Uzaklaş" onClick={() => store.zoomBy(1 / 1.2)}>
        <Minus />
      </Button>
      <button type="button" className="min-w-[46px] text-center text-xs font-medium tabular-nums" onClick={() => store.setView({ ...view, z: 1 })} title="%100">
        {Math.round(view.z * 100)}%
      </button>
      <Button variant="ghost" size="icon-sm" aria-label="Yakınlaş" onClick={() => store.zoomBy(1.2)}>
        <Plus />
      </Button>
      <span className="mx-0.5 h-5 w-px bg-foreground/10" />
      <Tip label="Tümünü göster">
        <Button variant="ghost" size="icon-sm" aria-label="Tümünü göster" onClick={() => store.fit()}>
          <ArrowsOut />
        </Button>
      </Tip>
      {!store.readOnly && (
        <Tip label="Izgaraya hizala">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Izgaraya hizala"
            aria-pressed={store.snap}
            onClick={() => store.toggleSnap()}
            className={cn(store.snap && 'bg-primary/15 text-primary')}
          >
            <GridFour />
          </Button>
        </Tip>
      )}
      <Tip label="Küçük harita">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Küçük harita"
          aria-pressed={store.map}
          onClick={() => store.toggleMap()}
          className={cn(store.map && 'bg-primary/15 text-primary')}
        >
          <MapTrifold />
        </Button>
      </Tip>
    </div>
  );
}
