/** Görev tahtası — klasik arayüzle aynı veri biçimi (pano_docs, belge 2). Yeni alanların hepsi isteğe bağlıdır. */
import { daysUntil, fmtDay, isDate, safeId, todayIso, uid } from './utils';

export type Col = 'todo' | 'doing' | 'done';
/** Disiplin: işin türü. Tek kişide bile "bugün sanat günü" gibi gruplamaya yarar. */
export type Disc = 'code' | 'art' | 'audio' | 'design' | 'ui' | 'qa' | 'marketing';
/** Boyut: S yarım gün, M 1–2 gün, L 3–5 gün, XL "böl" */
export type Size = 'S' | 'M' | 'L' | 'XL';
/** Kapsam: '' tahtada, later Sonraya, cut Kesildi */
type Scope = '' | 'later' | 'cut';
type Sub = { id: string; text: string; done: boolean };
/** Hata şiddeti: 1 çöküyor, 2 önemli, 3 rahatsız edici, 4 küçük */
export type Sev = 1 | 2 | 3 | 4;
export type Freq = '' | 'always' | 'sometimes' | 'once';
type Bug = { sev: Sev; steps: string; expected: string; actual: string; device: string; build: string; freq: Freq };
export type Task = {
  id: string;
  title: string;
  col: Col;
  ms: string;
  due: string;
  prio: 0 | 1 | 2;
  notes: string;
  created: string;
  doneAt: string;
  src?: { sec: string; text: string };
  disc?: Disc;
  size?: Size;
  scope?: Scope;
  scopeNote?: string;
  subs?: Sub[];
  /** Engel: serbest not ya da beklenen görevin kimliği */
  blocked?: { note: string; by: string };
  kind?: 'task' | 'bug';
  bug?: Bug;
  /** Görevin geldiği pano kartı */
  card?: { board: number | string; id: string };
  /** Odak zamanlayıcısının topladığı dakikalar */
  spent?: number;
  /** "Bugün" listesine eklendiği gün (YYYY-AA-GG) */
  today?: string;
  /** Tasarım belgesindeki özellik bölümü */
  feat?: string;
};
export type Gate = { id: string; text: string; done: boolean; auto?: 'nocrit' | 'nobig' };
type Milestone = { id: string; title: string; due: string; gates?: Gate[] };
export type NoteTag = 'joy' | 'confused' | 'bug' | 'idea';
export type TestNote = { id: string; at: string; tag: NoteTag; text: string; task?: string; feature?: string };
export type Playtest = {
  id: string;
  name: string;
  device: string;
  build: string;
  date: string;
  goal: string;
  notes: TestNote[];
  fun: number;
  best: string;
  closed: boolean;
  shots?: string[];
};
/** Odak kaydı: hangi gün hangi göreve kaç dakika */
type FocusLog = { d: string; task: string; min: number };
export type Board = { v: 1; title: string; milestones: Milestone[]; tasks: Task[]; tests?: Playtest[]; focus?: FocusLog[] };

export const COLS: [Col, string][] = [
  ['todo', 'Yapılacak'],
  ['doing', 'Yapılıyor'],
  ['done', 'Bitti'],
];
export const PRIO: [0 | 1 | 2, string][] = [
  [0, 'Düşük'],
  [1, 'Normal'],
  [2, 'Yüksek'],
];
/** [kimlik, ad, renk tonu] */
export const DISCS: [Disc, string, number][] = [
  ['code', 'Kod', 215],
  ['art', 'Sanat', 300],
  ['audio', 'Ses', 25],
  ['design', 'Tasarım', 150],
  ['ui', 'Arayüz', 190],
  ['qa', 'Test', 50],
  ['marketing', 'Pazarlama', 340],
];
export const SIZES: [Size, string, string][] = [
  ['S', 'S', 'Yarım gün'],
  ['M', 'M', '1–2 gün'],
  ['L', 'L', '3–5 gün'],
  ['XL', 'XL', 'Çok büyük: böl'],
];
const POINTS: Record<Size, number> = { S: 1, M: 2, L: 4, XL: 8 };
export const SEVS: [Sev, string, string][] = [
  [1, 'Çöküyor / oynanmıyor', '🔴'],
  [2, 'Önemli bir şey bozuk', '🟠'],
  [3, 'Rahatsız edici', '🟡'],
  [4, 'Görsel / küçük', '⚪'],
];
export const FREQS: [Freq, string][] = [
  ['always', 'Her seferinde'],
  ['sometimes', 'Bazen'],
  ['once', 'Bir kez'],
];
export const NOTE_TAGS: [NoteTag, string, string][] = [
  ['joy', 'Keyif', '😊'],
  ['confused', 'Kafa karışıklığı', '😕'],
  ['bug', 'Hata', '🐞'],
  ['idea', 'Fikir', '💡'],
];
export const TODAY_MAX = 3;

