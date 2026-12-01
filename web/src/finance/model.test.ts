import { describe, expect, it } from 'vitest';
import {
  activeFilters,
  balance,
  cashTrend,
  groupByDay,
  instructionGroups,
  movement,
  runningBalances,
  steps,
  entryJournal,
  choices,
  EMPTY_FILTER,
  entriesCsv,
  filterEntries,
  financeWorkbook,
  journal,
  journalCsv,
  monthly,
  parseAmount,
  periodRange,
  toTry,
  totals,
  type Account,
  type Entry,
} from './model';

const acc = (code: string, type: Account['type'], debit = 0, credit = 0, active = true): Account => ({
  code,
  name: 'Hesap ' + code,
  type,
  icon: null,
  note: null,
  active,
  system: true,
  debit,
  credit,
});
const ACCOUNTS = [
  acc('102', 'asset'),
  acc('102.01', 'asset', 1000, 685),
  acc('320', 'liability'),
  acc('750', 'expense'),
  acc('750.01', 'expense', 685),
  acc('750.02', 'expense', 0, 0, false),
  acc('601', 'income'),
  acc('601.02', 'income'),
];
const entry = (p: Partial<Entry>): Entry => ({
  id: 1,
  date: '2026-11-10',
  kind: 'expense',
  account_code: '750.01',
  pay_code: '102.01',
  amount: 20,
  currency: 'USD',
  rate: 34.25,
  amount_try: 685,
  vat_rate: 0,
  vat_mode: 'included',
  paid_try: null,
  description: 'ChatGPT Plus',
  party: 'OpenAI',
  project: 'Örnek oyun',
  tags: ['yapay zekâ'],
  status: 'paid',
  stamped_by: null,
  stamped_at: null,
  created_by: 1,
  created_at: '',
  updated_by: 1,
  updated_at: '',
  files: [],
  ...p,
});

describe('yevmiye (sunucudaki FinanceTest ile aynı sonuçlar)', () => {
  it('dövizli gider', () => {
    expect(toTry(20, 34.25)).toBe(685);
    expect(journal('expense', 'paid', '750.01', '102.01', 685, 0)).toEqual([
      { code: '750.01', debit: 685, credit: 0 },
      { code: '102.01', debit: 0, credit: 685 },
    ]);
  });
  it('KDV ayrılır, bekleyen gider 320e, bekleyen gelir 120ye yazılır, iptalde satır yok', () => {
    expect(journal('expense', 'paid', '770.01', '102.01', 1200, 20).map(l => [l.code, l.debit, l.credit])).toEqual([
      ['770.01', 1000, 0],
      ['191', 200, 0],
      ['102.01', 0, 1200],
    ]);
    expect(journal('income', 'paid', '601.02', '136.01', 118, 20).map(l => [l.code, l.debit, l.credit])).toEqual([
      ['136.01', 118, 0],
      ['601.02', 0, 98.33],
      ['391', 0, 19.67],
    ]);
    expect(journal('expense', 'pending', '750.01', '102.01', 685, 0)[1].code).toBe('320');
    expect(journal('income', 'pending', '601.01', '102.01', 1825, 0)[0].code).toBe('120');
    expect(journal('transfer', 'paid', '102.01', '136.01', 118, 20).map(l => [l.code, l.debit, l.credit])).toEqual([
      ['102.01', 118, 0],
      ['136.01', 0, 118],
    ]);
    expect(journal('expense', 'cancelled', '750.01', '102.01', 685, 0)).toEqual([]);
  });
  it('borç ve alacak her zaman eşit', () => {
    for (const k of ['expense', 'income', 'transfer'] as const)
      for (const s of ['pending', 'paid'] as const)
        for (const v of [0, 1, 10, 20])
          for (const g of [0.01, 0.99, 123.45, 1000.01]) {
            const l = journal(k, s, '770.01', '102.01', g, v);
            expect(Math.round(l.reduce((a, x) => a + x.debit, 0) * 100)).toBe(Math.round(l.reduce((a, x) => a + x.credit, 0) * 100));
          }
  });
});

