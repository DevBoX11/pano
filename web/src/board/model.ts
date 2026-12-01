/**
 * Pano veri modeli: kart türleri, doğrulama, renk yardımcıları.
 * Biçim 3.x klasik arayüzüyle birebir aynıdır; sunucudaki veriye dokunulmadan iki taraf da okuyabilir.
 */

export type CardType =
  | 'title'
  | 'note'
  | 'image'
  | 'color'
  | 'creature'
  | 'todo'
  | 'link'
  | 'board'
  | 'frame'
  | 'draw'
  | 'chart'
  | 'category'
  | 'sub'
  | 'palette'
  | 'decision'
  | 'test';
type TodoItem = { id: string; text: string; done: boolean };
export type Routine = Partial<Record<'sabah' | 'ogle' | 'aksam' | 'gece', string>>;
/** Kalem çizgisi: noktalar kartın sol üst köşesine göredir. */
export type Stroke = { pts: [number, number, number?][]; color: string; size: number };
export type ChartKind = 'bar' | 'line' | 'area' | 'pie';
type ChartRow = { label: string; value: number };
export type ChartData = { kind: ChartKind; rows: ChartRow[] };

export type Card = {
  id: string;
  type: CardType;
  x: number;
  y: number;
  w: number;
  h: number;
  tags?: string[];
  root?: boolean;
  text?: string; // title, note, board, frame
  src?: string; // image, creature
  color?: string; // color
  name?: string; // color, creature
  colors?: string[]; // creature
  habitat?: string;
  trait?: string;
  notes?: string;
  routine?: Routine; // creature (notes: karar ve testte de)
  title?: string;
  items?: TodoItem[]; // todo, link
  url?: string;
  site?: string;
  image?: string; // link
  boardId?: number | string;
  count?: number; // board
  hue?: number; // frame
  fill?: NoteColor; // note
  strokes?: Stroke[]; // draw
  chart?: ChartData; // chart
  /* v2: tasarım kararları (bütün kart türlerinde isteğe bağlı) */
  status?: Status; // fikir → araştırılıyor → test edilecek → onaylandı → uygulandı / revizyon
  priority?: Priority;
  cat?: CategoryId; // Game Design Hub'ın altı ana kategorisinden biri
  desc?: string; // category, sub, image: kısa açıklama
  usage?: string; // color: kullanım (Gökyüzü, Çatı…)
  swatches?: Swatch[]; // palette
  result?: TestResult; // test: Unity test sonucu
  device?: string; // test: hangi cihazda / ortamda
  kind?: string; // image: referans türü (Ev mimarisi, Gün batımı ışığı…)
  collapsed?: boolean; // category, sub: altındaki dal gizli
  created?: number; // ms
  updated?: number; // ms, içerik son değiştiğinde
  task?: string; // bağlı görev (görev tahtasındaki kimlik)
};
/** Kartlar arası bağ. arrow: hedefte ok ucu, dashed: kesik çizgi, label: ortada kısa yazı. */
export type Link = { id: string; from: string; to: string; label?: string; arrow?: boolean; dashed?: boolean };
/** v: veri biçimi sürümü. 2'den itibaren sunucu eski sekmelerin kaydını reddeder (yeni alanlar silinmesin diye). */
/** Palet kartındaki tek renk. */
type Swatch = { id: string; name: string; hex: string; usage?: string };
export type TestResult = 'pending' | 'pass' | 'partial' | 'fail';
export const RESULTS: [TestResult, string, number][] = [
  ['pending', 'Bekliyor', 220],
  ['pass', 'Başarılı', 145],
  ['partial', 'Kısmen', 38],
  ['fail', 'Başarısız', 4],
];
export type BoardData = { v?: number; cards: Card[]; links: Link[] };
export const BOARD_SCHEMA = 2;