export const discOf = (d?: string) => DISCS.find(x => x[0] === d);
export const sevOf = (s?: number) => SEVS.find(x => x[0] === s);
export const pointsOf = (t: Task) => (t.size ? POINTS[t.size] : POINTS.M);
/** Tahtada sayılan görev: kapsam dışına alınmamış */
export const active = (t: Task) => !t.scope;
export const isBug = (t: Task) => t.kind === 'bug';
export const openBug = (t: Task, maxSev: Sev) => isBug(t) && active(t) && t.col !== 'done' && (t.bug?.sev || 3) <= maxSev;

/** Kilometre taşlarının hazır çıkış kriterleri (kimliğe göre). */
const DEFAULT_GATES: Record<string, [string, Gate['auto']?][]> = {
  'm-proto': [
    ['Ana döngü bir kez baştan sona oynanabiliyor'],
    ['Kontroller telefonda denendi'],
    ['En az 3 kişi denedi ve geri bildirim verdi'],
    ['Devam / değiştir kararı yazıldı'],
  ],
  'm-dikey': [
    ['Bir tam gün döngüsü oynanabiliyor'],
    ['Bir alan son kalite sanat ve sesle'],
    ['Kayıt ve yükleme çalışıyor'],
    ['Hedef telefonda akıcı (30+ FPS)'],
    ['5 kişilik oyun testi yapıldı'],
  ],
  'm-beta': [
    ['Tüm özellikler içeride (yeni özellik yok)'],
    ['Açık kritik (🔴) hata yok', 'nocrit'],
    ['Tüm metinler çevrildi'],
    ['İlk 30 dakika dışarıdan testçilerle denendi'],
    ['Mağaza sayfası taslağı hazır'],
  ],
  'm-cikis': [
    ['Açık kritik ve önemli (🔴🟠) hata yok', 'nobig'],
    ['Mağaza görselleri ve fragman hazır'],
    ['Yaş derecelendirmesi ve gizlilik politikası'],
    ['Sürüm notları yazıldı'],
    ['Çıkış günü planı hazır'],
  ],
};
export const defaultGates = (msId: string): Gate[] =>
  (DEFAULT_GATES[msId] || []).map(([text, auto], i) => ({ id: `g${i}`, text, done: false, ...(auto ? { auto } : {}) }));