describe('sorumlu KDV, kur farkı ve demirbaş (sunucudaki testlerle aynı)', () => {
  const J = (l: ReturnType<typeof journal>) => l.map(x => [x.code, x.debit, x.credit]);
  it('kur farkı: gider ve gelirde 656/646', () => {
    expect(J(journal('expense', 'paid', '750.01', '102.01', 685, 0, 'included', 692.4))).toEqual([
      ['750.01', 685, 0],
      ['656', 7.4, 0],
      ['102.01', 0, 692.4],
    ]);
    expect(J(journal('expense', 'paid', '750.01', '102.01', 685, 0, 'included', 680))).toEqual([
      ['750.01', 685, 0],
      ['102.01', 0, 680],
      ['646', 0, 5],
    ]);
    expect(J(journal('expense', 'pending', '750.01', '102.01', 685, 0, 'included', 692.4))).toEqual([
      ['750.01', 685, 0],
      ['320', 0, 685],
    ]);
    expect(J(journal('income', 'paid', '601.01', '102.01', 1825, 0, 'included', 1810))).toEqual([
      ['102.01', 1810, 0],
      ['656', 15, 0],
      ['601.01', 0, 1825],
    ]);
  });
  it('sorumlu sıfatıyla KDV: 191 borç, 360 alacak', () => {
    expect(J(journal('expense', 'paid', '750.01', '102.01', 685, 20, 'reverse'))).toEqual([
      ['750.01', 685, 0],
      ['191', 137, 0],
      ['102.01', 0, 685],
      ['360', 0, 137],
    ]);
    expect(J(journal('expense', 'paid', '750.01', '102.01', 685, 20, 'reverse', 690))).toEqual([
      ['750.01', 685, 0],
      ['191', 137, 0],
      ['656', 5, 0],
      ['102.01', 0, 690],
      ['360', 0, 137],
    ]);
    expect(J(entryJournal(entry({ vat_rate: 20, vat_mode: 'reverse' })))).toEqual([
      ['750.01', 685, 0],
      ['191', 137, 0],
      ['102.01', 0, 685],
      ['360', 0, 137],
    ]);
  });
  it('demirbaş ve hak gider kaydında seçilir, kasa seçilmez', () => {
    const list = [...ACCOUNTS, acc('255', 'asset'), acc('260', 'asset'), acc('100', 'asset')];
    const codes = choices(list, 'expense', 'account').map(a => a.code);
    expect(codes).toEqual(expect.arrayContaining(['750.01', '255', '260']));
    expect(codes).not.toContain('100');
    expect(choices(list, 'income', 'account').map(a => a.code)).not.toContain('255');
  });
  it('her kombinasyonda borç = alacak', () => {
    for (const k of ['expense', 'income'] as const)
      for (const s of ['pending', 'paid'] as const)
        for (const v of [0, 20])
          for (const m of ['included', 'reverse'] as const)
            for (const p of [null, 99.99, 140.01]) {
              if (m === 'reverse' && (k !== 'expense' || !v)) continue;
              const l = journal(k, s, '770.01', '102.01', 123.45, v, m, p);
              expect(Math.round(l.reduce((a, x) => a + x.debit, 0) * 100)).toBe(Math.round(l.reduce((a, x) => a + x.credit, 0) * 100));
            }
  });
});

describe('tutar okuma', () => {
  it('Türkçe ve İngilizce yazımı anlar', () => {
    expect(parseAmount('1.234,56')).toBe(1234.56);
    expect(parseAmount('1234.56')).toBe(1234.56);
    expect(parseAmount('1.234.567')).toBe(1234567);
    expect(parseAmount('1.200')).toBe(1200);
    expect(parseAmount('12.500')).toBe(12500);
    expect(parseAmount('20.5')).toBe(20.5);
    expect(parseAmount('1.25')).toBe(1.25);
    expect(parseAmount('₺ 20,5')).toBe(20.5);
    expect(parseAmount('abc')).toBeNaN();
    expect(parseAmount('')).toBeNaN();
  });
});

describe('hesaplar', () => {
  it('bakiye alt hesaplarla toplanır ve türüne göre işaret alır', () => {
    expect(balance(ACCOUNTS, '102')).toBe(315);
    expect(balance(ACCOUNTS, '750')).toBe(685);
  });
  it('kayıtta yalnızca uygun, açık ve en alt hesaplar seçilir', () => {
    expect(choices(ACCOUNTS, 'expense', 'account').map(a => a.code)).toEqual(['750.01']);
    expect(choices(ACCOUNTS, 'expense', 'account', '750.02').map(a => a.code)).toEqual(['750.01', '750.02']); // kayıtta zaten seçiliyse kalır
    expect(choices(ACCOUNTS, 'income', 'account').map(a => a.code)).toEqual(['601.02']);
    expect(choices(ACCOUNTS, 'expense', 'pay').map(a => a.code)).toEqual(['102.01', '320']);
    expect(choices([...ACCOUNTS, acc('500', 'equity')], 'transfer', 'pay').map(a => a.code)).toContain('500');
    expect(choices([...ACCOUNTS, acc('500', 'equity')], 'transfer', 'account').map(a => a.code)).not.toContain('500');
  });
});