/* ---------- tasarım kararları: durum, öncelik, kategori ---------- */
export type Status = 'idea' | 'research' | 'totest' | 'approved' | 'done' | 'revise';
/** [kimlik, ad, ton, doygunluk] — küçük nokta ve hap olarak gösterilir */
export const STATUSES: [Status, string, number, number][] = [
  ['idea', 'Fikir', 220, 12],
  ['research', 'Araştırılıyor', 205, 80],
  ['totest', 'Test edilecek', 36, 90],
  ['approved', 'Onaylandı', 145, 55],
  ['done', 'Uygulandı', 172, 60],
  ['revise', 'Revizyon gerekli', 4, 75],
];
export type Priority = 'low' | 'mid' | 'high';
export const PRIORITIES: [Priority, string][] = [
  ['low', 'Düşük'],
  ['mid', 'Orta'],
  ['high', 'Yüksek'],
];
export type CategoryId = 'world' | 'art' | 'light' | 'gameplay' | 'npc' | 'tech';
/** Altı ana kategori: [kimlik, ad, ton]. Renkler aynı açıklıkta pasteller; açık ve koyu temada ayrı ışıkla çizilir. */
export const CATEGORIES: [CategoryId, string, number][] = [
  ['world', 'Dünya ve Level Tasarımı', 140],
  ['art', 'Görsel Kimlik ve Sanat', 330],
  ['light', 'Işıklandırma ve Atmosfer', 40],
  ['gameplay', 'Oynanış Sistemleri', 205],
  ['npc', 'NPC ve Yaşayan Dünya', 18],
  ['tech', 'Teknik Sistemler', 262],
];
export const statusOf = (s?: string) => STATUSES.find(x => x[0] === s);
export const categoryOf = (s?: string) => CATEGORIES.find(x => x[0] === s);
const isStatus = (v: unknown): v is Status => STATUSES.some(x => x[0] === v);
const isPriority = (v: unknown): v is Priority => PRIORITIES.some(x => x[0] === v);
const isCategory = (v: unknown): v is CategoryId => CATEGORIES.some(x => x[0] === v);
const isTime = (v: unknown): v is number => typeof v === 'number' && v > 1.5e12 && v < 4e12;

const TYPES: CardType[] = [
  'title',
  'image',
  'color',
  'note',
  'creature',
  'todo',
  'link',
  'board',
  'frame',
  'draw',
  'chart',
  'category',
  'sub',
  'palette',
  'decision',
  'test',
];

/** Yapışkan not renkleri (FigJam / Miro gibi). */
export type NoteColor = 'yellow' | 'orange' | 'pink' | 'purple' | 'blue' | 'green' | 'gray';
export const NOTE_COLORS: [NoteColor, string, number, number][] = [
  // ad, Türkçe ad, ton, doygunluk
  ['yellow', 'Sarı', 48, 100],
  ['orange', 'Turuncu', 28, 100],
  ['pink', 'Pembe', 340, 90],
  ['purple', 'Mor', 270, 75],
  ['blue', 'Mavi', 205, 90],
  ['green', 'Yeşil', 135, 55],
  ['gray', 'Gri', 220, 10],
];
export const PEN_COLORS = ['#1D1D1F', '#FF3B30', '#FF9500', '#34C759', '#007AFF', '#AF52DE'];
export const CHART_KINDS: [ChartKind, string][] = [
  ['bar', 'Sütun'],
  ['line', 'Çizgi'],
  ['area', 'Alan'],
  ['pie', 'Pasta'],
];
export const GRID = 24;
export const FRAME_HUES = [160, 200, 32, 330, 268, 95];
const BASE_TAGS: [string, number][] = [
  ['Level', 140],
  ['VFX', 275],
  ['Yaratık', 18],
  ['Ses', 205],
  ['UI', 42],
  ['Hikâye', 330],
];
export const HABITATS = ['Göl kıyısı', 'Sazlık', 'Çayır', 'Orman', 'Su altı', 'Mağara', 'Köy', 'Gökyüzü'];
export const ROUTINE: [keyof Routine, string][] = [
  ['sabah', 'Sabah'],
  ['ogle', 'Öğle'],
  ['aksam', 'Akşam'],
  ['gece', 'Gece'],
];
export const ROUTINE_HINT: Record<string, string> = {
  sabah: 'Gölde balık tutar',
  ogle: 'Ağaç altında uyur',
  aksam: 'Ateş başına gelir',
  gece: 'Ateş böceklerini kovalar',
};
export const PALETTE = ['#8FD0E0', '#6FBF73', '#F3E1B6', '#F49AA0', '#C9B6E4', '#FFB877', '#B98A5E', '#4A3B47'];
export const TYPE_LABEL: Record<CardType, [string, number]> = {
  title: ['Dal', 140],
  note: ['Not', 42],
  image: ['Görsel', 205],
  color: ['Renk', 330],
  creature: ['Yaratık', 18],
  todo: ['Liste', 100],
  link: ['Bağlantı', 230],
  board: ['Pano', 180],
  frame: ['Alan', 268],
  draw: ['Çizim', 300],
  chart: ['Grafik', 210],
  category: ['Kategori', 160],
  sub: ['Alt başlık', 200],
  palette: ['Palet', 20],
  decision: ['Karar', 250],
  test: ['Test sonucu', 172],
};

/** Kart kimliği: 10 karakter, harf ve rakam (sunucu ve klasik arayüz bu biçimi bekler). */
export const uid = () => {
  const r = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
  return r.replace(/[^a-z0-9]/gi, '').slice(-10);
};
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const safeId = (s: unknown): s is string => typeof s === 'string' && /^[\w-]{1,40}$/.test(s);

export function valid(s: any): s is BoardData {
  return !!s && Array.isArray(s.cards) && Array.isArray(s.links);
}

