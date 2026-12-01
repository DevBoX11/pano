/**
 * Oyun tasarım belgesi (GDD) — klasik arayüzle aynı veri biçimi (pano_docs, belge 1).
 * Bölümlerin yanında tasarımcı araçları: sütunlar, özellik kartları, oyuncu deneyimi, denge tabloları, ekonomi simülasyonu,
 * içerik bütçesi, karar kaydı, benzer oyunlar ve sözlük. Yeni alanların hepsi isteğe bağlıdır; eski belgeler bozulmaz.
 */
import { safeId, uid } from './utils';

export type SecStatus = 'empty' | 'draft' | 'review' | 'done';
export type Score = 0 | 1 | 2;
type Accept = { id: string; text: string; task?: string };
/** Özellik kartı: tasarımcının bir özelliği tanımladığı yapı */
export type Feature = {
  fantasy: string;
  goal: string;
  rules: string;
  edges: string;
  tuning: string;
  success: string;
  score: Record<string, Score>;
  scope: '' | 'later' | 'cut';
  risk: Score;
  riskNote: string;
  accept: Accept[];
};
export type Section = { id: string; title: string; hint: string; status: SecStatus; body: string; kind?: 'feature'; feature?: Feature; updated?: string };
export type Pillar = { id: string; name: string; desc: string };
export type DecisionStatus = 'open' | 'decided' | 'revisit';
export type Decision = {
  id: string;
  title: string;
  why: string;
  alts: string;
  status: DecisionStatus;
  date: string;
  sec: string;
  card?: { board: number; id: string };
};
export type Comp = { id: string; name: string; take: string; differ: string; dossier?: Dossier };
/** Araştırma ajanının bir oyun için topladığı dosya. Adımlar ayrı ayrı dolar; yarıda kalan araştırma devam ettirilebilir. */
export type DossierStep = 'card' | 'mechanics' | 'players' | 'editor' | 'lessons';
export type Dossier = {
  at: string;
  steps: Partial<Record<DossierStep, Json>>;
  sources: { title: string; uri: string }[];
  queries: string[];
  entry: string;
  /** Web araması yapılamadan (ücretsiz katman) modelin kendi bilgisiyle yazılan adımlar */
  offline?: DossierStep[];
};
export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
export const DOSSIER_STEPS: [DossierStep, string, string][] = [
  ['card', 'Künye', 'Mağaza sayfaları ve oynanış süresi araştırılıyor'],
  ['mechanics', 'Mekanikler', 'Oynanış, sistemler ve ekonomi inceleniyor'],
  ['players', 'Oyuncular ne diyor', 'Steam, App Store, Reddit ve incelemeler okunuyor'],
  ['editor', 'Editör yorumu', 'Değerlendirme yazılıyor'],
  ['lessons', 'Bizim oyun için dersler', 'Oyunumuz için çıkarımlar yazılıyor'],
];
type Term = { id: string; term: string; def: string };
type Step = { id: string; title: string; learn: string; feel: string; min: number };
export type Period = 'session' | 'day' | 'week' | 'season';
type Hook = { id: string; text: string; period: Period };
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
type SeasonEvent = { id: string; season: Season; text: string };
export type ColType = 'text' | 'number' | 'bool' | 'season' | 'formula';
export type Col = { key: string; name: string; type: ColType; formula?: string };
export type Cell = string | number | boolean;
export type Row = { id: string; [k: string]: Cell };
export type Table = { id: string; name: string; unity: string; cols: Col[]; rows: Row[] };
type Income = { id: string; name: string; amount: number; growth: number };
type Unlock = { id: string; name: string; cost: number; target: number };
export type Economy = { sessions: number; days: number; income: Income[]; unlocks: Unlock[] };
type ContentLine = { id: string; name: string; target: number; done: number; size: 'S' | 'M' | 'L' | 'XL'; table: string };
export type Gdd = {
  v: 1;
  title: string;
  sections: Section[];
  pillars?: Pillar[];
  decisions?: Decision[];
  comps?: Comp[];
  glossary?: Term[];
  onboarding?: Step[];
  hooks?: Hook[];
  seasons?: SeasonEvent[];
  tables?: Table[];
  economy?: Economy;
  content?: ContentLine[];
  tagline?: string;
};