describe('süzgeç ve arama', () => {
  const list = [
    entry({ id: 1 }),
    entry({
      id: 2,
      kind: 'income',
      account_code: '601.02',
      pay_code: '102.01',
      amount: 118,
      currency: 'TRY',
      rate: 1,
      amount_try: 118,
      description: 'Elmas paketi',
      party: 'Google Play',
      tags: ['iap'],
      date: '2026-10-03',
      status: 'pending',
      stamped_at: '2026-10-04 10:00:00',
      files: [{ id: 1, name: 'f.pdf', mime: 'application/pdf', size: 10 }],
    }),
    entry({ id: 3, status: 'cancelled', description: 'İptal edilen abonelik', date: '2025-12-30' }),
  ];
  const f = (p: Partial<typeof EMPTY_FILTER>) => filterEntries(list, { ...EMPTY_FILTER, ...p }, ACCOUNTS, new Date(2026, 10, 12)).map(e => e.id);
  it('arama: açıklama, karşı taraf, etiket, hesap adı, tutar; Türkçe harflerden bağımsız', () => {
    expect(f({ q: 'openai' })).toEqual([1, 3]);
    expect(f({ q: 'iptal' })).toEqual([3]);
    expect(f({ q: 'IAP' })).toEqual([2]);
    expect(f({ q: 'hesap 601.02' })).toEqual([2]);
    expect(f({ q: '118,00' })).toEqual([2]);
    expect(f({ q: 'yapay zeka' })).toEqual([1, 3]);
  });
  it('tür, dönem, hesap (alt hesaplarıyla), durum, onay, belge', () => {
    expect(f({ kind: 'income' })).toEqual([2]);
    expect(f({ period: 'month' })).toEqual([1]);
    expect(f({ period: 'prev' })).toEqual([2]);
    expect(f({ period: 'year' })).toEqual([1, 2]);
    expect(f({ account: '750' })).toEqual([1, 3]);
    expect(f({ status: 'pending' })).toEqual([2]);
    expect(f({ stamp: 'on' })).toEqual([2]);
    expect(f({ stamp: 'off' })).toEqual([1, 3]);
    expect(f({ files: 'with' })).toEqual([2]);
    expect(f({ currency: 'TRY' })).toEqual([2]);
    expect(activeFilters({ ...EMPTY_FILTER, kind: 'income', stamp: 'on', q: 'x' })).toBe(2);
  });
  it('dönem aralıkları', () => {
    const d = new Date(2026, 10, 12);
    expect(periodRange('month', d)).toEqual(['2026-11-01', '2026-11-30']);
    expect(periodRange('prev', d)).toEqual(['2026-10-01', '2026-10-31']);
    expect(periodRange('quarter', d)).toEqual(['2026-10-01', '2026-12-31']);
    expect(periodRange('custom', d, '2026-01-01', '')).toEqual(['2026-01-01', '']);
  });
  it('toplamlar ve aylık grafik iptali saymaz', () => {
    expect(totals(list)).toEqual({ income: 118, expense: 685, net: -567 });
    const m = monthly(list, 3, new Date(2026, 10, 12));
    expect(m.map(x => [x.key, x.income, x.expense])).toEqual([
      ['2026-09', 0, 0],
      ['2026-10', 118, 0],
      ['2026-11', 0, 685],
    ]);
  });
  it('CSV: Excel için noktalı virgül, virgüllü ondalık, tırnaklı metin', () => {
    const csv = entriesCsv([entry({ description: 'Abonelik; "Plus"' })], ACCOUNTS, { 1: 'Ali' });
    expect(csv.startsWith('﻿No;Tarih;Tür')).toBe(true);
    expect(csv).toContain('"Abonelik; ""Plus"""');
    expect(csv).toContain(';20,00;USD;34,25;685,00;');
    const j = journalCsv([entry({})], ACCOUNTS);
    expect(j.split('\r\n')).toHaveLength(3);
    expect(j).toContain('1;2026-11-10;750.01;Hesap 750.01;ChatGPT Plus;685,00;');
  });
});