/** Gelen veriyi temizler: bilinmeyen türler, bozuk kimlikler ve sahipsiz bağlantılar atılır. */
export function clean(s: BoardData): BoardData {
  const cards = s.cards
    .filter(c => c && safeId(c.id) && TYPES.includes(c.type))
    .map(c => ({
      ...c,
      x: +c.x || 0,
      y: +c.y || 0,
      w: +c.w || 200,
      h: +c.h || 100,
      tags: Array.isArray(c.tags)
        ? c.tags
            .filter(t => typeof t === 'string' && t.trim())
            .map(t => t.trim().slice(0, 24))
            .slice(0, 8)
        : undefined,
      status: isStatus(c.status) ? c.status : undefined,
      priority: isPriority(c.priority) ? c.priority : undefined,
      cat: isCategory(c.cat) ? c.cat : undefined,
      collapsed: c.collapsed === true ? true : undefined,
      desc: typeof c.desc === 'string' ? c.desc.slice(0, 600) : undefined,
      notes: typeof c.notes === 'string' && c.notes ? c.notes.slice(0, 4000) : undefined,
      usage: typeof c.usage === 'string' ? c.usage.slice(0, 60) : undefined,
      kind: typeof c.kind === 'string' ? c.kind.slice(0, 60) : undefined,
      result: RESULTS.some(r => r[0] === c.result) ? c.result : undefined,
      device: typeof c.device === 'string' ? c.device.slice(0, 80) : undefined,
      swatches: Array.isArray(c.swatches)
        ? c.swatches
            .filter(w => w && safeId(w.id) && /^#[0-9A-F]{6}$/i.test(w.hex))
            .slice(0, 24)
            .map(w => ({
              id: w.id,
              hex: w.hex.toUpperCase(),
              name: String(w.name || '').slice(0, 40),
              usage: w.usage ? String(w.usage).slice(0, 60) : undefined,
            }))
        : undefined,
      task: safeId(c.task) ? c.task : undefined,
      created: isTime(c.created) ? c.created : undefined,
      updated: isTime(c.updated) ? c.updated : undefined,
    }));
  // Palet kartı içeriğini sığdıracak kadar uzun olmalı (renk satırları büyüdükçe eski kartlar kesilmesin)
  for (const c of cards) if (c.type === 'palette') c.h = Math.max(c.h, paletteHeight(c.swatches?.length || 0));
  const ids = new Set(cards.map(c => c.id));
  const links = s.links.filter(l => l && safeId(l.id) && ids.has(l.from) && ids.has(l.to));
  return { v: BOARD_SCHEMA, cards, links };
}

/** Kartların kapladığı alan. */
export function bounds(cards: Card[]) {
  let x1 = Infinity,
    y1 = Infinity,
    x2 = -Infinity,
    y2 = -Infinity;
  for (const c of cards) {
    x1 = Math.min(x1, c.x);
    y1 = Math.min(y1, c.y);
    x2 = Math.max(x2, c.x + c.w);
    y2 = Math.max(y2, c.y + c.h);
  }
  return { x1, y1, x2, y2, w: x2 - x1, h: y2 - y1 };
}

/* ---------- geometri ---------- */
export const center = (c: Card): [number, number] => [c.x + c.w / 2, c.y + c.h / 2];
export function pathD([x1, y1]: [number, number], [x2, y2]: [number, number]) {
  const dx = x2 - x1,
    dy = y2 - y1;
  if (Math.abs(dx) >= Math.abs(dy)) {
    const k = dx * 0.5;
    return `M${x1},${y1} C${x1 + k},${y1} ${x2 - k},${y2} ${x2},${y2}`;
  }
  const k = dy * 0.5;
  return `M${x1},${y1} C${x1},${y1 + k} ${x2},${y2 - k} ${x2},${y2}`;
}
/**
 * Bağın çizimi: kaynağın ortasından hedefe yumuşak eğri. Ok uçlu bağ hedefin kenarında biter (ok kartın altında kalmasın).
 * mid: eğrinin ortası (etiket buraya yazılır).
 */
export function linkGeom(a: Card, b: Card, arrow?: boolean) {
  const [x1, y1] = center(a);
  let [x2, y2] = center(b);
  const dx = x2 - x1,
    dy = y2 - y1,
    horiz = Math.abs(dx) >= Math.abs(dy);
  if (arrow) {
    if (horiz) x2 = dx > 0 ? b.x - 4 : b.x + b.w + 4;
    else y2 = dy > 0 ? b.y - 4 : b.y + b.h + 4;
  }
  const k = horiz ? (x2 - x1) * 0.5 : (y2 - y1) * 0.5;
  const c1: [number, number] = horiz ? [x1 + k, y1] : [x1, y1 + k],
    c2: [number, number] = horiz ? [x2 - k, y2] : [x2, y2 - k];
  const d = `M${x1},${y1} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${x2},${y2}`;
  const mid: [number, number] = [(x1 + 3 * c1[0] + 3 * c2[0] + x2) / 8, (y1 + 3 * c1[1] + 3 * c2[1] + y2) / 8];
  return { d, mid };
}
export const insideFrame = (k: Card, f: Card) => {
  const [cx, cy] = center(k);
  return cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h;
};
export const todoHeight = (c: Card) => 76 + Math.max(1, (c.items || []).length) * 27;

/** Dikdörtgeni, hiçbir kartla çakışmayana kadar aşağı kaydırır (çerçeveler sayılmaz). */
export function freeSpot(cards: Card[], x: number, y: number, w: number, h: number, extra: Card[] = []): [number, number] {
  const others = [...cards.filter(k => k.type !== 'frame'), ...extra];
  for (let i = 0; i < 300; i++) {
    const hit = others.find(k => x < k.x + k.w + 16 && x + w + 16 > k.x && y < k.y + k.h + 28 && y + h + 28 > k.y);
    if (!hit) break;
    y = hit.y + hit.h + 28;
  }
  return [Math.round(x), Math.round(y)];
}

/* ---------- metin ve etiketler ---------- */
/**
 * Süzgeç üç çeşit anahtar taşır: etiket ("Level"), durum ("durum:approved") ve kategori ("kat:world").
 * Aynı çeşit içinde biri yeter (veya), çeşitler arasında hepsi tutmalı (ve). true: kart soluklaşır.
 */
export function isFiltered(c: Card, filter: Set<string>) {
  if (!filter.size) return false;
  let tags = false,
    st = false,
    cat = false;
  for (const f of filter) {
    if (f.startsWith('durum:')) st = true;
    else if (f.startsWith('kat:')) cat = true;
    else tags = true;
  }
  if (tags && !(c.tags || []).some(t => filter.has(t))) return true;
  if (st && !filter.has('durum:' + (c.status || ''))) return true;
  if (cat && !filter.has('kat:' + (c.cat || ''))) return true;
  return false;
}

export function cardText(c: Card) {
  const parts = [
    c.text,
    c.name,
    c.title,
    c.trait,
    c.notes,
    c.habitat,
    c.url,
    c.site,
    c.type === 'color' ? `${c.name || colorName(c.color || '')} ${c.color}` : '',
  ];
  for (const t of c.tags || []) parts.push(t);
  for (const it of c.items || []) parts.push(it.text);
  for (const v of Object.values(c.routine || {})) parts.push(v);
  for (const r of c.chart?.rows || []) parts.push(r.label);
  for (const w of c.swatches || []) parts.push(w.name, w.hex, w.usage);
  parts.push(c.usage, c.kind, c.device, RESULTS.find(r => r[0] === c.result)?.[1]);
  parts.push(c.desc, statusOf(c.status)?.[1], categoryOf(c.cat)?.[1]);
  return parts.filter(Boolean).join(' · ');
}
export function tagHue(t: string) {
  const b = BASE_TAGS.find(x => x[0] === t);
  if (b) return b[1];
  let h = 0;
  for (const ch of t) h = (h * 31 + (ch.codePointAt(0) || 0)) % 360;
  return h;
}
export function allTags(cards: Card[]) {
  const set = new Set(BASE_TAGS.map(x => x[0]));
  for (const c of cards) for (const t of c.tags || []) set.add(t);
  return [...set];
}
export const hostOf = (u?: string) => {
  try {
    return new URL(u || '').hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
export function normUrl(u: string) {
  u = String(u || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  try {
    const x = new URL(u);
    return /^https?:$/.test(x.protocol) && x.hostname.includes('.') ? x.href : '';
  } catch {
    return '';
  }
}
export const ytId = (u: string) => {
  const m = String(u).match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
};

/* ---------- renkler ---------- */
export const hexRgb = (hx: string): [number, number, number] => {
  const m = String(hx)
    .replace('#', '')
    .match(/^([0-9a-f]{6})$/i);
  const n = m ? parseInt(m[1], 16) : 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgbHex = ([r, g, b]: number[]) =>
  '#' +
  [r, g, b]
    .map(v =>
      Math.round(clamp(v, 0, 255))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase();
const dist2 = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
function rgbToHsl([r, g, b]: number[]): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn,
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hh * 60, s, l];
}

/** Renge Türkçe bir ad verir: "Pastel Mavi", "Koyu Yeşil", "Kum"… */
export function colorName(hx: string) {
  const [hh, s, l] = rgbToHsl(hexRgb(hx));
  if (s < 0.12 || l > 0.94 || l < 0.07) return l > 0.9 ? 'Beyaz' : l < 0.14 ? 'Siyah' : l > 0.62 ? 'Açık Gri' : l < 0.34 ? 'Koyu Gri' : 'Gri';
  const names: [number, string][] = [
    [12, 'Kırmızı'],
    [40, 'Turuncu'],
    [64, 'Sarı'],
    [90, 'Fıstık Yeşili'],
    [155, 'Yeşil'],
    [190, 'Turkuaz'],
    [245, 'Mavi'],
    [285, 'Mor'],
    [330, 'Pembe'],
    [361, 'Kırmızı'],
  ];
  let base = names.find(n => hh < n[0])![1];
  if ((base === 'Turuncu' || base === 'Sarı') && l < 0.42 && s < 0.7) base = 'Kahverengi';
  if (base === 'Turuncu' && l > 0.78) base = 'Şeftali';
  if (base === 'Sarı' && l > 0.82 && s < 0.7) base = 'Kum';
  const pre = l > 0.8 ? 'Pastel ' : l > 0.64 ? 'Açık ' : l < 0.3 ? 'Koyu ' : '';
  return base === 'Şeftali' || base === 'Kum' ? base : pre + base;
}

export function loadImg(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

/** Görselin ana renklerini bulur (renk kutuları + k-ortalamalar), açıktan koyuya sıralı HEX listesi. */
export async function extractPalette(src: string, k = 5): Promise<string[]> {
  const img = await loadImg(src);
  const w = img.naturalWidth || 64,
    hgt = img.naturalHeight || 64,
    sc = 80 / Math.max(w, hgt);
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w * sc));
  cv.height = Math.max(1, Math.round(hgt * sc));
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
  const px: number[][] = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) px.push([d[i], d[i + 1], d[i + 2]]);
  if (!px.length) return [];
  const bins = new Map<number, number[]>();
  for (const q of px) {
    const key = ((q[0] >> 4) << 8) | ((q[1] >> 4) << 4) | (q[2] >> 4);
    const b = bins.get(key) || [0, 0, 0, 0];
    b[0] += q[0];
    b[1] += q[1];
    b[2] += q[2];
    b[3]++;
    bins.set(key, b);
  }
  const ranked = [...bins.values()].sort((a, b) => b[3] - a[3]).map(b => [b[0] / b[3], b[1] / b[3], b[2] / b[3]]);
  const cents: number[][] = [];
  for (const c of ranked) {
    if (cents.every(o => dist2(o, c) > 900)) cents.push(c);
    if (cents.length >= k + 2) break;
  }
  if (!cents.length) cents.push(ranked[0]);
  const assign = new Uint16Array(px.length);
  for (let it = 0; it < 6; it++) {
    const sum = cents.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < px.length; i++) {
      let bi = 0,
        bm = Infinity;
      for (let ci = 0; ci < cents.length; ci++) {
        const dd = dist2(px[i], cents[ci]);
        if (dd < bm) {
          bm = dd;
          bi = ci;
        }
      }
      assign[i] = bi;
      const sm = sum[bi];
      sm[0] += px[i][0];
      sm[1] += px[i][1];
      sm[2] += px[i][2];
      sm[3]++;
    }
    sum.forEach((sm, ci) => {
      if (sm[3]) cents[ci] = [sm[0] / sm[3], sm[1] / sm[3], sm[2] / sm[3]];
    });
  }
  const counts = cents.map(c => ({ c, n: 0 }));
  for (const a of assign) counts[a].n++;
  counts.sort((a, b) => b.n - a.n);
  const out: number[][] = [];
  for (const { c, n } of counts) {
    if (n < px.length * 0.015 || out.some(o => dist2(o, c) < 676)) continue;
    out.push(c);
    if (out.length >= k) break;
  }
  out.sort((a, b) => rgbToHsl(b)[2] - rgbToHsl(a)[2]);
  return out.map(rgbHex);
}

/* ---------- örnek pano (ilk açılış) ---------- */
const svgData = (s: string) => 'data:image/svg+xml,' + encodeURIComponent(s);
export function seed(): BoardData {
  const sunset = svgData(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 170"><rect width="260" height="170" fill="#F6C7A4"/><rect width="260" height="60" fill="#EFA89A"/><circle cx="168" cy="92" r="24" fill="#FFE2A6"/><rect y="96" width="260" height="74" fill="#7DB4C2"/><path d="M0 96h96c-10-6-30-10-50-8S8 92 0 92z" fill="#5F8A43"/></svg>',
  );
  const night = svgData(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 170"><rect width="260" height="170" fill="#22324A"/><rect y="104" width="260" height="66" fill="#1A4250"/><circle cx="208" cy="40" r="16" fill="#F4EBC8"/><circle cx="214" cy="36" r="14" fill="#22324A"/><g fill="#FFE68A"><circle cx="46" cy="72" r="3"/><circle cx="82" cy="58" r="2.5"/><circle cx="120" cy="84" r="3"/></g></svg>',
  );
  const cards: Card[] = [
    { id: 'root', type: 'title', root: true, x: -130, y: -36, w: 260, h: 72, text: 'Oyun fikri' },
    { id: 'lvl', type: 'title', x: -640, y: -330, w: 230, h: 56, text: 'Level tasarımı' },
    { id: 'vfx', type: 'title', x: 410, y: -330, w: 230, h: 56, text: 'Görsel efektler' },
    { id: 'pal', type: 'title', x: -115, y: 190, w: 230, h: 56, text: 'Renk paleti' },
    { id: 'img1', type: 'image', x: -655, y: -240, w: 260, h: 170, src: sunset },
    { id: 'img2', type: 'image', x: 395, y: -240, w: 260, h: 170, src: night },
  ];
  const links: Link[] = [
    { id: 'l1', from: 'root', to: 'lvl' },
    { id: 'l2', from: 'root', to: 'vfx' },
    { id: 'l3', from: 'root', to: 'pal' },
    { id: 'l4', from: 'lvl', to: 'img1' },
    { id: 'l5', from: 'vfx', to: 'img2' },
  ];
  PALETTE.slice(0, 5).forEach((color, i) => {
    cards.push({ id: 'c' + i, type: 'color', x: -330 + i * 136, y: 290, w: 120, h: 132, color });
    links.push({ id: 'lc' + i, from: 'pal', to: 'c' + i });
  });
  return { cards, links };
}

/* ---------- dal katlama ---------- */
/** Katlanmış kartların altındaki (bağlantı yönünde ulaşılan) kartlar. Katlanan kartın kendisi ve ataları görünür kalır. */
export function hiddenCards(d: BoardData): Set<string> {
  const roots = d.cards.filter(c => c.collapsed);
  const hidden = new Set<string>();
  if (!roots.length) return hidden;
  const out = new Map<string, string[]>();
  for (const l of d.links) {
    const a = out.get(l.from);
    if (a) a.push(l.to);
    else out.set(l.from, [l.to]);
  }
  for (const r of roots) {
    const stack = [...(out.get(r.id) || [])],
      seen = new Set([r.id]);
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      hidden.add(id);
      stack.push(...(out.get(id) || []));
    }
  }
  return hidden;
}
/** Bir kartın bağlantı yönünde altındaki bütün kartlar. */
export function descendants(d: BoardData, id: string): Set<string> {
  const out = new Map<string, string[]>();
  for (const l of d.links) {
    const a = out.get(l.from);
    if (a) a.push(l.to);
    else out.set(l.from, [l.to]);
  }
  const seen = new Set<string>(),
    stack = [...(out.get(id) || [])];
  while (stack.length) {
    const k = stack.pop()!;
    if (k === id || seen.has(k)) continue;
    seen.add(k);
    stack.push(...(out.get(k) || []));
  }
  return seen;
}