export const STATUS: [SecStatus, string][] = [
  ['empty', 'Boş'],
  ['draft', 'Taslak'],
  ['review', 'İncelemede'],
  ['done', 'Tamam'],
];
export const statusLabel = (k: string) => (STATUS.find(x => x[0] === k) || STATUS[0])[1];
export const STATUS_SCORE: Record<SecStatus, number> = { empty: 0, draft: 1 / 3, review: 2 / 3, done: 1 };
export const PERIODS: [Period, string][] = [
  ['session', 'Her oturumda'],
  ['day', 'Her gün'],
  ['week', 'Her hafta'],
  ['season', 'Her mevsim'],
];
export const SEASONS: [Season, string, string][] = [
  ['spring', 'İlkbahar', '🌸'],
  ['summer', 'Yaz', '☀️'],
  ['autumn', 'Sonbahar', '🍂'],
  ['winter', 'Kış', '❄️'],
];
export const DSTATUS: [DecisionStatus, string][] = [
  ['open', 'Açık soru'],
  ['decided', 'Karar verildi'],
  ['revisit', 'Yeniden bakılacak'],
];
export const COL_TYPES: [ColType, string][] = [
  ['text', 'Metin'],
  ['number', 'Sayı'],
  ['bool', 'Evet/Hayır'],
  ['season', 'Mevsim'],
  ['formula', 'Hesap'],
];
export const RISKS: [Score, string][] = [
  [0, 'Düşük'],
  [1, 'Orta'],
  [2, 'Yüksek'],
];
export const REVIEW_CHECKS = [
  'Okuyan biri ne yapılacağını anlıyor mu?',
  'En az bir tasarım sütununa hizmet ediyor mu?',
  'Kapsamı belli mi (çıkışta mı, sonra mı)?',
  'Açık sorular karar kaydına taşındı mı?',
];

const DOC_TEMPLATE: [string, string, string][] = [
  ['ozet', 'Özet', 'Oyunu iki üç cümleyle anlat. Tür ne, oyuncu ne yapıyor, onu özel kılan ne?'],
  ['vizyon', 'Vizyon ve tasarım sütunları', 'Oyuncu ne hissetmeli? Her kararı yönlendirecek 3-4 temel ilke neler?'],
  ['kitle', 'Hedef kitle ve platformlar', 'Kim oynayacak? Hangi cihazlar, hangi ülkeler ve diller?'],
  ['dongu', 'Temel oyun döngüsü', 'Oyuncunun bir oturumda tekrar tekrar yaptığı şey ne? 5 dakikalık, bir günlük ve bir haftalık döngüler.'],
  ['mekanik', 'Mekanikler', 'Toplama, kurma, savaş, keşif… Her mekanik nasıl çalışır, neyi ödüllendirir?'],
  [
    'yaratik',
    'Karakterler',
    'Hangi karakterler ya da yaratıklar var, oyuncuyla nasıl ilişki kurar, ne ister? “Panodan ekle” ile yaratık kartlarını buraya aktarabilirsin.',
  ],
  ['dunya', 'Dünya ve harita', 'Dünya nasıl görünüyor? Hangi yerler var, nereden ilham alıyor? Bölgeler hangi sırayla açılır?'],
  ['zaman', 'Zaman, mevsim ve hava', 'Gerçek saat nasıl işliyor? Gece-gündüz, mevsimler, yağmur ve sis oyunu nasıl değiştiriyor?'],
  ['ekonomi', 'Ekonomi ve ilerleme', 'Para birimi, eşyalar, açılan içerikler. Oyuncu neden her gün geri döner?'],
  ['gorsel', 'Görsel stil ve renk paleti', 'Sanat yönü, ilham kaynakları, renk paleti. “Panodan ekle” ile renk kartlarını aktarabilirsin.'],
  ['ses', 'Ses ve müzik', 'Müziğin havası, doğa ve yaratık sesleri. Günün saatine göre değişiyor mu?'],
  ['arayuz', 'Arayüz ve kontroller', 'Dokunmatik kontroller, menüler, kamera. Tek elle oynanabiliyor mu?'],
  ['teknik', 'Teknik plan', 'Motor, araçlar, hedef cihazlar, performans hedefleri, kayıt sistemi.'],
  ['fiyat', 'Fiyat ve para kazanma', 'Fiyat modeli, bölgesel fiyatlar, uygulama içi satın alma olacak mı?'],
  ['pazarlama', 'Pazarlama ve çıkış', 'Nasıl duyurulacak? Hangi kanallar, ne kadar bütçe, çıkış planı ne?'],
  ['takvim', 'Takvim, kilometre taşları ve riskler', 'Prototip, dikey kesit, beta ve çıkış tarihleri. En büyük riskler ve açık sorular.'],
];
/** Yeni belgede bölümler boş başlar; ipuçları ne yazılacağını söyler. */
const DOC_PREFILL: Record<string, string> = {};