export function tasksTemplate(): Board {
  const now = new Date().toISOString();
  const t = (title: string, col: Col, prio: 0 | 1 | 2 = 1, extra: Partial<Task> = {}): Task => ({
    id: 't' + uid(),
    title,
    col,
    ms: 'm-proto',
    due: '',
    prio,
    notes: '',
    created: now,
    doneAt: col === 'done' ? now : '',
    ...extra,
  });
  return {
    v: 1,
    title: 'Görev tahtası',
    milestones: (
      [
        ['m-proto', 'Prototip'],
        ['m-dikey', 'Dikey kesit'],
        ['m-beta', 'Beta'],
        ['m-cikis', 'Çıkış'],
      ] as const
    ).map(([id, title]) => ({ id, title, due: '', gates: defaultGates(id) })),
    tasks: [
      t('Oyuncu karakteri: dokunmatik hareket ve kamera', 'todo', 2, { disc: 'code', size: 'L' }),
      t('Ada zemini ve göl kıyısı: gri kutu (graybox)', 'todo', 2, { disc: 'design', size: 'M' }),
      t('Gün-gece döngüsü: gerçek saate bağlı ışık', 'todo', 1, { disc: 'code', size: 'M' }),
      t('İlk yaratık: ortam kurulunca adaya gelme kuralı', 'todo', 1, { disc: 'design', size: 'M' }),
      t('Unity kurulumu, iOS ve Android derleme ayarları', 'done', 1, { disc: 'code', size: 'S' }),
      t('Sürüm kontrolü (Unity Version Control)', 'done', 1, { disc: 'code', size: 'S' }),
    ],
    tests: [],
    focus: [],
  };
}

const str = (v: unknown, n: number) => String(v ?? '').slice(0, n);
const oneOf = <T>(v: unknown, list: readonly T[]): T | undefined => (list.includes(v as T) ? (v as T) : undefined);
const isIsoTime = (v: unknown) => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));

function cleanTask(x: any, id: string, msIds: Set<string>): Task {
  const t: Task = {
    id,
    title: str(x.title, 300),
    col: COLS.some(c => c[0] === x.col) ? x.col : 'todo',
    ms: msIds.has(x.ms) ? x.ms : '',
    due: isDate(x.due) ? x.due : '',
    prio: [0, 1, 2].includes(x.prio) ? x.prio : 1,
    notes: str(x.notes, 5000),
    created: str(x.created, 40),
    doneAt: str(x.doneAt, 40),
    src: x.src && typeof x.src === 'object' && safeId(x.src.sec) ? { sec: x.src.sec, text: str(x.src.text, 300) } : undefined,
  };
  const disc = oneOf(
    x.disc,
    DISCS.map(d => d[0]),
  );
  if (disc) t.disc = disc;
  const size = oneOf(
    x.size,
    SIZES.map(s => s[0]),
  );
  if (size) t.size = size;
  const scope = oneOf(x.scope, ['later', 'cut'] as const);
  if (scope) {
    t.scope = scope;
    if (x.scopeNote) t.scopeNote = str(x.scopeNote, 300);
  }
  if (Array.isArray(x.subs)) {
    const subs = x.subs
      .filter((s: any) => s && safeId(s.id))
      .slice(0, 50)
      .map((s: any) => ({ id: s.id, text: str(s.text, 200), done: s.done === true }));
    if (subs.length) t.subs = subs;
  }
  if (x.blocked && typeof x.blocked === 'object') {
    const b = { note: str(x.blocked.note, 200), by: safeId(x.blocked.by) ? x.blocked.by : '' };
    if (b.note || b.by) t.blocked = b;
  }
  if (x.kind === 'bug') {
    t.kind = 'bug';
    const g = x.bug && typeof x.bug === 'object' ? x.bug : {};
    t.bug = {
      sev: oneOf(g.sev, [1, 2, 3, 4] as const) || 3,
      steps: str(g.steps, 3000),
      expected: str(g.expected, 1000),
      actual: str(g.actual, 1000),
      device: str(g.device, 80),
      build: str(g.build, 40),
      freq: oneOf(g.freq, ['always', 'sometimes', 'once'] as const) || '',
    };
  }
  if (x.card && typeof x.card === 'object' && safeId(x.card.id) && (typeof x.card.board === 'number' || safeId(x.card.board)))
    t.card = { board: x.card.board, id: x.card.id };
  if (Number.isFinite(x.spent) && x.spent > 0) t.spent = Math.min(Math.round(x.spent), 1e6);
  if (isDate(x.today)) t.today = x.today;
  if (safeId(x.feat)) t.feat = x.feat;
  return t;
}