/* ---------- şablon: Game Design Hub ---------- */
export const HUB_TREE: [CategoryId, string[]][] = [
  [
    'world',
    [
      'Ada haritası',
      'Bölgeler',
      'Arazi yapısı',
      'Orman ve bitki yoğunluğu',
      'Yol ve patika sistemi',
      'Ev ve bina yerleşimi',
      'Bahçe ve tarla alanları',
      'Kamera açısı',
      'Görsel ölçek',
      'Bölge geçişleri',
    ],
  ],
  [
    'art',
    [
      'Ana renk paleti',
      'Doğa renkleri',
      'Mimari renkleri',
      'Asset referansları',
      'Texture ve materyaller',
      'Low-poly modelleme kuralları',
      'Karakter tasarımı',
      'Çevre objeleri',
      'Görsel tutarlılık kuralları',
    ],
  ],
  [
    'light',
    [
      'Sabah ışığı',
      'Öğle ışığı',
      'Gün batımı',
      'Gece atmosferi',
      'Güneş rengi',
      'Gölge kalitesi',
      'Ortam aydınlatması',
      'Yerel ışık kaynakları',
      'Hava durumu fikirleri',
      'Unity URP performans hedefleri',
    ],
  ],
  [
    'gameplay',
    [
      'İnşaat ve yerleştirme',
      'Tarım',
      'Envanter',
      'Ekonomi',
      'Alışveriş',
      'Posta kutusu ve teslimat',
      'Güneş paneli',
      'Etkileşim sistemi',
      'Oyuncu ilerlemesi',
    ],
  ],
  [
    'npc',
    [
      'NPC günlük rutinleri',
      'NPC etkileşimleri',
      'Rastgele görevler',
      'Hafta sonu etkinlikleri',
      'Festivaller',
      'NPC ilişkileri',
      'Çevreye tepki veren karakterler',
      'Kasaba yaşamı',
    ],
  ],
  ['tech', ['Unity mimarisi', 'Save/Load', 'Mobil optimizasyon', 'Asset doğrulama', 'Backend entegrasyonu', 'Telemetri', 'Testler', 'Sürüm planlaması']],
];