export const emptyFeature = (): Feature => ({
  fantasy: '',
  goal: '',
  rules: '',
  edges: '',
  tuning: '',
  success: '',
  score: {},
  scope: '',
  risk: 0,
  riskNote: '',
  accept: [],
});

/* ---------- Başlangıç içerikleri (eski belgelerde alan yoksa bir kez gelir): boş, yalnız bir örnek tablo ---------- */
const seedPillars = (): Pillar[] => [];
const seedOnboarding = (): Step[] => [];
const seedHooks = (): Hook[] => [];
const seedSeasons = (): SeasonEvent[] => [];
const col = (key: string, name: string, type: ColType, formula?: string): Col => ({ key, name, type, ...(formula ? { formula } : {}) });
const seedTables = (): Table[] => [
  {
    id: 't-esya',
    name: 'Eşyalar',
    unity: 'Items',
    cols: [
      col('ad', 'Ad', 'text'),
      col('kategori', 'Kategori', 'text'),
      col('fiyat', 'Fiyat', 'number'),
      col('ortam', 'Ortam puanı', 'number'),
      col('verim', 'Puan / 100 para', 'formula', 'ortam / fiyat * 100'),
    ],
    rows: [
      { id: 'r1', ad: 'Örnek eşya', kategori: 'Mobilya', fiyat: 120, ortam: 3 },
      { id: 'r2', ad: 'Örnek eşya 2', kategori: 'Işık', fiyat: 200, ortam: 5 },
    ],
  },
];
const seedEconomy = (): Economy => ({ sessions: 2, days: 60, income: [], unlocks: [] });
const seedContent = (): ContentLine[] => [];

export function gddTemplate(title?: string): Gdd {
  return {
    v: 1,
    title: title || 'Oyun tasarım belgesi',
    sections: DOC_TEMPLATE.map(([sid, t, hint]) => ({ id: sid, title: t, hint, status: DOC_PREFILL[sid] ? 'draft' : 'empty', body: DOC_PREFILL[sid] || '' })),
    pillars: seedPillars(),
    decisions: [],
    comps: [],
    glossary: [],
    onboarding: seedOnboarding(),
    hooks: seedHooks(),
    seasons: seedSeasons(),
    tables: seedTables().map(computeTable),
    economy: seedEconomy(),
    content: seedContent(),
    tagline: '',
  };
}