export function tasksClean(d: unknown): Board | null {
  const o = d as any;
  if (!o || typeof o !== 'object' || !Array.isArray(o.tasks)) return null;
  const ms: Milestone[] = (Array.isArray(o.milestones) ? o.milestones : [])
    .filter((m: any) => m && safeId(m.id))
    .slice(0, 50)
    .map((m: any) => ({
      id: m.id,
      title: str(m.title, 80),
      due: isDate(m.due) ? m.due : '',
      // Kriterleri hiç olmayan eski veride hazır taşların kriterleri gelir; boş liste ("hepsini sildim") korunur
      gates: Array.isArray(m.gates)
        ? m.gates
            .filter((g: any) => g && safeId(g.id))
            .slice(0, 30)
            .map((g: any) => ({
              id: g.id,
              text: str(g.text, 160),
              done: g.done === true,
              ...(g.auto === 'nocrit' || g.auto === 'nobig' ? { auto: g.auto } : {}),
            }))
        : defaultGates(m.id),
    }));
  const msIds = new Set(ms.map(m => m.id));
  const seen = new Set<string>();
  const tasks: Task[] = [];
  for (const x of o.tasks.slice(0, 2000)) {
    if (!x || typeof x !== 'object') continue;
    const id = safeId(x.id) && !seen.has(x.id) ? x.id : 't' + uid();
    seen.add(id);
    tasks.push(cleanTask(x, id, msIds));
  }
  const ids = new Set(tasks.map(t => t.id));
  for (const t of tasks)
    if (t.blocked?.by && !ids.has(t.blocked.by)) {
      t.blocked.by = '';
      if (!t.blocked.note) delete t.blocked;
    }
  const tests: Playtest[] = (Array.isArray(o.tests) ? o.tests : [])
    .filter((p: any) => p && safeId(p.id))
    .slice(0, 300)
    .map((p: any) => ({
      id: p.id,
      name: str(p.name, 80),
      device: str(p.device, 80),
      build: str(p.build, 40),
      date: isDate(p.date) ? p.date : todayIso(),
      goal: str(p.goal, 300),
      notes: (Array.isArray(p.notes) ? p.notes : [])
        .filter((n: any) => n && safeId(n.id))
        .slice(0, 500)
        .map((n: any) => ({
          id: n.id,
          at: isIsoTime(n.at) ? n.at : '',
          tag:
            oneOf(
              n.tag,
              NOTE_TAGS.map(x => x[0]),
            ) || 'idea',
          text: str(n.text, 500),
          ...(safeId(n.task) && ids.has(n.task) ? { task: n.task } : {}),
          ...(safeId(n.feature) ? { feature: n.feature } : {}),
        })),
      fun: [1, 2, 3, 4, 5].includes(p.fun) ? p.fun : 0,
      best: str(p.best, 300),
      closed: p.closed === true,
      ...(Array.isArray(p.shots)
        ? { shots: p.shots.filter((s: unknown) => typeof s === 'string' && /^api\.php\?action=image&f=[\w.-]+$/.test(s)).slice(0, 20) }
        : {}),
    }));
  const focus: FocusLog[] = (Array.isArray(o.focus) ? o.focus : [])
    .filter((f: any) => f && isDate(f.d) && safeId(f.task) && Number.isFinite(f.min) && f.min > 0)
    .slice(-1500)
    .map((f: any) => ({ d: f.d, task: f.task, min: Math.min(Math.round(f.min), 600) }));
  return { v: 1, title: str(o.title || 'Görev tahtası', 160), milestones: ms, tasks, tests, focus };
}

export function tasksMerge(srv: Board, local: Board, touched: Set<string>): Board {
  for (const id of touched) {
    // Oyun testleri de görev gibi kimlikle birleşir
    const test = local.tests?.find(x => x.id === id);
    if (test) {
      srv.tests = srv.tests || [];
      const k = srv.tests.findIndex(x => x.id === id);
      if (k >= 0) srv.tests[k] = test;
      else srv.tests.push(test);
      continue;
    }
    const mine = local.tasks.find(x => x.id === id);
    if (!mine) continue;
    if (mine.ms && !srv.milestones.some(m => m.id === mine.ms)) mine.ms = '';
    const k = srv.tasks.findIndex(x => x.id === id);
    if (k >= 0) srv.tasks[k] = mine;
    else srv.tasks.push(mine);
  }
  return srv;
}

