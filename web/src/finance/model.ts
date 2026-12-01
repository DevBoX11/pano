/*
 * Finans sayfasının saf mantığı: türler, para biçimi, yevmiye önizlemesi, süzgeçler, hesap ağacı ve CSV.
 * Yevmiye kuralları sunucudaki Ledger::lines ile aynıdır (testler ikisinin de aynı sonucu verdiğini denetler).
 */
import type { XSheet } from '@/lib/excel';

export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';
export type Kind = 'expense' | 'income' | 'transfer';
export type Status = 'pending' | 'paid' | 'cancelled';
export type Currency = 'TRY' | 'USD' | 'EUR';
export type VatMode = 'included' | 'reverse';

export type Account = {
  code: string;
  name: string;
  type: AccountType;
  icon: string | null;
  note: string | null;
  active: boolean;
  system: boolean;
  debit: number;
  credit: number;
};
export type FinFile = { id: number; name: string; mime: string; size: number };
export type Entry = {
  id: number;
  date: string;
  kind: Kind;
  account_code: string;
  pay_code: string;
  amount: number;
  currency: Currency;
  rate: number;
  amount_try: number;
  vat_rate: number;
  /** included: KDV fiyata dahil; reverse: sorumlu sıfatıyla (yurt dışından hizmet, 2 No.lu KDV). paid_try: bankadan gerçekten çıkan/giren TL. */
  vat_mode: VatMode;
  paid_try: number | null;
  description: string;
  party: string | null;
  project: string | null;
  tags: string[];
  status: Status;
  stamped_by: number | null;
  stamped_at: string | null;
  created_by: number | null;
  created_at: string;
  updated_by: number | null;
  updated_at: string;
  files: FinFile[];
};
export type RateSettings = { type: 'buying' | 'selling'; day: 'same' | 'prev' };
export type FinData = { accounts: Account[]; entries: Entry[]; users: Record<string, string>; can_stamp: boolean; rate_settings: RateSettings };
/** TCMB'den gelen kur: date bültenin tarihi, rate ayara göre seçilmiş olan (alış ya da satış). */
export type RateInfo = { currency: string; date: string; bulletin: string | null; buying: number; selling: number; rate: number } & RateSettings;
export const RATE_TYPE_NAMES = { buying: 'döviz alış', selling: 'döviz satış' } as const;
export const RATE_DAY_NAMES = { same: 'işlem günü', prev: 'bir önceki iş günü' } as const;
/** Kur sayısını virgüllü yazar (34.1 → "34,1000"). */
export const rateText = (v: number) => v.toLocaleString('tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: 6 });

export const TYPE_NAMES: Record<AccountType, string> = {
  asset: 'Varlıklar',
  liability: 'Borçlar',
  equity: 'Özkaynaklar',
  income: 'Gelirler',
  expense: 'Giderler',
};
export const TYPE_ORDER: AccountType[] = ['asset', 'liability', 'equity', 'income', 'expense'];
export const KIND_NAMES: Record<Kind, string> = { expense: 'Gider', income: 'Gelir', transfer: 'Aktarım' };
export const CURRENCIES: Currency[] = ['TRY', 'USD', 'EUR'];
export const VAT_RATES = [0, 1, 10, 20];
/** Durum damgasının adı kayıt türüne göre değişir: gider "ödendi", gelir "tahsil edildi". */
export function statusName(s: Status, kind: Kind) {
  if (s === 'pending') return kind === 'income' ? 'Tahsil bekliyor' : kind === 'expense' ? 'Ödeme bekliyor' : 'Bekliyor';
  if (s === 'paid') return kind === 'income' ? 'Tahsil edildi' : kind === 'expense' ? 'Ödendi' : 'Tamamlandı';
  return 'İptal';
}
const MONEY_TYPES: AccountType[] = ['asset', 'liability'];
/** Otomatik karşı hesaplar (sunucudaki ChartOfAccounts ile aynı). Başvuru için tutulur. @public */
export const PAYABLE = '320',
  RECEIVABLE = '120',
  VAT_IN = '191',
  VAT_OUT = '391',
  TAX_PAYABLE = '360',
  FX_GAIN = '646',
  FX_LOSS = '656';
/** Gider kaydında seçilebilen duran varlıklar: 25 (255 Demirbaşlar), 26 (260 Haklar). */
const isCapex = (a: { code: string; type: AccountType }) => a.type === 'asset' && ['25', '26'].includes(a.code.slice(0, 2));
/** "Hazır değerler": kasa, banka ve ödeme hesapları. */
export const CASH_PREFIXES = ['100', '101', '102', '108'];

/* ---------- para ---------- */
const fmtCache = new Map<string, Intl.NumberFormat>();
export function money(v: number, cur: Currency | string = 'TRY') {
  let f = fmtCache.get(cur);
  if (!f) {
    f = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: cur, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    fmtCache.set(cur, f);
  }
  return f.format(Math.abs(v) < 0.005 ? 0 : v);
}
/** "1.234,56", "1234.56", "1.200" (bin iki yüz), "20,5" → sayı. Geçersizse NaN. */
export function parseAmount(s: string): number {
  const t = s.replace(/\s|₺|\$|€|TL/gi, '').trim();
  if (!t) return NaN;
  // Türkçede nokta binlik ayırıcıdır: "1.200" bin iki yüz, "1.234.567" bir milyon… Virgül varsa ondalıktır.
  // Virgülsüz tek nokta ve ardından tam üç hane yoksa ("20.5", "1.25") ondalık sayılır.
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t;
  return /^-?\d+(\.\d+)?$/.test(norm) ? Number(norm) : NaN;
}
export const toTry = (amount: number, rate: number) => Math.round(Math.round(amount * 100) * rate) / 100;

/* ---------- yevmiye ---------- */
export type Line = { code: string; debit: number; credit: number };
/**
 * Kaydın yevmiye satırları (TL). İptal kayıtta satır yoktur. Sunucudaki Ledger::lines ile birebir aynıdır.
 * vatMode reverse: KDV fiyatın üstüne hesaplanır, 191 borç / 360 alacak (yurt dışından hizmet).
 * paidTry: bankadan çıkan (giren) gerçek TL; TCMB karşılığından farkı ödeme anında 656 Kambiyo Zararları / 646 Kambiyo Kârları'na yazılır.
 */
export function journal(
  kind: Kind,
  status: Status,
  account: string,
  pay: string,
  grossTry: number,
  vatRate: number,
  vatMode: VatMode = 'included',
  paidTry: number | null = null,
): Line[] {
  const g = Math.round(grossTry * 100);
  if (status === 'cancelled' || g <= 0) return [];
  const L = (code: string, d: number, c: number): Line => ({ code, debit: d / 100, credit: c / 100 });
  if (kind === 'transfer') return [L(account, g, 0), L(pay, 0, g)];
  const paid = status === 'paid' && paidTry != null && paidTry > 0 ? Math.round(paidTry * 100) : g,
    fx = paid - g;
  if (kind === 'expense') {
    const reverse = vatMode === 'reverse';
    const vat = vatRate > 0 ? (reverse ? Math.round((g * vatRate) / 100) : g - Math.round(g / (1 + vatRate / 100))) : 0;
    return [
      L(account, reverse ? g : g - vat, 0),
      ...(vat > 0 ? [L(VAT_IN, vat, 0)] : []),
      ...(fx > 0 ? [L(FX_LOSS, fx, 0)] : []),
      L(status === 'pending' ? PAYABLE : pay, 0, paid),
      ...(fx < 0 ? [L(FX_GAIN, 0, -fx)] : []),
      ...(reverse && vat > 0 ? [L(TAX_PAYABLE, 0, vat)] : []),
    ];
  }
  const net = vatRate > 0 ? Math.round(g / (1 + vatRate / 100)) : g,
    vat = g - net;
  return [
    L(status === 'pending' ? RECEIVABLE : pay, paid, 0),
    ...(fx < 0 ? [L(FX_LOSS, -fx, 0)] : []),
    L(account, 0, net),
    ...(vat > 0 ? [L(VAT_OUT, 0, vat)] : []),
    ...(fx > 0 ? [L(FX_GAIN, 0, fx)] : []),
  ];
}
/** Kayıttan yevmiye satırları. */
export const entryJournal = (e: Entry) => journal(e.kind, e.status, e.account_code, e.pay_code, e.amount_try, e.vat_rate, e.vat_mode || 'included', e.paid_try);

/* ---------- hesaplar ---------- */
export const parentCode = (code: string) => (code.includes('.') ? code.slice(0, code.lastIndexOf('.')) : null);
export const depth = (code: string) => code.split('.').length - 1;
/** Bir hesabın bakiyesi, alt hesaplarıyla birlikte. Varlık ve giderde borç − alacak; diğerlerinde alacak − borç. */
export function balance(accounts: Account[], code: string) {
  let d = 0,
    c = 0;
  for (const a of accounts)
    if (a.code === code || a.code.startsWith(code + '.')) {
      d += a.debit;
      c += a.credit;
    }
  const type = accounts.find(a => a.code === code)?.type;
  const v = type === 'asset' || type === 'expense' ? d - c : c - d;
  return Math.round(v * 100) / 100;
}
export const hasChildren = (accounts: Account[], code: string) => accounts.some(a => a.code.startsWith(code + '.'));
/** Kayıtta seçilebilecek hesaplar: türüne uyan, açık hesaplar. Alt hesabı olan üst hesap seçilmez (kayıt alt hesaba gider). */
export function choices(accounts: Account[], kind: Kind, side: 'account' | 'pay', keep?: string) {
  // Aktarımda paranın çıktığı hesap özkaynak da olabilir: 500 Sermaye → 102 Banka (açılış bakiyesi, sermaye koyma)
  const want: AccountType[] =
    kind === 'transfer' && side === 'pay'
      ? [...MONEY_TYPES, 'equity']
      : side === 'pay' || kind === 'transfer'
        ? MONEY_TYPES
        : [kind === 'expense' ? 'expense' : 'income'];
  // Gider kaydında demirbaş (255) ve hak (260) alımı da seçilebilir
  const ok = (a: Account) => want.includes(a.type) || (kind === 'expense' && side === 'account' && isCapex(a));
  return accounts.filter(a => (a.active || a.code === keep) && ok(a) && (!hasChildren(accounts, a.code) || a.code === keep));
}

/* ---------- banka görünümü (docs/superpowers/specs/2026-11-26-finans-banka-design.md) ---------- */
const r2 = (v: number) => Math.round(v * 100) / 100;
const under = (c: string, code: string) => c === code || c.startsWith(code + '.');
/** Kaydın bir hesaba (alt hesaplarıyla) TL etkisi. Varlıkta giren +, borçta artış +. İptalde 0. */
export function movement(e: Entry, code: string, type: AccountType): number {
  let d = 0,
    c = 0;
  for (const l of entryJournal(e))
    if (under(l.code, code)) {
      d += l.debit;
      c += l.credit;
    }
  return r2(type === 'asset' || type === 'expense' ? d - c : c - d);
}
/** Eskiden yeniye sıralı (tarih, sonra kimlik). */
const chrono = (a: Entry, b: Entry) => (a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1);
/** Ekstre bakiyesi: hesabı etkileyen her kaydın işlem sonrası bakiyesi (kimlik → bakiye). */
export function runningBalances(entries: Entry[], code: string, type: AccountType): Map<number, number> {
  const out = new Map<number, number>();
  let bal = 0;
  for (const e of [...entries].sort(chrono)) {
    const m = movement(e, code, type);
    if (!m) continue;
    bal = r2(bal + m);
    out.set(e.id, bal);
  }
  return out;
}
export type Day = { date: string; items: Entry[]; net: number };
/** Ekstre günleri: yeniden eskiye; gün içinde yeni kayıt önce; net = gelir − gider (TL, iptal hariç). */
export function groupByDay(entries: Entry[]): Day[] {
  const days = new Map<string, Day>();
  for (const e of [...entries].sort((a, b) => -chrono(a, b))) {
    let d = days.get(e.date);
    if (!d) days.set(e.date, (d = { date: e.date, items: [], net: 0 }));
    d.items.push(e);
    if (e.status !== 'cancelled') d.net = r2(d.net + (e.kind === 'income' ? e.amount_try : e.kind === 'expense' ? -e.amount_try : 0));
  }
  return [...days.values()];
}
/** Son n günün gün sonu nakit toplamı (kasa, banka, ödeme hesapları); başlangıç bakiyesi önceki kayıtlardan. */
export function cashTrend(entries: Entry[], n = 30, today = new Date()): { date: string; value: number }[] {
  const cash = (e: Entry) => CASH_PREFIXES.reduce((s, p) => s + movement(e, p, 'asset'), 0);
  const sorted = [...entries].sort(chrono);
  const out: { date: string; value: number }[] = [];
  let bal = 0,
    i = 0;
  for (let k = n - 1; k >= 0; k--) {
    const day = iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - k));
    while (i < sorted.length && sorted[i].date <= day) bal = r2(bal + cash(sorted[i++]));
    out.push({ date: day, value: bal });
  }
  return out;
}
/** Talimat adımları: 1 talimat (kayıt var) → 2 ödendi → 3 onay (damga kaydı kilitler, bu yüzden en sonda). current: sıradaki adım, 0 = tamam. */
export function steps(e: Entry): { paid: boolean; approved: boolean; current: 0 | 2 | 3 } {
  const paid = e.status === 'paid',
    approved = !!e.stamped_at;
  return { paid, approved, current: !paid ? 2 : !approved ? 3 : 0 };
}
/** Talimatlar sekmesinin üç grubu (aktarım ve iptal hariç), yeniden eskiye. */
export function instructionGroups(entries: Entry[]) {
  const live = entries.filter(e => e.kind !== 'transfer' && e.status !== 'cancelled').sort((a, b) => -chrono(a, b));
  return {
    approve: live.filter(e => !e.stamped_at),
    pay: live.filter(e => e.status === 'pending'),
    docs: live.filter(e => !e.files.length),
  };
}