/* ---------- formül: + - * / ( ) sayılar, sütun anahtarları, min/max/round ---------- */
/** Hesap sütununun formülünü satır için çözer. Hatalıysa null. eval kullanılmaz. */
export function evalFormula(src: string, row: Record<string, Cell>): number | null {
  const toks = src.match(/\d+(?:[.,]\d+)?|[a-zçğıöşü_][\wçğıöşü]*|[-+*/(),]/giu);
  if (!toks || toks.join('') !== src.replace(/\s+/g, '')) return null;
  let i = 0;
  const num = (v: Cell | undefined) => (typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : Number(String(v ?? '').replace(',', '.')));
  const expr = (): number => {
    let v = term();
    while (toks[i] === '+' || toks[i] === '-') {
      const op = toks[i++];
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  const term = (): number => {
    let v = unary();
    while (toks[i] === '*' || toks[i] === '/') {
      const op = toks[i++];
      const r = unary();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  };
  const unary = (): number => (toks[i] === '-' ? (i++, -unary()) : toks[i] === '+' ? (i++, unary()) : atom());
  const atom = (): number => {
    const t = toks[i++];
    if (t === undefined) throw new Error('eksik');
    if (t === '(') {
      const v = expr();
      if (toks[i++] !== ')') throw new Error(')');
      return v;
    }
    if (/^\d/.test(t)) return Number(t.replace(',', '.'));
    const f = t.toLowerCase();
    if ((f === 'min' || f === 'max' || f === 'round') && toks[i] === '(') {
      i++;
      const args = [expr()];
      while (toks[i] === ',') {
        i++;
        args.push(expr());
      }
      if (toks[i++] !== ')') throw new Error(')');
      return f === 'min' ? Math.min(...args) : f === 'max' ? Math.max(...args) : Math.round(args[0] * 10 ** (args[1] || 0)) / 10 ** (args[1] || 0);
    }
    if (!(t in row)) throw new Error('alan');
    return num(row[t]);
  };
  try {
    const v = expr();
    if (i !== toks.length || !Number.isFinite(v)) return null;
    return Math.round(v * 1000) / 1000;
  } catch {
    return null;
  }
}
/** Hesap sütunlarını satırlara yazar (Unity'ye sayı olarak gider). */
export function computeTable(t: Table): Table {
  const f = t.cols.filter(c => c.type === 'formula' && c.formula);
  if (!f.length) return t;
  return {
    ...t,
    rows: t.rows.map(r => {
      const o: Row = { ...r };
      for (const c of f) {
        const v = evalFormula(c.formula!, o);
        o[c.key] = v === null ? '' : v;
      }
      return o;
    }),
  };
}
/** Sütun anahtarı: Unity'de alan adı olur (harf, rakam, alt çizgi). */
export const colKey = (name: string, taken: string[]) => {
  const tr: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };
  let k =
    name
      .toLocaleLowerCase('tr')
      .replace(/[çğıöşü]/g, c => tr[c])
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24) || 'alan';
  if (/^\d/.test(k)) k = 'a_' + k;
  let n = k,
    j = 2;
  while (taken.includes(n)) n = `${k}_${j++}`;
  return n;
};

/* ---------- ekonomi simülasyonu ---------- */
export type SimResult = {
  days: { day: number; income: number; balance: number }[];
  unlocks: (Unlock & { day: number | null })[];
  warnings: { kind: 'late' | 'early' | 'never' | 'idle' | 'gap'; text: string }[];
};
/**
 * Ortalama oyuncu: günde n oturum; her oturumda gelir kaynakları, gün geçtikçe % büyür (daha iyi eşya, daha çok ekin).
 * Açılımlar listedeki sırayla, para yetince alınır. Hedef günden çok sapanlar uyarı olur.
 */
export function simulate(e: Economy): SimResult {
  const days: SimResult['days'] = [],
    q = e.unlocks.map(u => ({ ...u, day: null as number | null }));
  let bal = 0,
    k = 0;
  const n = Math.max(1, Math.min(365, Math.round(e.days) || 60));
  for (let d = 1; d <= n; d++) {
    const inc = Math.round(Math.max(0, e.sessions) * e.income.reduce((s, x) => s + Math.max(0, x.amount) * (1 + (x.growth || 0) / 100) ** (d - 1), 0));
    bal += inc;
    while (k < q.length && bal >= q[k].cost) {
      bal -= q[k].cost;
      q[k].day = d;
      k++;
    }
    days.push({ day: d, income: inc, balance: Math.round(bal) });
  }
  const warnings: SimResult['warnings'] = [];
  for (const u of q) {
    if (u.day === null) warnings.push({ kind: 'never', text: `${u.name} ${n} günde açılmıyor (hedef ${u.target}. gün).` });
    else if (u.target > 0 && u.day > Math.max(u.target * 1.3, u.target + 2))
      warnings.push({ kind: 'late', text: `${u.name} ${u.day}. günde açılıyor, hedef ${u.target}. gün: çok geç. Fiyatı düşür ya da geliri artır.` });
    else if (u.target > 0 && u.day < Math.min(u.target * 0.6, u.target - 2))
      warnings.push({ kind: 'early', text: `${u.name} ${u.day}. günde açılıyor, hedef ${u.target}. gün: çok erken, heyecanı çabuk tükenir.` });
  }
  const opened = q.filter(u => u.day !== null).map(u => u.day!) as number[];
  for (let j = 1; j < opened.length; j++)
    if (opened[j] - opened[j - 1] > 10)
      warnings.push({ kind: 'gap', text: `${opened[j - 1]}. ile ${opened[j]}. gün arasında yeni açılım yok; ortaya ara bir hedef koy.` });
  const last = opened.length ? opened[opened.length - 1] : 0;
  if (q.length && q.every(u => u.day !== null) && n - last > 7)
    warnings.push({
      kind: 'idle',
      text: `${last}. günden sonra paranın harcanacağı yer kalmıyor; ${n}. günde ${days[n - 1].balance.toLocaleString('tr-TR')} para birikiyor (enflasyon).`,
    });
  return { days, unlocks: q, warnings };
}

/* ---------- içerik bütçesi ---------- */
const PTS = { S: 1, M: 2, L: 4, XL: 8 } as const;
/** Kalan içerik ve puan karşılığı; tabloya bağlı satırda "hazır" = tablodaki satır sayısı. */
export function contentBudget(g: Gdd) {
  const lines = (g.content || []).map(c => {
    const t = c.table ? g.tables?.find(x => x.id === c.table) : undefined;
    const done = t ? t.rows.length : c.done;
    const left = Math.max(0, c.target - done);
    return { ...c, done, left, pts: left * PTS[c.size], unit: PTS[c.size] };
  });
  return { lines, pts: lines.reduce((s, l) => s + l.pts, 0) };
}

/* ---------- temizleme ---------- */
/** Yapay zekâdan gelen JSON: yalnızca metin, sayı, liste ve nesne; boyut sınırlı. */
export function cleanJson(v: unknown, depth = 0): Json {
  if (v === null || typeof v === 'boolean') return v as Json;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') return v.slice(0, 2500);
  if (depth > 4) return null;
  if (Array.isArray(v)) return v.slice(0, 24).map(x => cleanJson(x, depth + 1));
  if (typeof v === 'object') {
    const o: { [k: string]: Json } = {};
    for (const [k, x] of Object.entries(v as object).slice(0, 30)) if (/^[\w-]{1,40}$/.test(k)) o[k] = cleanJson(x, depth + 1);
    return o;
  }
  return null;
}
export function cleanDossier(d: any): Dossier | undefined {
  if (!d || typeof d !== 'object' || !d.steps || typeof d.steps !== 'object') return undefined;
  const steps: Dossier['steps'] = {};
  for (const [k] of DOSSIER_STEPS) if (d.steps[k] && typeof d.steps[k] === 'object') steps[k] = cleanJson(d.steps[k]);
  return {
    at: isoTime(d.at) || '',
    steps,
    sources: (Array.isArray(d.sources) ? d.sources : [])
      .filter((x: any) => x && typeof x.uri === 'string' && /^https:\/\//.test(x.uri))
      .slice(0, 60)
      .map((x: any) => ({ title: s(x.title, 120), uri: s(x.uri, 1000) })),
    queries: (Array.isArray(d.queries) ? d.queries : [])
      .filter((x: unknown) => typeof x === 'string')
      .slice(0, 40)
      .map((x: string) => x.slice(0, 160)),
    entry: s(d.entry, 40000),
    offline: (Array.isArray(d.offline) ? d.offline : []).filter((x: unknown) => DOSSIER_STEPS.some(([k]) => k === x)).slice(0, 5),
  };
}
const s = (v: unknown, n: number) => String(v ?? '').slice(0, n);
const oneOf = <T>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const nnum = (v: unknown, lo: number, hi: number, d = 0) => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
};
const arr = (v: unknown, n: number) => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object' && safeId((x as any).id)).slice(0, n) : null);
const isoTime = (v: unknown) => (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : undefined);

function cleanFeature(f: any): Feature {
  const o = f && typeof f === 'object' ? f : {};
  const score: Record<string, Score> = {};
  if (o.score && typeof o.score === 'object')
    for (const [k, v] of Object.entries(o.score).slice(0, 20)) if (safeId(k) && [0, 1, 2].includes(v as number)) score[k] = v as Score;
  return {
    fantasy: s(o.fantasy, 2000),
    goal: s(o.goal, 2000),
    rules: s(o.rules, 8000),
    edges: s(o.edges, 4000),
    tuning: s(o.tuning, 4000),
    success: s(o.success, 1000),
    score,
    scope: oneOf(o.scope, ['', 'later', 'cut'] as const, ''),
    risk: oneOf(o.risk, [0, 1, 2] as const, 0),
    riskNote: s(o.riskNote, 1000),
    accept: (arr(o.accept, 40) || []).map((a: any) => ({ id: a.id, text: s(a.text, 300), ...(safeId(a.task) ? { task: a.task } : {}) })),
  };
}
function cleanTable(t: any): Table {
  const cols: Col[] = (Array.isArray(t.cols) ? t.cols : [])
    .filter((c: any) => c && /^[a-z][a-z0-9_]{0,31}$/.test(c.key))
    .slice(0, 20)
    .map((c: any) => ({
      key: c.key,
      name: s(c.name, 40) || c.key,
      type: oneOf(
        c.type,
        COL_TYPES.map(x => x[0]),
        'text',
      ),
      ...(c.type === 'formula' ? { formula: s(c.formula, 200) } : {}),
    }));
  const keys = new Set(cols.map(c => c.key));
  const rows: Row[] = (arr(t.rows, 500) || []).map((r: any) => {
    const o: Row = { id: r.id };
    for (const c of cols) {
      const v = r[c.key];
      o[c.key] =
        c.type === 'number' || c.type === 'formula'
          ? v === '' || v === undefined || v === null
            ? ''
            : nnum(v, -1e12, 1e12)
          : c.type === 'bool'
            ? v === true
            : c.type === 'season'
              ? oneOf(v, ['', ...SEASONS.map(x => x[0])], '')
              : s(v, 300);
    }
    for (const k of Object.keys(o)) if (k !== 'id' && !keys.has(k)) delete o[k];
    return o;
  });
  return computeTable({ id: t.id, name: s(t.name, 60) || 'Tablo', unity: s(t.unity, 40).replace(/[^A-Za-z0-9_]/g, '') || 'Table', cols, rows });
}

export function gddClean(d: unknown): Gdd | null {
  const o = d as any;
  if (!o || typeof o !== 'object' || !Array.isArray(o.sections)) return null;
  const seen = new Set<string>();
  const sections: Section[] = [];
  for (const x of o.sections) {
    if (!x || typeof x !== 'object') continue;
    let sid = safeId(x.id) ? x.id : 's' + uid();
    if (seen.has(sid)) sid = 's' + uid();
    seen.add(sid);
    const sec: Section = {
      id: sid,
      title: s(x.title, 120),
      hint: s(x.hint, 400),
      status: STATUS.some(q => q[0] === x.status) ? x.status : 'empty',
      body: s(x.body, 200000),
    };
    if (x.kind === 'feature') {
      sec.kind = 'feature';
      sec.feature = cleanFeature(x.feature);
    }
    const up = isoTime(x.updated);
    if (up) sec.updated = up;
    sections.push(sec);
  }
  const ids = new Set(sections.map(x => x.id));
  const g: Gdd = { v: 1, title: s(o.title || 'Oyun tasarım belgesi', 160), sections };
  // Alan hiç yoksa (eski belge) başlangıç içeriği; boş liste ("hepsini sildim") korunur
  g.pillars = (arr(o.pillars, 8) || (o.pillars === undefined ? seedPillars() : [])).map((p: any) => ({ id: p.id, name: s(p.name, 60), desc: s(p.desc, 400) }));
  g.decisions = (arr(o.decisions, 300) || []).map((x: any) => ({
    id: x.id,
    title: s(x.title, 200),
    why: s(x.why, 3000),
    alts: s(x.alts, 2000),
    status: oneOf(
      x.status,
      DSTATUS.map(q => q[0]),
      'open',
    ),
    date: /^\d{4}-\d{2}-\d{2}$/.test(x.date) ? x.date : '',
    sec: ids.has(x.sec) ? x.sec : '',
    ...(x.card && safeId(x.card.id) && Number.isInteger(x.card.board) ? { card: { board: x.card.board, id: x.card.id } } : {}),
  }));
  g.comps = (arr(o.comps, 30) || []).map((x: any) => {
    const c: Comp = { id: x.id, name: s(x.name, 80), take: s(x.take, 600), differ: s(x.differ, 600) };
    const dz = cleanDossier(x.dossier);
    if (dz) c.dossier = dz;
    return c;
  });
  g.glossary = (arr(o.glossary, 200) || []).map((x: any) => ({ id: x.id, term: s(x.term, 60), def: s(x.def, 600) }));
  g.onboarding = (arr(o.onboarding, 40) || (o.onboarding === undefined ? seedOnboarding() : [])).map((x: any) => ({
    id: x.id,
    title: s(x.title, 120),
    learn: s(x.learn, 300),
    feel: s(x.feel, 120),
    min: nnum(x.min, 0, 120),
  }));
  g.hooks = (arr(o.hooks, 60) || (o.hooks === undefined ? seedHooks() : [])).map((x: any) => ({
    id: x.id,
    text: s(x.text, 200),
    period: oneOf(
      x.period,
      PERIODS.map(q => q[0]),
      'day',
    ),
  }));
  g.seasons = (arr(o.seasons, 120) || (o.seasons === undefined ? seedSeasons() : [])).map((x: any) => ({
    id: x.id,
    season: oneOf(
      x.season,
      SEASONS.map(q => q[0]),
      'spring',
    ),
    text: s(x.text, 200),
  }));
  g.tables = (arr(o.tables, 20) || (o.tables === undefined ? seedTables() : [])).map(cleanTable);
  const e = o.economy && typeof o.economy === 'object' ? o.economy : o.economy === undefined ? seedEconomy() : null;
  g.economy = e
    ? {
        sessions: nnum(e.sessions, 0, 20, 2),
        days: nnum(e.days, 7, 365, 60),
        income: (arr(e.income, 20) || []).map((x: any) => ({
          id: x.id,
          name: s(x.name, 60),
          amount: nnum(x.amount, 0, 1e9),
          growth: nnum(x.growth, -50, 100),
        })),
        unlocks: (arr(e.unlocks, 60) || []).map((x: any) => ({ id: x.id, name: s(x.name, 60), cost: nnum(x.cost, 0, 1e12), target: nnum(x.target, 0, 365) })),
      }
    : seedEconomy();
  const tids = new Set(g.tables.map(t => t.id));
  g.content = (arr(o.content, 30) || (o.content === undefined ? seedContent() : [])).map((x: any) => ({
    id: x.id,
    name: s(x.name, 60),
    target: nnum(x.target, 0, 10000),
    done: nnum(x.done, 0, 10000),
    size: oneOf(x.size, ['S', 'M', 'L', 'XL'] as const, 'M'),
    table: tids.has(x.table) ? x.table : '',
  }));
  g.tagline = s(o.tagline, 200);
  return g;
}

/** Bölümler ve diğer listeler kimlikle birleşir (iki yerde aynı anda düzenlenirse). */
export function gddMerge(srv: Gdd, local: Gdd, touched: Set<string>): Gdd {
  const LISTS = ['pillars', 'decisions', 'comps', 'glossary', 'onboarding', 'hooks', 'seasons', 'tables', 'content'] as const;
  for (const tid of touched) {
    if (tid === '#economy') {
      srv.economy = local.economy;
      continue;
    }
    if (tid === '#meta') {
      srv.title = local.title;
      srv.tagline = local.tagline;
      continue;
    }
    const mine = local.sections.find(x => x.id === tid);
    if (mine) {
      const k = srv.sections.findIndex(x => x.id === tid);
      if (k >= 0) srv.sections[k] = mine;
      else srv.sections.push(mine);
      continue;
    }
    for (const key of LISTS) {
      const l = local[key] as { id: string }[] | undefined,
        item = l?.find(x => x.id === tid);
      const sl = (srv[key] || []) as { id: string }[];
      const k = sl.findIndex(x => x.id === tid);
      if (item) {
        if (k >= 0) sl[k] = item;
        else sl.push(item);
        (srv as any)[key] = sl;
        break;
      }
      // Yerelde silinmiş
      if (k >= 0 && l && !item) {
        sl.splice(k, 1);
        (srv as any)[key] = sl;
        break;
      }
    }
  }
  return srv;
}

export function gddMarkdown(d: Gdd) {
  return (
    `# ${d.title}\n\n` +
    d.sections
      .map(
        (x, i) =>
          `## ${i + 1}. ${x.title}\n\n_Durum: ${statusLabel(x.status)}_\n\n${featureMarkdown(x)}${x.body.trim() || (x.feature ? '' : '_Henüz yazılmadı._')}\n`,
      )
      .join('\n')
  );
}
function featureMarkdown(x: Section) {
  const f = x.feature;
  if (!f) return '';
  const part = (t: string, v: string) => (v.trim() ? `**${t}:** ${v.trim()}\n\n` : '');
  return (
    part('Oyuncu fantezisi', f.fantasy) +
    part('Amaç', f.goal) +
    part('Kurallar', f.rules) +
    part('Kenar durumlar', f.edges) +
    part('Ayar değerleri', f.tuning) +
    part('Başarı ölçütü', f.success) +
    (f.accept.length ? `**Kabul kriterleri:**\n${f.accept.map(a => `- ${a.text}`).join('\n')}\n\n` : '')
  );
}

/** Bölümlerdeki işaretlenmemiş "- [ ]" maddeleri (kod blokları hariç). */
export function openItems(sec: Section): string[] {
  const out: string[] = [];
  let fence = false;
  for (const l of sec.body.split('\n')) {
    if (/^\s*```/.test(l)) {
      fence = !fence;
      continue;
    }
    const m = !fence && l.match(/^(?:\s*>\s?)*\s*[-*+]\s+\[ \]\s*(.+)$/);
    if (m && m[1].trim()) out.push(m[1].trim().slice(0, 300));
  }
  return out;
}

/** Belgede bir maddeyi işaretler ya da işaretini kaldırır. Değişen gövdeyi döner (yoksa null). */
export function tickItem(body: string, text: string, on: boolean): string | null {
  const lines = body.split('\n');
  const want = text.trim();
  const i = lines.findIndex(l => {
    const m = l.match(/^(?:\s*>\s?)*\s*[-*+]\s+\[( |x|X)\]\s*(.*)$/);
    return !!m && m[2].trim() === want;
  });
  if (i < 0) return null;
  lines[i] = lines[i].replace(/\[( |x|X)\]/, on ? '[x]' : '[ ]');
  const nb = lines.join('\n');
  return nb === body ? null : nb;
}

/* ---------- belge sağlığı ---------- */
type HealthItem = { kind: 'empty' | 'stale' | 'open' | 'noaccept' | 'nopillar' | 'nosuccess' | 'decision'; text: string; sec?: string };
/** taskTouched: bölüm kimliği → bağlı görevlerin son değişikliği (ISO) */
export function health(g: Gdd, taskTouched: Record<string, string> = {}, now = Date.now()) {
  const items: HealthItem[] = [];
  const pct = Math.round((g.sections.reduce((a, x) => a + STATUS_SCORE[x.status], 0) / Math.max(1, g.sections.length)) * 100);
  for (const x of g.sections) {
    if (x.status === 'empty' && !x.body.trim() && !x.feature) items.push({ kind: 'empty', text: `${x.title || 'Adsız'} boş`, sec: x.id });
    const age = x.updated ? (now - Date.parse(x.updated)) / 864e5 : 0;
    if (x.updated && age > 30 && taskTouched[x.id] && Date.parse(taskTouched[x.id]) > Date.parse(x.updated))
      items.push({ kind: 'stale', text: `${x.title} ${Math.round(age)} gündür güncellenmedi ama görevleri değişti`, sec: x.id });
    const open = openItems(x).length;
    if (open) items.push({ kind: 'open', text: `${x.title}: ${open} açık soru`, sec: x.id });
    if (x.kind === 'feature' && x.feature && x.feature.scope !== 'cut') {
      if (!x.feature.accept.length) items.push({ kind: 'noaccept', text: `${x.title}: kabul kriteri yok`, sec: x.id });
      if (!x.feature.success.trim()) items.push({ kind: 'nosuccess', text: `${x.title}: başarı ölçütü yok`, sec: x.id });
      if ((g.pillars || []).length && !Object.values(x.feature.score).some(v => v > 0))
        items.push({ kind: 'nopillar', text: `${x.title}: hiçbir sütuna hizmet etmiyor, kesilmeye aday`, sec: x.id });
    }
  }
  const openDec = (g.decisions || []).filter(x => x.status !== 'decided').length;
  if (openDec) items.push({ kind: 'decision', text: `${openDec} açık soru ya da yeniden bakılacak karar` });
  return { pct, items };
}
/** Bir özelliğin sütun puanı (0-2 ortalaması %). */
export const pillarFit = (f: Feature, pillars: Pillar[]) =>
  pillars.length ? Math.round((pillars.reduce((a, p) => a + (f.score[p.id] || 0), 0) / (pillars.length * 2)) * 100) : 0;