export function newTask(title: string, col: Col = 'todo', extra: Partial<Task> = {}): Task {
  const now = new Date().toISOString();
  return { id: 't' + uid(), title: title.slice(0, 300), col, ms: '', due: '', prio: 1, notes: '', created: now, doneAt: col === 'done' ? now : '', ...extra };
}

export function setCol(t: Task, col: Col) {
  if (t.col === col) return;
  t.col = col;
  t.doneAt = col === 'done' ? new Date().toISOString() : '';
}

/** Görev bitince ona bağlı engeller kalkar. @returns Engeli kalkan görevler */
export function unblockAfter(b: Board, doneId: string): Task[] {
  const freed: Task[] = [];
  for (const t of b.tasks) {
    if (t.blocked?.by !== doneId) continue;
    if (t.blocked.note) t.blocked.by = '';
    else delete t.blocked;
    freed.push(t);
  }
  return freed;
}
export const isBlocked = (b: Board, t: Task) =>
  !!t.blocked && (!!t.blocked.note || (!!t.blocked.by && b.tasks.some(x => x.id === t.blocked!.by && x.col !== 'done')));

/** Otomatik kriterin bugünkü durumu (hata sayısına bakar). */
export function gateDone(b: Board, g: Gate) {
  if (g.auto === 'nocrit') return !b.tasks.some(t => openBug(t, 1));
  if (g.auto === 'nobig') return !b.tasks.some(t => openBug(t, 2));
  return g.done;
}

export function msProgress(b: Board, id: string) {
  const l = b.tasks.filter(t => t.ms === id && active(t)),
    d = l.filter(t => t.col === 'done');
  const pts = l.reduce((s, t) => s + pointsOf(t), 0),
    dpts = d.reduce((s, t) => s + pointsOf(t), 0);
  const gates = b.milestones.find(m => m.id === id)?.gates || [];
  const gd = gates.filter(g => gateDone(b, g)).length;
  return {
    n: l.length,
    d: d.length,
    pct: l.length ? Math.round((d.length / l.length) * 100) : 0,
    pts,
    dpts,
    ppct: pts ? Math.round((dpts / pts) * 100) : 0,
    gates: gates.length,
    gd,
    complete: l.length > 0 && d.length === l.length && gd === gates.length,
  };
}

