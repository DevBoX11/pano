import { useSyncExternalStore } from 'react';
import dagre from '@dagrejs/dagre';
import { toast } from 'sonner';
import { api, BOOT } from '@/lib/api';

/** Projenin ana panosu: sunucu açılışta projenin ilk panosunu gömer; kimliği projeye göre değişir (1 numara başka projenin olabilir). */
export const ROOT_BOARD: number = Number((BOOT.board as { board?: number } | undefined)?.board) || 1;
import { lsGet, lsSet } from '@/lib/utils';
import { aiAsk, CREATURE_SCHEMA, IDEAS_SCHEMA, TAG_SCHEMA } from './ai';
import { imageAsDataUrl, uploadImage } from './images';
import { buildTemplate, TEMPLATES, type TemplateId } from './templates';
import {
  allTags,
  bounds,
  cardText,
  clamp,
  clean,
  extractPalette,
  FRAME_HUES,
  freeSpot,
  GRID,
  HABITATS,
  hostOf,
  insideFrame,
  normUrl,
  PALETTE,
  PEN_COLORS,
  seed,
  todoHeight,
  TYPE_LABEL,
  uid,
  valid,
  ytId,
  type BoardData,
  type Card,
  type Link,
  type Stroke,
  BOARD_SCHEMA,
  CAMERA_TOPICS,
  descendants,
  paletteHeight,
  STARTER_PALETTES,
  hiddenCards,
  hubBoard,
  isFiltered,
  REF_TYPES,
  STATUSES,
  FAR_ZOOM,
  FAR_MIN_CARDS,
} from './model';

export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error';
export type View = { x: number; y: number; z: number };
export type Crumb = { id: number | string; name: string };
type Listener = () => void;

const LS_VIEW = 'moganbox-pano-view';
const LS_SNAP = 'moganbox-pano-snap';
const LS_MAP = 'moganbox-pano-map';
const LS_FILTER = 'moganbox-pano-filter';
const HISTORY_MAX = 80;
const POLL_EVERY = 20_000;

const errText = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));

/**
 * Panonun bütün durumu ve işlemleri tek yerde. Bileşenler useBoard() ile okur, yöntemleri çağırarak değiştirir.
 *
 * İki ayrı bildirim kanalı vardır: "data" (kartlar, seçim, paneller) ve "view" (kaydırma ve yakınlaştırma).
 * Kaydırma saniyede onlarca kez değişir; yalnızca tuvalin dönüşümü ve küçük harita onu dinler, kartlar yeniden çizilmez.
 */
export class BoardStore {
  /* ---- veri ---- */
  data: BoardData = { cards: [], links: [] };
  /** Resim olarak indirirken ekran dışındaki kartlar da çizilsin diye geçici olarak açılır. */
  renderAll = false;
  boardId: number | string = 1;
  rev = 0;
  crumbs: Crumb[] = [{ id: ROOT_BOARD, name: 'Ana pano' }];
  status: SaveStatus = 'saved';
  loading = true;
  loadError = '';

  /* ---- seçim ve paneller ---- */
  sel = new Set<string>();
  selLink: string | null = null;
  inspect: string | null = null;
  editing: string | null = null;
  flash: string | null = null;
  filter = new Set<string>();
  snap = lsGet(LS_SNAP) === '1';
  map = lsGet(LS_MAP) !== '0' && innerWidth > 900;
  aiTask = '';
  aiCard: string | null = null;
  /** Araç: seçme ya da kalem. */
  tool: 'select' | 'pen' = 'select';
  pen = { color: lsGet('moganbox-pano-pen') || PEN_COLORS[0], size: 4 };

  /* ---- görünüm ---- */
  view: View = { x: 0, y: 0, z: 1 };
  /** Tuvalin ekrandaki yeri; tuval bileşeni verir. */
  stageRect: () => DOMRect = () => new DOMRect(0, 0, innerWidth, innerHeight);

  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private dirty = false;
  private saving = false;
  private saveTimer = 0;
  private viewTimer = 0;
  private editSession: string | null = null;
  private aiAbort: AbortController | null = null;
  private dataListeners = new Set<Listener>();
  private viewListeners = new Set<Listener>();
  version = 0;
  viewVersion = 0;

  constructor(
    public readonly readOnly: boolean,
    public readonly share = '',
  ) {
    try {
      for (const t of JSON.parse(lsGet(LS_FILTER) || '[]')) if (typeof t === 'string') this.filter.add(t);
    } catch {
      /* yok */
    }
  }

  /* ================= bildirim ================= */
  subscribe = (fn: Listener) => {
    this.dataListeners.add(fn);
    return () => {
      this.dataListeners.delete(fn);
    };
  };
  subscribeView = (fn: Listener) => {
    this.viewListeners.add(fn);
    return () => {
      this.viewListeners.delete(fn);
    };
  };
  emit() {
    this.version++;
    for (const fn of this.dataListeners) fn();
  }
  private emitView() {
    this.viewVersion++;
    for (const fn of this.viewListeners) fn();
    clearTimeout(this.viewTimer);
    this.viewTimer = window.setTimeout(() => lsSet(this.viewKey(this.boardId), JSON.stringify(this.view)), 400);
  }

  get cards() {
    return this.data.cards;
  }
  card(id: string | null | undefined) {
    return id ? this.data.cards.find(c => c.id === id) : undefined;
  }
  get canUndo() {
    return this.undoStack.length > 0;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }
  isDim(c: Card) {
    return isFiltered(c, this.filter);
  }

  /** Katlanmış dalların altındaki kartlar; veri değişmedikçe yeniden hesaplanmaz. */
  private hiddenFor: BoardData | null = null;
  private hiddenSet = new Set<string>();
  get hidden(): Set<string> {
    if (this.hiddenFor !== this.data) {
      this.hiddenFor = this.data;
      this.hiddenSet = hiddenCards(this.data);
    }
    return this.hiddenSet;
  }
  /** Dalı katlar ya da açar (geri alınabilir). Katlanınca gizlenen seçili kartlar seçimden çıkar. */
  toggleCollapse(id: string) {
    const c = this.card(id);
    if (!c || this.readOnly) return;
    this.change(d => ({ ...d, cards: d.cards.map(k => (k.id === id ? { ...k, collapsed: k.collapsed ? undefined : true } : k)) }));
    for (const s of [...this.sel]) if (this.hidden.has(s)) this.sel.delete(s);
    this.emit();
  }
  /** Katlanınca gizlenecek kart sayısı (düğmede gösterilir). */
  childCount(id: string) {
    return descendants(this.data, id).size;
  }

  /** Yeni bir pano olarak "Game Design Hub" şablonunu kurar; bu panoya onu açan bir kart ekler. */
  async addHubBoard() {
    if (this.readOnly) return;
    const name = 'Game Design Hub';
    const a = this.anchorFor(260, 96);
    try {
      const bid = (await api<{ board: number }>('board_create', { json: { name } })).board;
      const data = hubBoard();
      const loaded = await api<any>('load', { query: { board: bid } });
      await api('save', { json: { board: bid, rev: loaded.rev || 0, data, name } });
      const c: Card = { id: uid(), type: 'board', x: a.x, y: a.y, w: 260, h: 96, text: name, boardId: bid, count: data.cards.length };
      this.addCards([c], a.parent);
      toast.success('Game Design Hub panosu hazır. Açmak için karta çift tıkla.', { action: { label: 'Aç', onClick: () => this.openBoard(bid, name) } });
    } catch (e) {
      const m = errText(e);
      if (m) toast.error(m);
    }
  }
  get tags() {
    return allTags(this.data.cards);
  }
  get boardName() {
    return this.crumbs[this.crumbs.length - 1]?.name || 'Pano';
  }
  private viewKey(id: number | string) {
    return this.share ? `${LS_VIEW}-s-${id}` : id === ROOT_BOARD ? LS_VIEW : `${LS_VIEW}-${id}`;
  }