/* ---------- süzgeçler ---------- */
export type Period = 'all' | 'month' | 'prev' | 'quarter' | 'year' | 'custom';
export type Filter = {
  q: string;
  kind: Kind | 'all';
  period: Period;
  from: string;
  to: string;
  account: string;
  status: Status | 'all';
  stamp: 'all' | 'on' | 'off';
  currency: Currency | 'all';
  files: 'all' | 'with' | 'without';
};
export const EMPTY_FILTER: Filter = {
  q: '',
  kind: 'all',
  period: 'all',
  from: '',
  to: '',
  account: '',
  status: 'all',
  stamp: 'all',
  currency: 'all',
  files: 'all',
};
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Dönemin başlangıç ve bitiş tarihi (bugüne göre). */
export function periodRange(p: Period, today = new Date(), from = '', to = ''): [string, string] {
  const y = today.getFullYear(),
    m = today.getMonth();
  switch (p) {
    case 'month':
      return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
    case 'prev':
      return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
    case 'quarter': {
      const q = Math.floor(m / 3) * 3;
      return [iso(new Date(y, q, 1)), iso(new Date(y, q + 3, 0))];
    }
    case 'year':
      return [`${y}-01-01`, `${y}-12-31`];
    case 'custom':
      return [from, to];
    default:
      return ['', ''];
  }
}
const fold = (s: string) => s.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
/** Süzgece uyan kayıtlar. Arama açıklama, karşı taraf, proje, etiket, hesap adı/kodu ve tutarda yapılır. */
export function filterEntries(entries: Entry[], f: Filter, accounts: Account[], today = new Date()) {
  const [from, to] = periodRange(f.period, today, f.from, f.to);
  const names = new Map(accounts.map(a => [a.code, a.name]));
  const words = fold(f.q.trim()).split(/\s+/).filter(Boolean);
  return entries.filter(e => {
    if (f.kind !== 'all' && e.kind !== f.kind) return false;
    if (from && e.date < from) return false;
    if (to && e.date > to) return false;
    if (f.account && ![e.account_code, e.pay_code].some(c => c === f.account || c.startsWith(f.account + '.'))) return false;
    if (f.status !== 'all' && e.status !== f.status) return false;
    if (f.stamp === 'on' && !e.stamped_at) return false;
    if (f.stamp === 'off' && e.stamped_at) return false;
    if (f.currency !== 'all' && e.currency !== f.currency) return false;
    if (f.files === 'with' && !e.files.length) return false;
    if (f.files === 'without' && e.files.length) return false;
    if (!words.length) return true;
    const hay = fold(
      [
        e.description,
        e.party,
        e.project,
        ...e.tags,
        e.account_code,
        names.get(e.account_code),
        e.pay_code,
        names.get(e.pay_code),
        e.amount.toFixed(2),
        e.amount.toFixed(2).replace('.', ','),
        e.currency,
        `#${e.id}`,
      ]
        .filter(Boolean)
        .join(' '),
    );
    return words.every(w => hay.includes(w));
  });
}
export const activeFilters = (f: Filter) =>
  (Object.keys(EMPTY_FILTER) as (keyof Filter)[]).filter(k => k !== 'q' && k !== 'from' && k !== 'to' && f[k] !== EMPTY_FILTER[k]).length;