export function weekStart(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Son n haftanın (bu hafta dahil, en eskisi başta) bitirilen puanları. */
export function velocity(b: Board, n = 8, now = new Date()) {
  const ws = weekStart(now);
  const weeks = Array.from({ length: n }, (_, i) => {
    const s = new Date(ws);
    s.setDate(s.getDate() - 7 * (n - 1 - i));
    return { start: s, pts: 0, count: 0 };
  });
  for (const t of b.tasks) {
    if (t.col !== 'done' || !t.doneAt || t.scope === 'cut') continue;
    const at = new Date(t.doneAt);
    for (let i = weeks.length - 1; i >= 0; i--)
      if (at >= weeks[i].start) {
        if (i < weeks.length) {
          weeks[i].pts += pointsOf(t);
          weeks[i].count++;
        }
        break;
      }
  }
  return weeks;
}

export type Forecast = {
  remaining: number;
  unsized: number;
  avg: number;
  /** En iyi ve en kötü bitiş (tarih), veri yoksa null */
  early: string | null;
  late: string | null;
  /** Hedef tarihe göre: 'ok' yetişir, 'risk' en kötü durumda gecikir, 'late' en iyi durumda bile gecikir */
  verdict: 'ok' | 'risk' | 'late' | 'nodata' | 'done';
  /** Yetişmek için kesilmesi gereken puan */
  cut: number;
};

/**
 * Kilometre taşı ne zaman biter? Tek kişi işleri sırayla yapar: bu taşa kadar olan bütün taşların kalan puanı
 * son 4 tam haftanın hızına bölünür. Hızın en yüksek ve en düşük haftası bir aralık verir (tek tarih yanıltır).
 */
export function forecast(b: Board, msId: string, now = new Date()): Forecast {
  const order = b.milestones.map(m => m.id);
  const upto = new Set(order.slice(0, Math.max(0, order.indexOf(msId)) + 1));
  const left = b.tasks.filter(t => active(t) && t.col !== 'done' && upto.has(t.ms));
  const remaining = left.reduce((s, t) => s + pointsOf(t), 0);
  const unsized = left.filter(t => !t.size).length;
  const weeks = velocity(b, 5, now)
    .slice(0, 4)
    .map(w => w.pts); // bu hafta yarım olduğu için sayılmaz
  const avg = weeks.reduce((s, x) => s + x, 0) / weeks.length;
  const m = b.milestones.find(x => x.id === msId);
  const base: Forecast = { remaining, unsized, avg: Math.round(avg * 10) / 10, early: null, late: null, verdict: 'nodata', cut: 0 };
  if (!remaining) return { ...base, verdict: 'done' };
  if (avg <= 0) return base;
  const hi = Math.max(...weeks),
    lo = Math.max(Math.min(...weeks), avg / 2);
  const day = (w: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + Math.ceil(w * 7));
    return isoDay(d);
  };
  const early = day(remaining / hi),
    late = day(remaining / lo);
  if (!m?.due) return { ...base, early, late, verdict: 'ok' };
  const weeksLeft = Math.max(0, (new Date(m.due + 'T12:00:00').getTime() - now.getTime()) / (7 * 864e5));
  const can = Math.floor(avg * weeksLeft);
  return { ...base, early, late, verdict: early > m.due ? 'late' : late > m.due ? 'risk' : 'ok', cut: Math.max(0, remaining - can) };
}

/** Kalan işin disiplinlere dağılımı (puan). */
export function discSplit(b: Board, msId = '') {
  const out = new Map<Disc | '', number>();
  for (const t of b.tasks) if (active(t) && t.col !== 'done' && (!msId || t.ms === msId)) out.set(t.disc || '', (out.get(t.disc || '') || 0) + pointsOf(t));
  return [...out.entries()].sort((a, c) => c[1] - a[1]);
}

/** Bugün için öneriler: bugün listesinde olmayan, engelsiz, kapsamdaki işler; yarım kalanlar ve acil olanlar önce. */
export function suggestions(b: Board, today = todayIso(), n = 6) {
  const score = (t: Task) =>
    (t.col === 'doing' ? 100 : 0) +
    (isBug(t) && (t.bug?.sev || 3) <= 2 ? 60 : 0) +
    t.prio * 20 +
    (t.due ? Math.max(0, 40 - Math.max(0, daysUntil(t.due))) : 0) +
    (t.size === 'S' ? 8 : 0);
  return b.tasks
    .filter(t => active(t) && t.col !== 'done' && t.today !== today && !isBlocked(b, t))
    .sort((a, c) => score(c) - score(a))
    .slice(0, n);
}

export function week(b: Board) {
  const ws = weekStart(),
    prev = new Date(ws);
  prev.setDate(prev.getDate() - 7);
  const at = (s: string) => (s ? new Date(s) : null),
    td = todayIso(),
    t = b.tasks.filter(active);
  const ge = (d: Date | null, x: Date) => !!d && d >= x;
  return {
    ws,
    done: t.filter(x => x.col === 'done' && ge(at(x.doneAt), ws)),
    donePrev: t.filter(x => x.col === 'done' && ge(at(x.doneAt), prev) && !ge(at(x.doneAt), ws)),
    added: t.filter(x => ge(at(x.created), ws)),
    late: t.filter(x => x.col !== 'done' && x.due && x.due < td),
    next: b.milestones.filter(m => m.due && m.due >= td).sort((a, c) => a.due.localeCompare(c.due))[0],
  };
}