describe('muhasebe Excel dosyası', () => {
  it('kayıtlar, yevmiye ve hesap toplamları dengeli', () => {
    const list = [
      entry({ id: 1 }),
      entry({ id: 2, kind: 'income', account_code: '601.02', amount: 1000, currency: 'TRY', rate: 1, amount_try: 1000 }),
      entry({ id: 3, status: 'cancelled' }),
    ];
    const [kayit, yevmiye, mizan] = financeWorkbook(list, ACCOUNTS, {}, 'Kasım 2026');
    expect(kayit.rows.map(r => r.amount_try)).toEqual([-685, 1000, 0]);
    expect(kayit.columns.find(c => c.key === 'amount_try')?.sum).toBe(true);
    const sum = (k: 'debit' | 'credit') => yevmiye.rows.reduce((s, r) => s + ((r[k] as number) || 0), 0);
    expect(sum('debit')).toBe(sum('credit'));
    const bank = mizan.rows.find(r => r.code === '102.01')!;
    expect(bank.bal).toBe(1000 - 685);
    expect(mizan.rows.map(r => r.code)).toEqual([...mizan.rows.map(r => r.code as string)].sort());
  });
});

describe('banka görünümü (ekstre, nakit, talimat)', () => {
  const E = [
    entry({ id: 1, date: '2026-11-01', kind: 'transfer', account_code: '102.01', pay_code: '500', amount: 1000, currency: 'TRY', rate: 1, amount_try: 1000 }),
    entry({ id: 2, date: '2026-11-03', amount_try: 300 }),
    entry({ id: 3, date: '2026-11-03', kind: 'income', account_code: '601.01', pay_code: '102.01', amount_try: 500 }),
    entry({ id: 4, date: '2026-11-05', amount_try: 200, status: 'pending' }),
    entry({ id: 5, date: '2026-11-06', amount_try: 50, status: 'cancelled' }),
  ];

  it('movement: kaydın bir hesaba etkisi (alt hesaplar dahil; varlıkta giren +, çıkan −)', () => {
    expect(movement(E[0], '102', 'asset')).toBe(1000);
    expect(movement(E[1], '102', 'asset')).toBe(-300);
    expect(movement(E[2], '102.01', 'asset')).toBe(500);
    // ödeme bekleyen gider bankadan çıkmaz (320 Satıcılara)
    expect(movement(E[3], '102', 'asset')).toBe(0);
    // borç hesabında artış +: kredi kartıyla gider kart borcunu artırır
    expect(movement(entry({ pay_code: '309.01', amount_try: 120 }), '309', 'liability')).toBe(120);
  });

  it('runningBalances: işlem sonrası bakiye (tarih, sonra kimlik sırasıyla); iptal ve etkisiz kayıt atlanır', () => {
    const b = runningBalances(E, '102', 'asset');
    expect(b.get(1)).toBe(1000);
    expect(b.get(2)).toBe(700);
    expect(b.get(3)).toBe(1200);
    expect(b.has(4)).toBe(false);
    expect(b.has(5)).toBe(false);
  });

  it('groupByDay: yeniden eskiye günler, gün içinde yeni kimlik önce; günün neti (TL, iptal hariç)', () => {
    const g = groupByDay(E);
    expect(g.map(d => d.date)).toEqual(['2026-11-06', '2026-11-05', '2026-11-03', '2026-11-01']);
    expect(g[2].items.map(e => e.id)).toEqual([3, 2]);
    expect(g[2].net).toBe(200);
    expect(g[0].net).toBe(0);
  });

  it('cashTrend: son n günün gün sonu nakit toplamı (kasa, banka, ödeme hesapları)', () => {
    const t = cashTrend(E, 7, new Date(2026, 10, 7));
    expect(t).toHaveLength(7);
    expect(t[0]).toEqual({ date: '2026-11-01', value: 1000 });
    expect(t[2]).toEqual({ date: '2026-11-03', value: 1200 });
    expect(t[6].value).toBe(1200);
  });

  it('steps: talimat → ödendi → onay (onay kaydı kilitler, bu yüzden en sonda)', () => {
    expect(steps(entry({ status: 'pending' }))).toEqual({ paid: false, approved: false, current: 2 });
    expect(steps(entry({}))).toEqual({ paid: true, approved: false, current: 3 });
    expect(steps(entry({ stamped_at: '2026-11-02 10:00:00' }))).toEqual({ paid: true, approved: true, current: 0 });
    // onaylı ama bekleyen (eski kayıt): sıradaki adım yine ödeme
    expect(steps(entry({ stamped_at: '2026-11-02 10:00:00', status: 'pending' }))).toEqual({ paid: false, approved: true, current: 2 });
  });

  it('instructionGroups: onaysız, ödeme bekleyen, belgesi eksik (aktarım ve iptal hariç)', () => {
    const g = instructionGroups(E);
    expect(g.approve.map(e => e.id)).toEqual([4, 3, 2]);
    expect(g.pay.map(e => e.id)).toEqual([4]);
    expect(g.docs.map(e => e.id)).toEqual([4, 3, 2]);
  });
});