  /* ================= yükleme ve kaydetme ================= */
  private async fetchBoard(id: number | string) {
    if (this.share) {
      const r = await api<any>('share_load', { query: { s: this.share, board: id } });
      if (this.crumbs.length === 1 && this.crumbs[0].id !== r.root) this.crumbs = [{ id: r.root, name: r.rootName || 'Pano' }];
      return { rev: r.rev || 0, name: r.name as string, data: valid(r.data) ? clean(r.data) : null };
    }
    const boot = id === ROOT_BOARD ? (BOOT.board as any) : null;
    if (boot) BOOT.board = undefined;
    const r = boot || (await api<any>('load', { query: { board: id } }));
    return { rev: r.rev || 0, name: r.name as string, data: valid(r.data) ? clean(r.data) : null };
  }

  private use(id: number | string, b: { rev: number; name: string; data: BoardData | null }) {
    this.boardId = id;
    this.rev = b.rev;
    if (b.data) this.data = b.data;
    else if (id === ROOT_BOARD && !this.share && !this.readOnly) {
      this.data = seed();
      this.dirty = true;
    } else this.data = { cards: [], links: [] };
    const last = this.crumbs[this.crumbs.length - 1];
    if (b.name && !last.name) last.name = b.name;
    if (b.name && id === ROOT_BOARD && this.crumbs.length === 1) last.name = b.name;
    this.undoStack = [];
    this.redoStack = [];
    this.sel.clear();
    this.selLink = null;
    this.inspect = null;
    this.editing = null;
    let restored = false;
    try {
      const v = JSON.parse(lsGet(this.viewKey(id)) || 'null');
      if (v && isFinite(v.x) && isFinite(v.y) && isFinite(v.z)) {
        this.view = v;
        restored = true;
      }
    } catch {
      /* yok */
    }
    return restored;
  }

  /** İlk açılış: adres çubuğunda #/pano/12 gibi bir pano varsa o açılır. */
  async start(id: number | string, crumbs?: Crumb[]) {
    this.loading = true;
    this.loadError = '';
    this.emit();
    if (crumbs) this.crumbs = crumbs;
    try {
      let b;
      try {
        b = await this.fetchBoard(id);
      } catch (e) {
        if (id === ROOT_BOARD || this.share) throw e;
        id = ROOT_BOARD;
        this.crumbs = [this.crumbs[0]];
        b = await this.fetchBoard(ROOT_BOARD);
      }
      const restored = this.use(id, b);
      this.loading = false;
      this.emit();
      if (!restored) requestAnimationFrame(() => this.fit());
      else this.emitView();
      if (this.dirty) this.commit();
    } catch (e) {
      this.loading = false;
      this.loadError = errText(e) || 'Pano yüklenemedi.';
      this.emit();
    }
  }

  async openBoard(id: number | string | undefined, name?: string, opts: { crumbIndex?: number; fromSearch?: boolean; focus?: string } = {}) {
    if (id === undefined || id === null) return;
    if (this.dirty || this.saving) await this.save();
    const leaving = { id: this.boardId, count: this.data.cards.length };
    let b;
    try {
      b = await this.fetchBoard(id);
    } catch (e) {
      const m = errText(e);
      if (m) toast.error(m);
      return;
    }
    if (name && name !== b.name && opts.crumbIndex === undefined && !this.readOnly) {
      b.name = name;
      this.renameBoard(id, name);
    }
    if (opts.crumbIndex !== undefined) this.crumbs = this.crumbs.slice(0, opts.crumbIndex + 1);
    else if (opts.fromSearch) this.crumbs = id === ROOT_BOARD ? [this.crumbs[0]] : [this.crumbs[0], { id, name: name || b.name || 'Pano' }];
    else if (id !== this.boardId) this.crumbs = [...this.crumbs, { id, name: name || b.name || 'Pano' }];
    const restored = this.use(id, b);
    // Geri dönülen panodaki pano kartı, alt panonun güncel kart sayısını göstersin
    const back = this.data.cards.find(c => c.type === 'board' && c.boardId === leaving.id);
    if (back && back.count !== leaving.count && !this.readOnly) {
      this.replace(back.id, { count: leaving.count });
      this.dirty = true;
    }
    this.emit();
    this.onBoardChange?.(id);
    requestAnimationFrame(() => {
      if (!restored) this.fit();
      else this.emitView();
      if (opts.focus) setTimeout(() => this.focusCard(opts.focus!), 60);
    });
    if (this.dirty) this.commit();
    else this.setStatus('saved');
  }
  /** Pano değişince adres çubuğunu güncellemek için (BoardView verir). */
  onBoardChange?: (id: number | string) => void;

  private setStatus(s: SaveStatus) {
    if (this.status !== s) {
      this.status = s;
      this.emit();
    }
  }