/** Geçen haftanın özeti: bitirilen puan, odak süresi, en çok çalışılan disiplin. */
export function lastWeek(b: Board, now = new Date()) {
  const end = weekStart(now),
    start = new Date(end);
  start.setDate(start.getDate() - 7);
  const s = isoDay(start),
    e = isoDay(end);
  const done = b.tasks.filter(t => t.col === 'done' && t.doneAt && new Date(t.doneAt) >= start && new Date(t.doneAt) < end && t.scope !== 'cut');
  const min = (b.focus || []).filter(f => f.d >= s && f.d < e).reduce((x, f) => x + f.min, 0);
  const disc = new Map<string, number>();
  for (const t of done) if (t.disc) disc.set(t.disc, (disc.get(t.disc) || 0) + pointsOf(t));
  const top = [...disc.entries()].sort((a, c) => c[1] - a[1])[0];
  return { start: s, count: done.length, pts: done.reduce((x, t) => x + pointsOf(t), 0), min, top: top ? discOf(top[0])?.[1] || '' : '' };
}

export function summary(b: Board) {
  const w = week(b),
    end = new Date(w.ws);
  end.setDate(end.getDate() + 6);
  const f = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long' });
  const out = [
    `## Haftalık özet (${f.format(w.ws)} – ${f.format(end)})`,
    '',
    `- **Biten:** ${w.done.length} (geçen hafta ${w.donePrev.length})`,
    `- **Eklenen:** ${w.added.length}`,
    `- **Geciken:** ${w.late.length}`,
  ];
  if (w.next) {
    const p = msProgress(b, w.next.id);
    out.push(`- **Sıradaki hedef:** ${w.next.title}, ${fmtDay(w.next.due)} (${daysUntil(w.next.due)} gün, %${p.pct} hazır)`);
  }
  if (w.done.length) out.push('', '### Bu hafta bitenler', ...w.done.map(t => `- [x] ${t.title}`));
  const doing = b.tasks.filter(t => t.col === 'doing' && active(t));
  if (doing.length) out.push('', '### Devam edenler', ...doing.map(t => `- ${t.title}`));
  if (w.late.length) out.push('', '### Gecikenler', ...w.late.map(t => `- [ ] ${t.title} (${fmtDay(t.due)})`));
  return out.join('\n') + '\n';
}

export function tasksMarkdown(b: Board) {
  const line = (t: Task) =>
    `- [${t.col === 'done' ? 'x' : ' '}] ${isBug(t) ? '🐞 ' : ''}${t.title}${t.size ? ` [${t.size}]` : ''}${t.due ? ` (${fmtDay(t.due)})` : ''}${t.col === 'doing' ? ' · yapılıyor' : ''}`;
  const parts = [`# ${b.title}`, ''];
  for (const m of [...b.milestones, { id: '', title: 'Kilometre taşı olmayanlar', due: '' }]) {
    const l = b.tasks.filter(t => t.ms === m.id && active(t));
    if (!l.length) continue;
    parts.push(`## ${m.title}${m.due ? ` · ${fmtDay(m.due)}` : ''}`, '', ...l.map(line), '');
  }
  const later = b.tasks.filter(t => t.scope === 'later'),
    cut = b.tasks.filter(t => t.scope === 'cut');
  if (later.length) parts.push('## Sonraya', '', ...later.map(t => `- ${t.title}${t.scopeNote ? ` — ${t.scopeNote}` : ''}`), '');
  if (cut.length) parts.push('## Kesildi', '', ...cut.map(t => `- ~~${t.title}~~${t.scopeNote ? ` — ${t.scopeNote}` : ''}`), '');
  return parts.join('\n') + '\n' + summary(b);
}