/**
 * Merkezde proje kartı, iki yanda üçer kategori, her kategorinin dış yanında alt başlıklar.
 * Yerleşim zihin haritası gibi: sol kategorilerin alt başlıkları solda, sağdakilerin sağda.
 */
export function hubBoard(now = Date.now()): BoardData {
  const SUB_W = 250,
    SUB_H = 44,
    GAP = 12,
    CAT_W = 300,
    CAT_H = 92,
    ROW = 640;
  const cards: Card[] = [{ id: 'hub', type: 'title', root: true, x: -190, y: -40, w: 380, h: 80, text: 'GAME DESIGN HUB', created: now }];
  const links: Link[] = [];
  HUB_TREE.forEach(([cat, subs], i) => {
    const left = i < 3,
      row = i % 3;
    const cy = (row - 1) * ROW;
    const cx = left ? -720 - CAT_W : 720;
    const cid = 'cat' + cat;
    cards.push({ id: cid, type: 'category', cat, x: cx, y: cy - CAT_H / 2, w: CAT_W, h: CAT_H, text: categoryOf(cat)![1], created: now });
    links.push({ id: 'l' + cid, from: 'hub', to: cid });
    const total = subs.length * SUB_H + (subs.length - 1) * GAP;
    const sx = left ? cx - 120 - SUB_W : cx + CAT_W + 120;
    subs.forEach((name, k) => {
      const id = `s${cat}${k}`;
      cards.push({ id, type: 'sub', cat, x: sx, y: Math.round(cy - total / 2 + k * (SUB_H + GAP)), w: SUB_W, h: SUB_H, text: name, created: now });
      links.push({ id: 'l' + id, from: cid, to: id });
    });
    // Sanat kategorisinde "Ana renk paleti"nin yanına başlangıç paletleri (öneri olarak)
    if (cat === 'art') {
      const ph = paletteHeight(4),
        px = sx - 80 - 340;
      STARTER_PALETTES.forEach(([title, cols], k) => {
        const id = 'pal' + k;
        cards.push({
          id,
          type: 'palette',
          cat: 'art',
          status: 'idea',
          x: px,
          y: Math.round(cy - ph - 10 + k * (ph + 20)),
          w: 340,
          h: ph,
          title,
          desc: 'Başlangıç önerisi; kesinleşmiş tasarım kararı değil.',
          created: now,
          swatches: cols.map(([name, hex, usage], j) => ({ id: `${id}c${j}`, name, hex, usage })),
        });
        links.push({ id: 'l' + id, from: `s${cat}0`, to: id });
      });
    }
  });
  return { v: BOARD_SCHEMA, cards, links };
}