/** Gelir, gider ve net (TL). İptal kayıtlar sayılmaz. */
export function totals(entries: Entry[]) {
  let income = 0,
    expense = 0;
  for (const e of entries) {
    if (e.status === 'cancelled') continue;
    if (e.kind === 'income') income += e.amount_try;
    else if (e.kind === 'expense') expense += e.amount_try;
  }
  return { income: Math.round(income * 100) / 100, expense: Math.round(expense * 100) / 100, net: Math.round((income - expense) * 100) / 100 };
}
/** Son n ayın gelir ve gideri (grafik için). */
export function monthly(entries: Entry[], n = 12, today = new Date()) {
  const out: { key: string; label: string; income: number; expense: number }[] = [];
  const fmt = new Intl.DateTimeFormat('tr-TR', { month: 'short' });
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    out.push({ key: iso(d).slice(0, 7), label: fmt.format(d), income: 0, expense: 0 });
  }
  const by = new Map(out.map(o => [o.key, o]));
  for (const e of entries) {
    const o = by.get(e.date.slice(0, 7));
    if (!o || e.status === 'cancelled') continue;
    if (e.kind === 'income') o.income += e.amount_try;
    else if (e.kind === 'expense') o.expense += e.amount_try;
  }
  for (const o of out) {
    o.income = Math.round(o.income);
    o.expense = Math.round(o.expense);
  }
  return out;
}