  commit() {
    if (this.readOnly) return;
    this.dirty = true;
    this.setStatus('pending');
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.save(), 600);
  }

  async save(): Promise<void> {
    if (this.readOnly) return;
    if (this.saving) {
      clearTimeout(this.saveTimer);
      this.saveTimer = window.setTimeout(() => this.save(), 400);
      return;
    }
    if (!this.dirty) return;
    this.saving = true;
    this.dirty = false;
    this.setStatus('saving');
    try {
      const r = await api<any>('save', { json: { board: this.boardId, rev: this.rev, data: { ...this.data, v: BOARD_SCHEMA } } });
      this.rev = r.rev;
      if (r.status === 409) {
        if (valid(r.data)) {
          this.data = clean(r.data);
          this.sel.clear();
          this.inspect = null;
          this.emit();
        }
        toast('Pano başka bir cihazda değişmişti, en son hali yüklendi.');
      }
      this.setStatus(this.dirty ? 'pending' : 'saved');
    } catch (e) {
      // Yetki yok (ör. silme yetkisi olmadan kart silindi): tekrar denenmez, panonun sunucudaki hali yüklenir
      if ((e as { status?: number })?.status === 403) {
        this.dirty = false;
        toast.error(errText(e));
        this.setStatus('saved');
        void this.start(this.boardId);
        return;
      }
      this.dirty = true;
      this.setStatus('error');
      const m = errText(e);
      if (m) {
        toast.error(m || 'Kaydedilemedi, birazdan tekrar denenecek.');
        this.saveTimer = window.setTimeout(() => this.save(), 5000);
      }
    } finally {
      this.saving = false;
    }
  }

  get unsaved() {
    return this.dirty || this.saving;
  }

  /** Başka bir cihazda değişiklik var mı? Varsa ve burada kaydedilmemiş bir şey yoksa yenisini yükler. */
  async poll() {
    if (this.loading || this.unsaved || document.hidden || this.editing || this.inspect) return;
    try {
      const r = this.share
        ? await api<any>('share_rev', { query: { s: this.share, board: this.boardId } })
        : await api<any>('rev', { query: { board: this.boardId } });
      if ((r.rev || 0) === this.rev || this.unsaved) return;
      const b = await this.fetchBoard(this.boardId);
      if (this.unsaved || !b.data) return;
      this.rev = b.rev;
      this.data = b.data;
      for (const id of [...this.sel]) if (!this.card(id)) this.sel.delete(id);
      this.emit();
    } catch {
      /* sessiz */
    }
  }
  startPolling() {
    const t = window.setInterval(() => this.poll(), POLL_EVERY);
    const vis = () => {
      if (document.hidden) {
        if (this.dirty) this.save();
      } else this.poll();
    };
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
    };
  }

  /* ================= geçmiş ================= */
  pushHistory() {
    this.undoStack.push(JSON.stringify(this.data));
    if (this.undoStack.length > HISTORY_MAX) this.undoStack.shift();
    this.redoStack = [];
  }
  undo() {
    if (!this.undoStack.length || this.readOnly) return;
    this.redoStack.push(JSON.stringify(this.data));
    this.data = JSON.parse(this.undoStack.pop()!);
    this.afterHistory();
  }
  redo() {
    if (!this.redoStack.length || this.readOnly) return;
    this.undoStack.push(JSON.stringify(this.data));
    this.data = JSON.parse(this.redoStack.pop()!);
    this.afterHistory();
  }
  private afterHistory() {
    this.sel.clear();
    this.selLink = null;
    this.inspect = null;
    this.editSession = null;
    this.emit();
    this.commit();
  }

  /* ================= kart değişiklikleri ================= */
  /** Kartı yeni bir nesneyle değiştirir (değişmeyen kartlar yeniden çizilmez). */
  replace(id: string, patch: Partial<Card>) {
    const i = this.data.cards.findIndex(c => c.id === id);
    if (i >= 0) {
      const cards = this.data.cards.slice();
      cards[i] = { ...cards[i], ...patch };
      this.data = { ...this.data, cards };
    }
  }

  /**
   * Düzenleme paneli ve satır içi düzenleme için: aynı oturumdaki bütün değişiklikler tek bir geri alma adımıdır.
   * session değişince (başka kart, panel kapanıp açıldı) yeni adım başlar.
   */
  edit(id: string, patch: Partial<Card> | ((c: Card) => Partial<Card>), session = `insp:${id}`) {
    const c = this.card(id);
    if (!c || this.readOnly) return;
    if (this.editSession !== session) {
      this.pushHistory();
      this.editSession = session;
    }
    this.replace(id, { ...(typeof patch === 'function' ? patch(c) : patch), updated: Date.now() });
    this.emit();
    this.commit();
  }
  endEditSession() {
    this.editSession = null;
  }

  /** Tek adımlık değişiklik (geri alınabilir). */
  /** Seçili kartların hepsine aynı durumu verir (tek geri alma adımı). Hepsi zaten o durumdaysa kaldırır. */
  setStatusFor(ids: string[], status: Card['status']) {
    const set = new Set(ids.filter(id => this.card(id) && this.card(id)!.type !== 'draw'));
    if (!set.size) return;
    const off = !!status && [...set].every(id => this.card(id)!.status === status);
    const now = Date.now(),
      next = off ? undefined : status;
    this.change(d => ({ ...d, cards: d.cards.map(c => (set.has(c.id) ? { ...c, status: next, updated: now } : c)) }));
    const name = STATUSES.find(x => x[0] === next)?.[1];
    toast(set.size > 1 ? `${set.size} kart: ${name || 'durum kaldırıldı'}` : name ? `Durum: ${name}` : 'Durum kaldırıldı');
  }
  /** Tab: seçili karta göre mantıklı sonraki kart (referans → karar, karar → test, kategori → alt başlık, diğerleri → bağlı dal). */
  addNext() {
    const c = this.sel.size === 1 ? this.card([...this.sel][0]) : undefined;
    if (!c || this.readOnly) return false;
    if (c.type === 'decision') this.addTest();
    else if (REF_TYPES.includes(c.type)) this.addDecision(c.title || (c.type !== 'note' && c.text) ? `Karar: ${c.title || c.text}`.slice(0, 80) : undefined);
    else if (c.type === 'category' || c.type === 'sub') this.addSub();
    else this.addTitle();
    return true;
  }
  change(fn: (d: BoardData) => BoardData) {
    if (this.readOnly) return;
    this.pushHistory();
    this.editSession = null;
    this.data = fn(this.data);
    this.emit();
    this.commit();
  }

  addCards(list: Card[], parent: Card | null | undefined) {
    if (this.readOnly || !list.length) return;
    const now = Date.now();
    list = list.map(c => ({ ...c, created: c.created ?? now }));
    this.change(d => ({
      cards: [...d.cards, ...list],
      links: parent ? [...d.links, ...list.map(c => ({ id: uid(), from: parent.id, to: c.id }))] : d.links,
    }));
    this.sel = new Set(list.map(c => c.id));
    this.selLink = null;
    this.emit();
  }

  /** Yeni kartın yeri: tek kart seçiliyse onun sağına (ve ona bağlı), değilse ekranın ortasına. */
  private forcedSpot: [number, number] | null = null;
  anchorFor(w: number, h: number): { parent: Card | null; x: number; y: number } {
    if (this.forcedSpot) {
      const [x, y] = this.forcedSpot;
      this.forcedSpot = null;
      return { parent: null, x: Math.round(x - w / 2), y: Math.round(y - h / 2) };
    }
    const only = this.sel.size === 1 ? this.card([...this.sel][0]) : undefined;
    if (only) {
      const n = this.data.links.filter(l => l.from === only.id).length;
      // Bağlı kart ebeveynin sağına gelir; orası doluysa aşağıdaki ilk boş yere kayar
      const [x, y] = freeSpot(this.data.cards, only.x + only.w + 70, only.y + n * (h + 22) - (n ? 0 : (h - only.h) / 2), w, h);
      return { parent: only, x, y };
    }
    // Hiçbir şey seçili değilse ekranın ortasına; orada kart varsa üst üste binmesin diye aşağıdaki ilk boş yere
    const [cx, cy] = this.viewCenter();
    const [x, y] = freeSpot(this.data.cards, cx - w / 2, cy - h / 2, w, h);
    return { parent: null, x, y };
  }
  /** Bağlam menüsünden "buraya ekle": ekleme işlemi verilen noktaya yapılır. */
  at(pos: [number, number], fn: () => void) {
    this.sel.clear();
    this.selLink = null;
    this.forcedSpot = pos;
    fn();
    this.forcedSpot = null;
  }

  /** Kategori kartı; seçili kartın kategorisi varsa onu alır. */
  addCategory() {
    const a = this.anchorFor(300, 92);
    const c: Card = { id: uid(), type: 'category', x: a.x, y: a.y, w: 300, h: 92, text: 'Yeni kategori', cat: a.parent?.cat };
    this.addCards([c], a.parent);
    this.startEditing(c.id, true);
  }
  /** Alt başlık; bağlı olduğu kartın kategorisini (rengini) devralır. */
  addSub() {
    const a = this.anchorFor(250, 44);
    const c: Card = { id: uid(), type: 'sub', x: a.x, y: a.y, w: 250, h: 44, text: 'Yeni alt başlık', cat: a.parent?.cat };
    this.addCards([c], a.parent);
    this.startEditing(c.id, true);
  }
  /** Boş palet (ya da verilen renklerle). */
  addPalette(title = 'Yeni palet', colors: [string, string, string?][] = []) {
    const swatches = colors.map(([name, hex, usage]) => ({ id: uid(), name, hex, usage }));
    const a = this.anchorFor(340, paletteHeight(swatches.length));
    const c: Card = { id: uid(), type: 'palette', x: a.x, y: a.y, w: 340, h: paletteHeight(swatches.length), title, swatches, cat: a.parent?.cat };
    this.addCards([c], a.parent);
    this.openInspector(c.id);
  }
  /** Başlangıç paletleri: Doğa ve çevre, Mimari ve vurgu. "Fikir" durumunda gelir, çünkü kesin karar değil. */
  addStarterPalettes() {
    const a = this.anchorFor(700, paletteHeight(4));
    const list: Card[] = STARTER_PALETTES.map(([title, cols], i) => ({
      id: uid(),
      type: 'palette',
      x: a.x + i * 360,
      y: a.y,
      w: 340,
      h: paletteHeight(cols.length),
      title,
      cat: 'art',
      status: 'idea',
      desc: 'Başlangıç önerisi; kesinleşmiş tasarım kararı değil.',
      swatches: cols.map(([name, hex, usage]) => ({ id: uid(), name, hex, usage })),
    }));
    this.addCards(list, a.parent);
    toast.success('Başlangıç paletleri eklendi. Renklere basınca HEX kodu kopyalanır.');
  }
  /** Karar kartı. Bir referans seçiliyse ona bağlanır ve kategorisini alır (Referans → Karar). */
  addDecision(title = 'Yeni karar') {
    const a = this.anchorFor(300, 170);
    const c: Card = { id: uid(), type: 'decision', x: a.x, y: a.y, w: 300, h: 170, text: title, status: 'idea', cat: a.parent?.cat };
    this.addCards([c], a.parent);
    this.startEditing(c.id, true);
  }
  /** Test sonucu kartı. Bir karar seçiliyse ona bağlanır (Karar → Test). */
  addTest() {
    const a = this.anchorFor(280, 200);
    const c: Card = { id: uid(), type: 'test', x: a.x, y: a.y, w: 280, h: 200, text: 'Yeni test', result: 'pending', cat: a.parent?.cat };
    this.addCards([c], a.parent);
    this.startEditing(c.id, true);
  }
  /** Test kartına ekran görüntüsü. */
  async setTestImage(id: string, file: File) {
    if (this.readOnly) return;
    try {
      this.setStatus('saving');
      const made = await uploadImage(file);
      if (!made) return;
      this.change(d => ({ ...d, cards: d.cards.map(k => (k.id === id ? { ...k, src: made.src, h: Math.max(k.h, 300), updated: Date.now() } : k)) }));
    } catch (e) {
      const m = errText(e);
      if (m) toast.error(m);
      this.setStatus('error');
    }
  }
  /** Kamera ve görsel ölçek bölümü: bir alan içinde referans başlıkları ve ölçülecek ayarlar (karar kartları). */
  addCameraSection() {
    const W = 3 * 300 + 2 * 24 + 80,
      H = 120 + 56 + 24 + 2 * 170 + 24 + 40;
    const a = this.anchorFor(W, H);
    const x0 = a.x,
      y0 = a.y,
      now = Date.now();
    const frame: Card = { id: uid(), type: 'frame', x: x0, y: y0, w: W, h: H, text: 'Kamera ve görsel ölçek', cat: 'world', created: now };
    const refs: Card[] = ['İzometrik kamera referansları', 'Üçüncü şahıs kamera referansları'].map((t, i) => ({
      id: uid(),
      type: 'sub',
      cat: 'world',
      x: x0 + 40 + i * 340,
      y: y0 + 70,
      w: 300,
      h: 44,
      text: t,
      created: now,
    }));
    const decs: Card[] = CAMERA_TOPICS.map(([t, d], i) => ({
      id: uid(),
      type: 'decision',
      cat: 'world',
      status: 'idea',
      x: x0 + 40 + (i % 3) * 324,
      y: y0 + 150 + Math.floor(i / 3) * 194,
      w: 300,
      h: 170,
      text: t,
      desc: d,
      created: now,
    }));
    this.addCards([frame, ...refs, ...decs], null);
    toast.success('Kamera ve ölçek bölümü eklendi. Referans görsellerini sürükleyip bırak, birkaçını seçip "Yan yana karşılaştır" de.');
  }
  /** Şablon: ekranın ortasındaki boş bir yere çerçeve ve hazır kartlar. */
  addTemplate(id: TemplateId, extra: Parameters<typeof buildTemplate>[3] = {}) {
    if (this.readOnly) return;
    const size = buildTemplate(id, 0, 0, extra);
    this.sel.clear();
    this.selLink = null;
    const a = this.anchorFor(size.w, size.h);
    const out = buildTemplate(id, Math.round(a.x), Math.round(a.y), extra);
    const now = Date.now();
    this.change(d => ({ ...d, cards: [...d.cards, ...out.cards.map(c => ({ ...c, created: now }))], links: [...d.links, ...out.links] }));
    this.sel = new Set([out.cards[0].id]);
    this.emit();
    const r = this.stageRect(),
      z = Math.min(1, Math.max(0.25, Math.min(r.width / (out.w + 120), r.height / (out.h + 160))));
    this.setView({ z, x: r.width / 2 - (out.cards[0].x + out.w / 2) * z, y: r.height / 2 - (out.cards[0].y + out.h / 2) * z });
    toast.success(`${TEMPLATES.find(t => t[0] === id)?.[1]} eklendi. Kartları serbestçe düzenleyebilirsin.`);
  }
  addTitle() {
    const a = this.anchorFor(220, 56);
    const c: Card = { id: uid(), type: 'title', x: a.x, y: a.y, w: 220, h: 56, text: 'Yeni dal' };
    this.addCards([c], a.parent);
    this.startEditing(c.id, true);
  }
  addNote(at?: [number, number], text = '') {
    const a = at ? { parent: null, x: at[0] - 110, y: at[1] - 55 } : this.anchorFor(220, 110);
    const c: Card = { id: uid(), type: 'note', x: Math.round(a.x), y: Math.round(a.y), w: text ? 240 : 220, h: text ? 120 : 110, text: text.slice(0, 4000) };
    this.addCards([c], a.parent);
    if (!text) this.startEditing(c.id, true);
  }
  addColor() {
    const a = this.anchorFor(120, 132);
    const used = new Set(this.data.cards.filter(c => c.type === 'color').map(c => (c.color || '').toUpperCase()));
    const color = PALETTE.find(p => !used.has(p)) || PALETTE[this.data.cards.length % PALETTE.length];
    const c: Card = { id: uid(), type: 'color', x: a.x, y: a.y, w: 124, h: 164, color };
    this.addCards([c], a.parent);
    this.openInspector(c.id);
  }
  addCreature() {
    const a = this.anchorFor(260, 330);
    const c: Card = { id: uid(), type: 'creature', x: a.x, y: a.y, w: 260, h: 330, name: '', colors: [], routine: {}, tags: ['Yaratık'] };
    this.addCards([c], a.parent);
    this.openInspector(c.id);
  }
  addTodo() {
    const a = this.anchorFor(250, 130);
    const c: Card = { id: uid(), type: 'todo', x: a.x, y: a.y, w: 250, h: 0, title: 'Yapılacaklar', items: [{ id: uid(), text: '', done: false }] };
    c.h = todoHeight(c);
    this.addCards([c], a.parent);
    this.openInspector(c.id);
  }
  async addBoard() {
    const a = this.anchorFor(240, 96);
    let bid: number;
    try {
      bid = (await api<{ board: number }>('board_create', { json: { name: 'Yeni pano' } })).board;
    } catch (e) {
      const m = errText(e);
      if (m) toast.error(m);
      return;
    }
    const c: Card = { id: uid(), type: 'board', x: a.x, y: a.y, w: 240, h: 96, text: 'Yeni pano', boardId: bid, count: 0 };
    this.addCards([c], a.parent);
    this.startEditing(c.id, true);
  }
  addFrame() {
    const picked = this.data.cards.filter(c => this.sel.has(c.id) && c.type !== 'frame');
    let x, y, w, h;
    if (picked.length) {
      const x1 = Math.min(...picked.map(c => c.x)),
        y1 = Math.min(...picked.map(c => c.y));
      const x2 = Math.max(...picked.map(c => c.x + c.w)),
        y2 = Math.max(...picked.map(c => c.y + c.h));
      x = x1 - 36;
      y = y1 - 64;
      w = x2 - x1 + 72;
      h = y2 - y1 + 100;
    } else {
      this.sel.clear();
      const a = this.anchorFor(560, 380);
      x = a.x;
      y = a.y;
      w = 560;
      h = 380;
    }
    const n = this.data.cards.filter(c => c.type === 'frame').length;
    const c: Card = {
      id: uid(),
      type: 'frame',
      x: Math.round(x),
      y: Math.round(y),
      w: Math.round(w),
      h: Math.round(h),
      text: 'Yeni alan',
      hue: FRAME_HUES[n % FRAME_HUES.length],
    };
    this.addCards([c], null);
    this.startEditing(c.id, true);
  }
  async addLink(url: string, at?: [number, number]) {
    const u = normUrl(url);
    const a = at ? { parent: null, x: Math.round(at[0] - 140), y: Math.round(at[1] - 48) } : this.anchorFor(280, 96);
    const c: Card = { id: uid(), type: 'link', x: a.x, y: a.y, w: 280, h: 96, url: u, title: '', site: u ? hostOf(u) : '', image: '' };
    this.addCards([c], a.parent);
    if (!u) {
      this.openInspector(c.id);
      return;
    }
    await this.fillLink(c.id, u);
  }
  /** Bağlantının başlığını ve kapak görselini getirir. */
  async fillLink(id: string, u: string) {
    this.replace(id, { title: 'Önizleme getiriliyor…' });
    this.emit();
    const yt = ytId(u);
    let meta = { title: '', image: yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : '', site: yt ? 'YouTube' : hostOf(u) };
    try {
      const r = await api<any>('unfurl', { json: { url: u } });
      meta = { title: r.title || meta.title, image: r.image || meta.image, site: r.site || meta.site };
    } catch {
      /* önizleme alınamadı, temel bilgi kalsın */
    }
    const k = this.card(id);
    if (!k) return;
    const h = meta.image ? Math.max(k.h, 236) : Math.min(k.h, 96) || 96;
    this.replace(id, { url: u, title: meta.title || '', image: meta.image || '', site: meta.site || hostOf(u), h, w: meta.image && k.w < 240 ? 280 : k.w });
    this.emit();
    this.commit();
  }

  async addImages(files: FileList | File[], at?: [number, number]) {
    const list = [...files].filter(f => f.type.startsWith('image/'));
    if (!list.length || this.readOnly) return;
    this.setStatus('saving');
    const made: Card[] = [];
    for (const f of list) {
      try {
        const c = await uploadImage(f);
        if (c) made.push(c);
      } catch (e) {
        const m = errText(e);
        if (m) toast.error(m || 'Görsel eklenemedi.');
      }
    }
    if (!made.length) {
      this.setStatus(this.dirty ? 'pending' : 'saved');
      return;
    }
    let parent: Card | null = null,
      x: number,
      y: number;
    if (at) {
      x = at[0] - made[0].w / 2;
      y = at[1] - made[0].h / 2;
    } else {
      const a = this.anchorFor(made[0].w, made[0].h);
      parent = a.parent;
      x = a.x;
      y = a.y;
    }
    made.forEach((c, i) => {
      c.x = Math.round(x + i * 24);
      c.y = Math.round(y + i * 24);
    });
    this.addCards(made, parent);
  }

  async setCreatureImage(id: string, file: File) {
    if (this.readOnly) return;
    try {
      this.setStatus('saving');
      const made = await uploadImage(file);
      if (!made) return;
      const c = this.card(id);
      if (!c) return;
      let colors = c.colors || [];
      if (!colors.length) {
        try {
          colors = await extractPalette(made.src!, 4);
        } catch {
          /* renk okunamadı */
        }
      }
      this.change(d => ({ ...d, cards: d.cards.map(k => (k.id === id ? { ...k, src: made.src, colors } : k)) }));
    } catch (e) {
      const m = errText(e);
      if (m) toast.error(m);
      this.setStatus('error');
    }
  }

  async paletteFromImage(id: string, k = 5) {
    const c = this.card(id);
    if (!c?.src) return;
    let cols: string[];
    try {
      cols = await extractPalette(c.src, k);
    } catch {
      toast.error('Bu görselden renk okunamadı.');
      return;
    }
    if (!cols.length) {
      toast('Görselde belirgin renk bulunamadı.');
      return;
    }
    const gap = 12,
      w = 120,
      total = cols.length * w + (cols.length - 1) * gap;
    const x0 = Math.round(c.x + c.w / 2 - total / 2),
      y0 = Math.round(c.y + c.h + 60);
    this.closeInspector();
    this.addCards(
      cols.map((color, i) => ({ id: uid(), type: 'color', x: x0 + i * (w + gap), y: y0, w, h: 170, color })),
      c,
    );
    toast.success(`${cols.length} renk eklendi.`);
  }

  removeSelected() {
    if (this.readOnly || (!this.sel.size && !this.selLink)) return;
    const sel = new Set(this.sel),
      link = this.selLink;
    this.change(d =>
      sel.size
        ? { cards: d.cards.filter(c => !sel.has(c.id)), links: d.links.filter(l => !sel.has(l.from) && !sel.has(l.to)) }
        : { ...d, links: d.links.filter(l => l.id !== link) },
    );
    this.sel.clear();
    this.selLink = null;
    this.inspect = null;
    this.emit();
  }
  duplicateSelected() {
    if (!this.sel.size) return;
    this.addCards(
      this.data.cards.filter(c => this.sel.has(c.id)).map(c => ({ ...c, id: uid(), root: false, x: c.x + 28, y: c.y + 28 })),
      null,
    );
  }
  bringToFront(id: string) {
    const i = this.data.cards.findIndex(c => c.id === id);
    if (i < 0 || i === this.data.cards.length - 1 || this.data.cards[i].type === 'frame') return;
    const cards = this.data.cards.slice();
    cards.push(cards.splice(i, 1)[0]);
    this.data = { ...this.data, cards };
  }
  unlink(id: string) {
    this.change(d => ({ ...d, links: d.links.filter(l => l.from !== id && l.to !== id) }));
  }
  connect(from: string, to: string) {
    if (from === to || this.data.links.some(l => (l.from === from && l.to === to) || (l.from === to && l.to === from))) return;
    this.change(d => ({ ...d, links: [...d.links, { id: uid(), from, to }] }));
  }
  toggleItem(cardId: string, itemId: string) {
    this.change(d => ({
      ...d,
      cards: d.cards.map(c => (c.id === cardId ? { ...c, items: (c.items || []).map(it => (it.id === itemId ? { ...it, done: !it.done } : it)) } : c)),
    }));
  }

  /** Kart adı değişince alt panonun adı da sunucuda güncellenir. */
  private nameTimers: Record<string, number> = {};
  renameBoard(boardId: number | string, name: string) {
    name = name.trim() || 'Pano';
    this.crumbs = this.crumbs.map(c => (c.id === boardId ? { ...c, name } : c));
    clearTimeout(this.nameTimers[boardId]);
    this.nameTimers[boardId] = window.setTimeout(() => {
      api('board_rename', { json: { board: boardId, name } }).catch(() => {});
    }, 500);
  }

  /* ================= v4.2: çizim, grafik, hizalama, otomatik yerleşim, kopyala-yapıştır ================= */
  setTool(tool: 'select' | 'pen') {
    this.tool = tool;
    if (tool === 'pen') {
      this.inspect = null;
      this.editing = null;
    }
    this.emit();
  }
  setPenColor(color: string) {
    this.pen = { ...this.pen, color };
    lsSet('moganbox-pano-pen', color);
    this.tool = 'pen';
    this.emit();
  }

  /** Kalemle çizilen bir çizgiyi karta çevirir. Noktalar dünya koordinatındadır. */
  addDrawing(pts: [number, number, number?][]) {
    if (pts.length < 2 || this.readOnly) return;
    const pad = this.pen.size * 2;
    const xs = pts.map(p => p[0]),
      ys = pts.map(p => p[1]);
    const x = Math.floor(Math.min(...xs) - pad),
      y = Math.floor(Math.min(...ys) - pad);
    const w = Math.max(24, Math.ceil(Math.max(...xs) - x + pad)),
      h = Math.max(24, Math.ceil(Math.max(...ys) - y + pad));
    const stroke: Stroke = {
      color: this.pen.color,
      size: this.pen.size,
      pts: pts.map(p => [Math.round((p[0] - x) * 10) / 10, Math.round((p[1] - y) * 10) / 10, p[2]]),
    };
    const c: Card = { id: uid(), type: 'draw', x, y, w, h, strokes: [stroke] };
    this.change(d => ({ ...d, cards: [...d.cards, c] }));
  }

  addChart() {
    const a = this.anchorFor(320, 220);
    const c: Card = {
      id: uid(),
      type: 'chart',
      x: a.x,
      y: a.y,
      w: 320,
      h: 220,
      title: 'Yeni grafik',
      chart: {
        kind: 'bar',
        rows: [
          { label: 'Pzt', value: 4 },
          { label: 'Sal', value: 7 },
          { label: 'Çar', value: 5 },
          { label: 'Per', value: 9 },
        ],
      },
    };
    this.addCards([c], a.parent);
    this.openInspector(c.id);
  }

  /** Dikdörtgen içindeki kartları seçer (sürükleyerek seçme). add: önceki seçime ekle. */
  selectRect(x1: number, y1: number, x2: number, y2: number, add: boolean) {
    const [ax, bx] = x1 < x2 ? [x1, x2] : [x2, x1],
      [ay, by] = y1 < y2 ? [y1, y2] : [y2, y1];
    const hidden = this.hidden;
    const hit = this.data.cards.filter(
      c =>
        !hidden.has(c.id) &&
        c.x < bx &&
        c.x + c.w > ax &&
        c.y < by &&
        c.y + c.h > ay &&
        !(c.type === 'frame' && !(c.x >= ax && c.y >= ay && c.x + c.w <= bx && c.y + c.h <= by)),
    );
    this.select(add ? [...this.sel, ...hit.map(c => c.id)] : hit.map(c => c.id));
  }

  /** Seçili kartları hizalar ya da aralarını eşitler. */
  align(kind: 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom' | 'hspace' | 'vspace') {
    const picked = this.data.cards.filter(c => this.sel.has(c.id));
    if (picked.length < 2) return;
    const b = bounds(picked);
    const pos = new Map<string, Partial<Card>>();
    if (kind === 'hspace' || kind === 'vspace') {
      const h = kind === 'hspace';
      const sorted = [...picked].sort((a, c) => (h ? a.x - c.x : a.y - c.y));
      const total = sorted.reduce((s, c) => s + (h ? c.w : c.h), 0);
      const gap = ((h ? b.w : b.h) - total) / (sorted.length - 1);
      let at = h ? b.x1 : b.y1;
      for (const c of sorted) {
        pos.set(c.id, h ? { x: Math.round(at) } : { y: Math.round(at) });
        at += (h ? c.w : c.h) + gap;
      }
    } else {
      for (const c of picked)
        pos.set(
          c.id,
          {
            left: { x: b.x1 },
            hcenter: { x: Math.round(b.x1 + b.w / 2 - c.w / 2) },
            right: { x: b.x2 - c.w },
            top: { y: b.y1 },
            vcenter: { y: Math.round(b.y1 + b.h / 2 - c.h / 2) },
            bottom: { y: b.y2 - c.h },
          }[kind],
        );
    }
    this.change(d => ({ ...d, cards: d.cards.map(c => (pos.has(c.id) ? { ...c, ...pos.get(c.id) } : c)) }));
  }

  /** Bir kartın dalını (ona bağlı her şeyi) soldan sağa ağaç olarak düzenler; kartın kendisi yerinde kalır. */
  autoLayout(rootId: string) {
    const root = this.card(rootId);
    if (!root) return;
    const seen = new Set([rootId]),
      q = [rootId];
    while (q.length) {
      const id = q.shift()!;
      for (const l of this.data.links)
        if (l.from === id && !seen.has(l.to)) {
          seen.add(l.to);
          q.push(l.to);
        }
    }
    if (seen.size < 2) {
      toast('Bu karta bağlı kart yok.');
      return;
    }
    const g = new dagre.graphlib.Graph();
    g.setGraph({ rankdir: 'LR', nodesep: 26, ranksep: 90, marginx: 0, marginy: 0 });
    g.setDefaultEdgeLabel(() => ({}));
    for (const id of seen) {
      const c = this.card(id)!;
      g.setNode(id, { width: c.w, height: c.h });
    }
    for (const l of this.data.links) if (seen.has(l.from) && seen.has(l.to)) g.setEdge(l.from, l.to);
    dagre.layout(g);
    const r = g.node(rootId),
      dx = root.x + root.w / 2 - r.x,
      dy = root.y + root.h / 2 - r.y;
    this.change(d => ({
      ...d,
      cards: d.cards.map(c => {
        if (!seen.has(c.id) || c.id === rootId) return c;
        const n = g.node(c.id);
        return { ...c, x: Math.round(n.x + dx - c.w / 2), y: Math.round(n.y + dy - c.h / 2) };
      }),
    }));
    toast.success(`${seen.size - 1} kart düzenlendi. Beğenmezsen geri al.`);
  }

  setLink(id: string, patch: Partial<Link>) {
    this.change(d => ({ ...d, links: d.links.map(l => (l.id === id ? { ...l, ...patch } : l)) }));
  }

  /** Kopyalanan kartlar panolar arasında da yapıştırılabilir (tarayıcı belleği ve sistem panosu). */
  static CLIP = 'moganbox-pano:';
  async copySelection(cut = false) {
    const cards = this.data.cards.filter(c => this.sel.has(c.id));
    if (!cards.length) return;
    const ids = new Set(cards.map(c => c.id));
    const text = BoardStore.CLIP + JSON.stringify({ cards, links: this.data.links.filter(l => ids.has(l.from) && ids.has(l.to)) });
    lsSet('moganbox-pano-clip', text);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* izin yoksa yalnızca tarayıcı belleği */
    }
    if (cut) this.removeSelected();
    toast(`${cards.length} kart ${cut ? 'kesildi' : 'kopyalandı'}.`);
  }
  /** Panodaki kartları ekranın ortasına yeni kimliklerle yapıştırır. Metin bizim biçimimizde değilse false. */
  pasteCards(text?: string | null): boolean {
    const raw = text && text.startsWith(BoardStore.CLIP) ? text : text ? null : lsGet('moganbox-pano-clip');
    if (!raw || this.readOnly) return false;
    let data: BoardData;
    try {
      data = clean(JSON.parse(raw.slice(BoardStore.CLIP.length)));
    } catch {
      return false;
    }
    if (!data.cards.length) return false;
    const b = bounds(data.cards),
      [cx, cy] = this.viewCenter();
    const map = new Map(data.cards.map(c => [c.id, uid()]));
    const cards = data.cards.map(c => ({
      ...c,
      id: map.get(c.id)!,
      root: false,
      x: Math.round(c.x - b.x1 + cx - b.w / 2),
      y: Math.round(c.y - b.y1 + cy - b.h / 2),
    }));
    const links = data.links.map(l => ({ ...l, id: uid(), from: map.get(l.from)!, to: map.get(l.to)! }));
    this.change(d => ({ cards: [...d.cards, ...cards], links: [...d.links, ...links] }));
    this.select(cards.map(c => c.id));
    return true;
  }

  /* ================= seçim ve paneller ================= */
  select(ids: Iterable<string>) {
    this.sel = new Set(ids);
    this.selLink = null;
    this.emit();
  }
  selectLink(id: string | null) {
    this.sel.clear();
    this.selLink = id;
    this.emit();
  }
  selectAll() {
    this.select(this.data.cards.map(c => c.id));
  }
  clearSelection() {
    if (this.sel.size || this.selLink) {
      this.sel.clear();
      this.selLink = null;
      this.emit();
    }
  }
  selectFrameContents(id: string) {
    const f = this.card(id);
    if (!f) return;
    this.inspect = null;
    this.select(this.data.cards.filter(k => k.type !== 'frame' && insideFrame(k, f)).map(k => k.id));
    toast(this.sel.size ? `${this.sel.size} kart seçildi.` : 'Çerçevenin içinde kart yok.');
  }
  openInspector(id: string) {
    if (this.readOnly || !this.card(id)) return;
    this.inspect = id;
    this.editing = null;
    this.endEditSession();
    this.sel = new Set([id]);
    this.selLink = null;
    this.emit();
  }
  closeInspector() {
    if (this.inspect) {
      this.inspect = null;
      this.endEditSession();
      this.emit();
    }
  }
  /** Satır içi metin düzenleme (dal, not, çerçeve, pano adı, renk kodu). fresh: yeni eklenen kart (ayrı geri alma adımı yok). */
  startEditing(id: string, fresh = false) {
    if (this.readOnly) return;
    // Çok uzaktayken yazı okunmaz: yeni kartı yazmak için ona yaklaş
    const c = this.card(id);
    if (c && this.view.z < FAR_ZOOM && this.data.cards.length > FAR_MIN_CARDS) {
      const r = this.stageRect(),
        z = 0.8;
      this.setView({ z, x: r.width / 2 - (c.x + c.w / 2) * z, y: r.height / 2 - (c.y + c.h / 2) * z });
    }
    this.editing = id;
    this.editSession = fresh ? `edit:${id}` : null;
    this.emit();
  }
  stopEditing() {
    this.editing = null;
    this.endEditSession();
    this.emit();
  }

  toggleFilter(tag: string) {
    this.filter.has(tag) ? this.filter.delete(tag) : this.filter.add(tag);
    lsSet(LS_FILTER, JSON.stringify([...this.filter]));
    this.emit();
  }
  clearFilter() {
    this.filter.clear();
    lsSet(LS_FILTER, '[]');
    this.emit();
  }
  toggleSnap() {
    this.snap = !this.snap;
    lsSet(LS_SNAP, this.snap ? '1' : '0');
    this.emit();
    toast(this.snap ? 'Izgaraya hizalama açık. Alt basılıyken geçici olarak kapanır.' : 'Izgaraya hizalama kapalı.');
  }
  toggleMap() {
    this.map = !this.map;
    lsSet(LS_MAP, this.map ? '1' : '0');
    this.emit();
  }
  snapValue(v: number) {
    return Math.round(v / GRID) * GRID;
  }

  /* ================= görünüm ================= */
  setView(v: View) {
    this.view = v;
    this.emitView();
  }
  toWorld(cx: number, cy: number): [number, number] {
    const r = this.stageRect();
    return [(cx - r.left - this.view.x) / this.view.z, (cy - r.top - this.view.y) / this.view.z];
  }
  viewCenter() {
    const r = this.stageRect();
    return this.toWorld(r.left + r.width / 2, r.top + r.height / 2);
  }
  zoomAt(sx: number, sy: number, z: number) {
    z = clamp(z, 0.15, 3);
    const wx = (sx - this.view.x) / this.view.z,
      wy = (sy - this.view.y) / this.view.z;
    this.setView({ z, x: sx - wx * z, y: sy - wy * z });
  }
  zoomBy(k: number) {
    const r = this.stageRect();
    this.zoomAt(r.width / 2, r.height / 2, this.view.z * k);
  }
  fit() {
    const r = this.stageRect();
    if (!this.data.cards.length) {
      this.setView({ z: 1, x: r.width / 2, y: r.height / 2 });
      return;
    }
    let x1 = Infinity,
      y1 = Infinity,
      x2 = -Infinity,
      y2 = -Infinity;
    for (const c of this.data.cards) {
      x1 = Math.min(x1, c.x);
      y1 = Math.min(y1, c.y);
      x2 = Math.max(x2, c.x + c.w);
      y2 = Math.max(y2, c.y + c.h);
    }
    const pad = 64,
      top = 80;
    const z = clamp(Math.min((r.width - pad * 2) / (x2 - x1), (r.height - pad * 2 - top) / (y2 - y1), 1.2), 0.15, 3);
    this.setView({ z, x: r.width / 2 - ((x1 + x2) / 2) * z, y: (r.height + top) / 2 - ((y1 + y2) / 2) * z });
  }
  focusCard(id: string) {
    if (this.hidden.has(id)) {
      // Aramada bulunan kart katlanmış bir dalın içindeyse o dal(lar) açılır
      const open = this.data.cards.filter(k => k.collapsed && descendants(this.data, k.id).has(id)).map(k => k.id);
      this.change(d => ({ ...d, cards: d.cards.map(k => (open.includes(k.id) ? { ...k, collapsed: undefined } : k)) }));
    }
    const c = this.card(id);
    if (!c) return;
    this.select([id]);
    const r = this.stageRect(),
      z = Math.max(this.view.z, 0.8);
    this.setView({ z, x: r.width / 2 - (c.x + c.w / 2) * z, y: r.height / 2 - (c.y + c.h / 2) * z });
    this.flash = id;
    this.emit();
    setTimeout(() => {
      if (this.flash === id) {
        this.flash = null;
        this.emit();
      }
    }, 1200);
  }

  /* ================= yapay zekâ ================= */
  private async ai(task: string, cardId: string | null, fn: (signal: AbortSignal) => Promise<void>) {
    if (this.aiTask) {
      toast('Yapay zekâ şu an başka bir iş üzerinde. Bitmesini bekle ya da iptal et.');
      return;
    }
    if (this.readOnly) return;
    this.aiTask = task;
    this.aiCard = cardId;
    this.aiAbort = new AbortController();
    this.emit();
    toast(`${task}… Model büyükse biraz sürebilir.`);
    try {
      await fn(this.aiAbort.signal);
    } catch (e: any) {
      if (e?.name === 'AbortError') toast('İptal edildi.');
      else toast.error(e?.message || String(e));
    } finally {
      this.aiTask = '';
      this.aiCard = null;
      this.aiAbort = null;
      this.emit();
    }
  }
  cancelAi() {
    this.aiAbort?.abort();
  }

  private summary(c: Card) {
    return `[${TYPE_LABEL[c.type]?.[0] || 'Kart'}] ${cardText(c) || '(boş)'}`.slice(0, 220);
  }
  private contextFor(c: Card) {
    const kids = this.data.links
      .filter(l => l.from === c.id)
      .map(l => this.card(l.to))
      .filter(Boolean) as Card[];
    const parents = this.data.links
      .filter(l => l.to === c.id)
      .map(l => this.card(l.from))
      .filter(Boolean) as Card[];
    const lines = [`Pano: ${this.crumbs.map(x => x.name || 'Pano').join(' › ')}`, `Seçili kart: ${this.summary(c)}`];
    if (parents.length)
      lines.push(
        'Bağlı olduğu kartlar:\n' +
          parents
            .slice(0, 6)
            .map(k => '- ' + this.summary(k))
            .join('\n'),
      );
    if (kids.length)
      lines.push(
        'Zaten var olan alt fikirler (bunları tekrarlama):\n' +
          kids
            .slice(0, 25)
            .map(k => '- ' + this.summary(k))
            .join('\n'),
      );
    return lines.join('\n\n');
  }
  private placeNotes(parent: Card, texts: string[]) {
    const made: Card[] = [];
    for (const t of texts) {
      const h = Math.min(220, 70 + Math.ceil(t.length / 30) * 20);
      const prev = made[made.length - 1];
      const [x, y] = freeSpot(this.data.cards, parent.x + parent.w + 80, prev ? prev.y + prev.h + 28 : parent.y, 250, h, made);
      made.push({ id: uid(), type: 'note', x, y, w: 250, h, text: t, tags: ['YZ'] });
    }
    this.addCards(made, parent);
    return made.length;
  }

  aiIdeas(id: string, count: number, extra = '') {
    const c = this.card(id);
    if (!c) return;
    return this.ai('Fikirler üretiliyor', id, async signal => {
      const res = await aiAsk(
        `${this.contextFor(c)}\n\nBu karta bağlanacak ${count} yeni fikir üret. Her fikir tek cümle, en fazla 20 kelime olsun ve doğrudan oyuna eklenebilecek somut bir şey anlatsın.${extra ? '\nEk istek: ' + extra : ''}\nSadece JSON ver: {"ideas": ["...", "..."]}`,
        IDEAS_SCHEMA,
        signal,
      );
      const ideas = ((res.ideas || []) as unknown[])
        .map(x => String(x).trim())
        .filter(Boolean)
        .slice(0, count);
      if (!ideas.length) throw new Error('Yapay zekâ fikir üretmedi. Tekrar dene.');
      const k = this.card(id);
      if (!k) return;
      toast.success(`${this.placeNotes(k, ideas)} fikir eklendi. "YZ" etiketiyle işaretlendi.`);
    });
  }

  aiCreature(hint = '', at?: [number, number]) {
    const others = this.data.cards
      .filter(c => c.type === 'creature')
      .map(c => c.name)
      .filter(Boolean);
    return this.ai('Yaratık tasarlanıyor', null, async signal => {
      const r = await aiAsk(
        `Oyun için yeni, özgün ve sevimli bir yaratık tasarla. Var olan hiçbir markanın karakterine benzemesin.${others.length ? '\nPanoda zaten olanlar (bunlardan farklı olsun): ' + others.join(', ') : ''}${hint ? '\nİstek: ' + hint : ''}\nAlanlar: name (kısa, Türkçe, sevimli bir ad), habitat (listeden biri: ${HABITATS.join(', ')}), trait (huyu, 3-6 kelime), routine (sabah, ogle, aksam, gece için kısa eylemler), colors (3-4 adet pastel HEX renk, #RRGGBB), notes (hangi ortam kurulunca adaya gelir, neyi sever: 1-2 cümle).\nSadece JSON ver.`,
        CREATURE_SCHEMA,
        signal,
      );
      const colors = ((r.colors || []) as unknown[])
        .map(x => String(x).trim().toUpperCase())
        .filter(x => /^#[0-9A-F]{6}$/.test(x))
        .slice(0, 4);
      const a = at ? { parent: null, x: Math.round(at[0] - 130), y: Math.round(at[1] - 165) } : this.anchorFor(260, 330);
      const [x, y] = freeSpot(this.data.cards, a.x, a.y, 260, 330);
      const c: Card = {
        id: uid(),
        type: 'creature',
        x,
        y,
        w: 260,
        h: 330,
        name: String(r.name || 'Adsız').slice(0, 40),
        habitat: HABITATS.includes(r.habitat) ? r.habitat : undefined,
        trait: String(r.trait || '').slice(0, 80),
        routine: {
          sabah: String(r.routine?.sabah || ''),
          ogle: String(r.routine?.ogle || ''),
          aksam: String(r.routine?.aksam || ''),
          gece: String(r.routine?.gece || ''),
        },
        colors,
        notes: String(r.notes || '').slice(0, 400),
        tags: ['Yaratık', 'YZ'],
      };
      this.addCards([c], a.parent);
      toast.success(`Yeni yaratık: ${c.name}. Beğenmezsen geri al.`);
    });
  }

  aiTagImage(id: string) {
    const c = this.card(id);
    if (!c || c.type !== 'image' || !c.src) return;
    return this.ai('Görsel inceleniyor', id, async signal => {
      const data = await imageAsDataUrl(c.src!);
      let r;
      try {
        r = await aiAsk(
          [
            {
              type: 'text',
              text: `Bu görsel bir oyun tasarım panosunda ilham kaynağı. Ona 2-5 kısa Türkçe etiket ver; uygunsa şunlardan seç: ${this.tags.join(', ')}. Sonra oyun için ne ilham verdiğini tek cümleyle anlat. Sadece JSON ver: {"tags": [...], "description": "..."}`,
            },
            { type: 'image_url', image_url: { url: data } },
          ],
          TAG_SCHEMA,
          signal,
          800,
        );
      } catch (e: any) {
        if (e?.status) throw new Error("Seçili model görselleri anlamıyor olabilir. LM Studio'da görsel destekli (göz simgeli) bir model seç.");
        throw e;
      }
      const k = this.card(id);
      if (!k) return;
      const tags = ((r.tags || []) as unknown[])
        .map(t => String(t).trim().replace(/^#/, ''))
        .filter(t => t && t.length <= 24)
        .slice(0, 5);
      this.change(d => ({ ...d, cards: d.cards.map(x => (x.id === id ? { ...x, tags: [...new Set([...(x.tags || []), ...tags])].slice(0, 8) } : x)) }));
      if (r.description) this.placeNotes(this.card(id)!, [String(r.description).trim()]);
      toast.success(`Etiketler eklendi: ${tags.join(', ') || 'yok'}`);
    });
  }

  aiFree(q: string) {
    const one = this.sel.size === 1 ? this.card([...this.sel][0]) : undefined;
    if (one) return this.aiIdeas(one.id, 5, q);
    return this.ai('İstek yanıtlanıyor', null, async signal => {
      const res = await aiAsk(
        `Pano: ${this.crumbs.map(x => x.name || 'Pano').join(' › ')}\nİstek: ${q}\nCevabı kısa maddeler halinde ver (en fazla 6). Sadece JSON: {"ideas": ["...", "..."]}`,
        IDEAS_SCHEMA,
        signal,
      );
      const [cx, cy] = this.viewCenter();
      const anchor: Card = { id: uid(), type: 'title', x: Math.round(cx - 260), y: Math.round(cy - 28), w: 240, h: 56, text: q.slice(0, 60), tags: ['YZ'] };
      this.addCards([anchor], null);
      this.placeNotes(anchor, ((res.ideas || []) as unknown[]).map(String).filter(Boolean).slice(0, 6));
    });
  }
}

/** Mağazanın veri kanalını dinler; her değişiklikte bileşen yeniden çizilir. */
export function useBoard(store: BoardStore) {
  useSyncExternalStore(store.subscribe, () => store.version);
  return store;
}
/** Yalnızca görünüm (kaydırma, yakınlaştırma) kanalını dinler. */
export function useBoardView(store: BoardStore) {
  useSyncExternalStore(store.subscribeView, () => store.viewVersion);
  return store.view;
}