/* ---------- renk paletleri ---------- */
export const rgbText = (hx: string) => {
  const [r, g, b] = hexRgb(hx);
  return `${r}, ${g}, ${b}`;
};
export const normHex = (v: string) => {
  const m = v
    .trim()
    .replace(/^#/, '')
    .match(/^([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (!m) return null;
  const h =
    m[1].length === 3
      ? m[1]
          .split('')
          .map(x => x + x)
          .join('')
      : m[1];
  return '#' + h.toUpperCase();
};
/** Önerilen kullanım alanları (serbest yazılabilir). */
export const COLOR_USES = [
  'Gökyüzü',
  'Su',
  'Çimen',
  'Yaprak',
  'Toprak',
  'Güneş ışığı',
  'Çatı',
  'Ahşap',
  'Duvar',
  'Pencere',
  'Çiçek',
  'Arayüz',
  'Vurgu',
  'Gölge',
];
/** Başlangıç paletleri: düzenlenebilir öneriler, kesin karar değil. */
export const STARTER_PALETTES: [string, [string, string, string][]][] = [
  [
    'Doğa ve çevre',
    [
      ['Açık mavi', '#8FD0E0', 'Gökyüzü'],
      ['Çimen', '#6FBF73', 'Çimen'],
      ['Soft güneş sarısı', '#F3E1B6', 'Güneş ışığı'],
      ['Tarla toprağı', '#C9A27E', 'Toprak'],
    ],
  ],
  [
    'Mimari ve vurgu',
    [
      ['Çatı kırmızısı', '#C74D43', 'Çatı'],
      ['Ahşap', '#95613D', 'Ahşap'],
      ['Pencere mavisi', '#376A9C', 'Pencere'],
      ['Çiçek pembesi', '#F49AA0', 'Çiçek'],
    ],
  ],
];
/** Palet kartının yüksekliği: başlık + iki sütunlu renk satırları. */
export const paletteHeight = (n: number) => 58 + Math.ceil(Math.max(n, 1) / 2) * 82 + 12;

/* ---------- görsel referanslar ---------- */
export const REF_KINDS = [
  'Ev mimarisi',
  'Low-poly ağaçlar',
  'Yol ve taş dokuları',
  'Gün batımı ışığı',
  'Gece ışıklandırması',
  'NPC karakterleri',
  'Kamera açıları',
  'Mobil oyun arayüzleri',
];

/* ---------- Referans → Karar → Test zinciri ---------- */
/** Referans sayılan kart türleri: bir karara dayanak olabilecek her şey. */
export const REF_TYPES: CardType[] = ['image', 'link', 'palette', 'color', 'note'];
export type Chain = { refs: Card[]; decisions: Card[]; tests: Card[] };
/** Bir kartın doğrudan bağlı olduğu referanslar, kararlar ve testler (bağlantının yönü fark etmez). */
export function chainOf(d: BoardData, id: string): Chain {
  const by = new Map(d.cards.map(c => [c.id, c]));
  const out: Chain = { refs: [], decisions: [], tests: [] };
  const seen = new Set<string>();
  for (const l of d.links) {
    const other = l.from === id ? l.to : l.to === id ? l.from : null;
    if (!other || seen.has(other)) continue;
    seen.add(other);
    const c = by.get(other);
    if (!c) continue;
    if (c.type === 'decision') out.decisions.push(c);
    else if (c.type === 'test') out.tests.push(c);
    else if (REF_TYPES.includes(c.type)) out.refs.push(c);
  }
  return out;
}
/** Bağlantı zincirin bir halkası mı: referans ↔ karar ya da karar ↔ test. Böyle bağlar oklu ve renkli çizilir. */
export function isFlowLink(a: Card, b: Card) {
  const pair = (x: Card, y: Card) => (REF_TYPES.includes(x.type) && y.type === 'decision') || (x.type === 'decision' && y.type === 'test');
  return pair(a, b) || pair(b, a);
}

/* ---------- kamera ve görsel ölçek bölümü ---------- */
export const CAMERA_TOPICS: [string, string][] = [
  ['Kamera yüksekliği', 'Oyuncunun kaç metre üstünde? Örnek: 9 m'],
  ['Kamera uzaklığı', 'Oyuncuya uzaklık ve yakınlaştırma sınırları. Örnek: 12–18 m'],
  ['Görüş açısı (FOV)', 'Dikey görüş açısı. Örnek: 35° (izometriğe yakın) / 50°'],
  ['Oyuncu ve bina ölçek ilişkisi', 'Karakter boyu, kapı ve tavan yüksekliği oranı. Örnek: 1.6 m / 2.2 m / 3 m'],
  ['Mobil ekran görünürlüğü', 'Telefonda kaç kare ada görünür, yazılar okunur mu?'],
  ['Dokunmatik etkileşim alanları', 'Dokunma hedefi en az 44×44 pt; yakın objeler arasında boşluk'],
];

/* ---------- kararlar paneli ---------- */
export type DecisionQuery = { q?: string; status?: Status | ''; cat?: CategoryId | ''; priority?: Priority | '' };
const fold = (s: string) => s.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
/** Karar kartlarını süzer; en son güncellenen en üstte. Arama başlık, gerekçe ve etiketlerde yapılır. */
export function listDecisions(d: BoardData, f: DecisionQuery = {}) {
  const q = fold((f.q || '').trim());
  return d.cards
    .filter(c => c.type === 'decision')
    .filter(c => (!f.status || c.status === f.status) && (!f.cat || c.cat === f.cat) && (!f.priority || c.priority === f.priority))
    .filter(c => !q || fold([c.text, c.desc, c.notes, ...(c.tags || [])].filter(Boolean).join(' ')).includes(q))
    .sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0));
}

/** Bu yakınlığın altında kart içleri sadeleşir (uzaktan bakış). */
export const FAR_ZOOM = 0.35;
/** Sadeleştirme yalnızca bu kadardan çok kartı olan panolarda devreye girer; küçük panolar uzaktan da tam görünür. */
export const FAR_MIN_CARDS = 250;

/* ---------- görünür alan (culling) ---------- */
export type Rect = { x1: number; y1: number; x2: number; y2: number };
const STEP = 400;
/** Ekranın dünya koordinatlarındaki alanı: yarım ekran pay eklenir ve 400 birimlik adımlara yuvarlanır.
 *  Böylece kaydırırken her karede değil, ancak yeni bir bölgeye geçince yeniden çizilir. */
export function cullRect(v: { x: number; y: number; z: number }, w: number, h: number): Rect {
  const mx = Math.max(300, w / v.z / 2),
    my = Math.max(300, h / v.z / 2);
  const x1 = -v.x / v.z - mx,
    y1 = -v.y / v.z - my,
    x2 = (w - v.x) / v.z + mx,
    y2 = (h - v.y) / v.z + my;
  return { x1: Math.floor(x1 / STEP) * STEP, y1: Math.floor(y1 / STEP) * STEP, x2: Math.ceil(x2 / STEP) * STEP, y2: Math.ceil(y2 / STEP) * STEP };
}
export const hits = (r: Rect, x1: number, y1: number, x2: number, y2: number) => x2 >= r.x1 && x1 <= r.x2 && y2 >= r.y1 && y1 <= r.y2;