/* ---------- dışa aktarma ---------- */
const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const num = (v: number) => v.toFixed(2).replace('.', ',');
/** Excel'in Türkçe ayarıyla açılan CSV (noktalı virgül, virgüllü ondalık, UTF-8 BOM). */
export function entriesCsv(entries: Entry[], accounts: Account[], users: Record<string, string>) {
  const name = (c: string) => accounts.find(a => a.code === c)?.name || '';
  const head = [
    'No',
    'Tarih',
    'Tür',
    'Açıklama',
    'Karşı taraf',
    'Hesap kodu',
    'Hesap',
    'Ödeme hesabı kodu',
    'Ödeme hesabı',
    'Tutar',
    'Para birimi',
    'Kur',
    'Tutar (TL)',
    'Bankadan çıkan/giren TL',
    'KDV %',
    'KDV türü',
    'Durum',
    'Onay',
    'Proje',
    'Etiketler',
    'Belge sayısı',
  ];
  const rows = entries.map(e => [
    e.id,
    e.date,
    KIND_NAMES[e.kind],
    e.description,
    e.party,
    e.account_code,
    name(e.account_code),
    e.pay_code,
    name(e.pay_code),
    num(e.amount),
    e.currency,
    e.rate.toString().replace('.', ','),
    num(e.amount_try),
    e.paid_try != null ? num(e.paid_try) : '',
    e.vat_rate,
    e.vat_rate ? (e.vat_mode === 'reverse' ? 'Sorumlu sıfatıyla' : 'Fiyata dahil') : '',
    statusName(e.status, e.kind),
    e.stamped_at ? `Onaylı (${users[String(e.stamped_by)] || ''} ${e.stamped_at.slice(0, 16)})` : '',
    e.project,
    e.tags.join(', '),
    e.files.length,
  ]);
  return '﻿' + [head, ...rows].map(r => r.map(csvCell).join(';')).join('\r\n');
}
/** Yevmiye defteri: her kaydın borç ve alacak satırları. */
export function journalCsv(entries: Entry[], accounts: Account[]) {
  const name = (c: string) => accounts.find(a => a.code === c)?.name || '';
  const rows: unknown[][] = [];
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)) {
    for (const l of entryJournal(e)) rows.push([e.id, e.date, l.code, name(l.code), e.description, l.debit ? num(l.debit) : '', l.credit ? num(l.credit) : '']);
  }
  return '﻿' + [['Fiş no', 'Tarih', 'Hesap kodu', 'Hesap', 'Açıklama', 'Borç', 'Alacak'], ...rows].map(r => r.map(csvCell).join(';')).join('\r\n');
}

/** Muhasebeci için tek Excel dosyası: kayıtlar, yevmiye defteri ve hesap toplamları ayrı sayfalarda. */
export function financeWorkbook(entries: Entry[], accounts: Account[], users: Record<string, string>, period: string): XSheet[] {
  const name = (c: string) => accounts.find(a => a.code === c)?.name || '';
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const lines = sorted.flatMap(e =>
    entryJournal(e).map(l => ({
      id: e.id,
      date: e.date,
      code: l.code,
      name: name(l.code),
      desc: e.description,
      debit: l.debit || null,
      credit: l.credit || null,
    })),
  );
  const byCode = new Map<string, { code: string; name: string; debit: number; credit: number }>();
  for (const l of lines) {
    const t = byCode.get(l.code) || { code: l.code, name: l.name, debit: 0, credit: 0 };
    t.debit += l.debit || 0;
    t.credit += l.credit || 0;
    byCode.set(l.code, t);
  }
  return [
    {
      name: 'Kayıtlar',
      title: `Gelir ve gider kayıtları · ${period}`,
      columns: [
        { header: 'No', key: 'id', fmt: 'int', width: 7 },
        { header: 'Tarih', key: 'date', fmt: 'date', width: 12 },
        { header: 'Tür', key: 'kind', width: 10 },
        { header: 'Açıklama', key: 'description', width: 38 },
        { header: 'Karşı taraf', key: 'party', width: 20 },
        { header: 'Hesap kodu', key: 'account_code', fmt: 'text', width: 11 },
        { header: 'Hesap', key: 'account', width: 26 },
        { header: 'Ödeme hesabı', key: 'pay', width: 24 },
        { header: 'Tutar', key: 'amount', fmt: 'num', width: 13 },
        { header: 'Para birimi', key: 'currency', width: 10 },
        { header: 'Kur', key: 'rate', fmt: 'num', width: 9 },
        { header: 'Tutar (TL)', key: 'amount_try', fmt: 'money', width: 15, sum: true },
        { header: 'KDV %', key: 'vat', fmt: 'int', width: 8 },
        { header: 'KDV türü', key: 'vat_mode', width: 16 },
        { header: 'Durum', key: 'status', width: 12 },
        { header: 'Onay', key: 'stamp', width: 26 },
        { header: 'Proje', key: 'project', width: 14 },
        { header: 'Etiketler', key: 'tags', width: 18 },
        { header: 'Belge', key: 'files', fmt: 'int', width: 7 },
      ],
      rows: sorted.map(e => ({
        id: e.id,
        date: e.date,
        kind: KIND_NAMES[e.kind],
        description: e.description,
        party: e.party,
        account_code: e.account_code,
        account: name(e.account_code),
        pay: `${e.pay_code} ${name(e.pay_code)}`,
        amount: e.amount,
        currency: e.currency,
        rate: e.rate,
        amount_try: e.status === 'cancelled' ? 0 : e.kind === 'expense' ? -e.amount_try : e.kind === 'income' ? e.amount_try : 0,
        vat: e.vat_rate || null,
        vat_mode: e.vat_rate ? (e.vat_mode === 'reverse' ? 'Sorumlu sıfatıyla' : 'Fiyata dahil') : '',
        status: statusName(e.status, e.kind),
        stamp: e.stamped_at ? `Onaylı · ${users[String(e.stamped_by)] || ''} ${e.stamped_at.slice(0, 16)}` : '',
        project: e.project,
        tags: e.tags.join(', '),
        files: e.files.length,
      })),
    },
    {
      name: 'Yevmiye',
      title: `Yevmiye defteri · ${period}`,
      columns: [
        { header: 'Fiş no', key: 'id', fmt: 'int', width: 8 },
        { header: 'Tarih', key: 'date', fmt: 'date', width: 12 },
        { header: 'Hesap kodu', key: 'code', fmt: 'text', width: 11 },
        { header: 'Hesap', key: 'name', width: 30 },
        { header: 'Açıklama', key: 'desc', width: 40 },
        { header: 'Borç', key: 'debit', fmt: 'money', width: 15, sum: true },
        { header: 'Alacak', key: 'credit', fmt: 'money', width: 15, sum: true },
      ],
      rows: lines,
    },
    {
      name: 'Hesap toplamları',
      title: `Hesap toplamları (mizan) · ${period}`,
      columns: [
        { header: 'Hesap kodu', key: 'code', fmt: 'text', width: 11 },
        { header: 'Hesap', key: 'name', width: 34 },
        { header: 'Borç', key: 'debit', fmt: 'money', width: 15, sum: true },
        { header: 'Alacak', key: 'credit', fmt: 'money', width: 15, sum: true },
        { header: 'Bakiye', key: 'bal', fmt: 'money', width: 15 },
      ],
      rows: [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code)).map(t => ({ ...t, bal: Math.round((t.debit - t.credit) * 100) / 100 })),
    },
  ];
}
