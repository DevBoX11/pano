import { describe, expect, it } from 'vitest';
import {
  colKey,
  computeTable,
  contentBudget,
  evalFormula,
  gddClean,
  gddMerge,
  gddTemplate,
  health,
  pillarFit,
  simulate,
  emptyFeature,
  type Economy,
  type Gdd,
} from './gdd';

describe('tasarım belgesi', () => {
  it('eski belge bozulmaz, araçlar başlangıç içeriğiyle gelir; boş listeler korunur', () => {
    const old = { title: 'Eski', sections: [{ id: 'ozet', title: 'Özet', status: 'draft', body: 'Merhaba' }] };
    const g = gddClean(old)!;
    expect(g.sections[0]).toMatchObject({ id: 'ozet', body: 'Merhaba', status: 'draft' });
    expect(g.pillars).toEqual([]);
    expect(g.tables!.map(t => t.unity)).toEqual(['Items']);
    expect(g.economy!.unlocks).toEqual([]);
    const emptied = gddClean({ ...old, pillars: [], tables: [], content: [] })!;
    expect([emptied.pillars, emptied.tables, emptied.content]).toEqual([[], [], []]);
    const t = gddTemplate();
    expect(gddClean(JSON.parse(JSON.stringify(t)))).toEqual(t);
  });

  it('özellik kartı temizlenir', () => {
    const g = gddClean({
      sections: [
        {
          id: 'balik',
          title: 'Balık tutma',
          kind: 'feature',
          feature: {
            fantasy: 'Göl kıyısında huzur',
            score: { 'p-acele': 2, kotu: 9 },
            scope: 'later',
            risk: 5,
            accept: [
              { id: 'a1', text: 'Olta atılır', task: 'tX' },
              { id: '!', text: 'x' },
            ],
          },
        },
      ],
    })!;
    const f = g.sections[0].feature!;
    expect(g.sections[0].kind).toBe('feature');
    expect(f).toMatchObject({ fantasy: 'Göl kıyısında huzur', scope: 'later', risk: 0, score: { 'p-acele': 2 } });
    expect(f.accept).toEqual([{ id: 'a1', text: 'Olta atılır', task: 'tX' }]);
    const pillars = ['p-acele', 'p-b', 'p-c', 'p-d'].map(id => ({ id, name: id, desc: '' }));
    expect(pillarFit(f, pillars)).toBe(25);
  });

  it('formüller: dört işlem, parantez, min/max/round, bozuk formül', () => {
    const row = { satis: 60, tohum: 20, saat: 12, gece: true, ad: 'Domates' };
    expect(evalFormula('(satis - tohum) / saat', row)).toBe(3.333);
    expect(evalFormula('round((satis-tohum)/saat, 1)', row)).toBe(3.3);
    expect(evalFormula('max(satis, 100) + gece * 5', row)).toBe(105);
    expect(evalFormula('-tohum * 2', row)).toBe(-40);
    expect(evalFormula('satis / 0', row)).toBeNull();
    expect(evalFormula('olmayan + 1', row)).toBeNull();
    expect(evalFormula('satis +', row)).toBeNull();
    expect(evalFormula('alert(1)', row)).toBeNull();
    const t = computeTable({
      id: 't',
      name: 'Ekinler',
      unity: 'Crops',
      cols: [
        { key: 'tohum', name: 'Tohum', type: 'number' },
        { key: 'satis', name: 'Satış', type: 'number' },
        { key: 'saat', name: 'Saat', type: 'number' },
        { key: 'kazanc', name: 'Kazanç', type: 'formula', formula: '(satis - tohum) / saat' },
      ],
      rows: [{ id: 'r1', tohum: 10, satis: 25, saat: 4 }],
    });
    expect(t.rows[0].kazanc).toBe(3.75);
    expect(colKey('Satış fiyatı', ['satis_fiyati'])).toBe('satis_fiyati_2');
    expect(colKey('1. gün', [])).toBe('a_1_gun');
  });

  it('ekonomi simülasyonu: açılım günleri ve uyarılar', () => {
    const e: Economy = {
      sessions: 2,
      days: 30,
      income: [{ id: 'i', name: 'Satış', amount: 50, growth: 0 }],
      unlocks: [
        { id: 'a', name: 'Çanta', cost: 200, target: 2 }, // günde 100 → 2. gün
        { id: 'b', name: 'Ev', cost: 2000, target: 5 }, // 22. gün → geç
        { id: 'c', name: 'Ada', cost: 100000, target: 25 }, // hiç
      ],
    };
    const r = simulate(e);
    expect(r.days[0]).toEqual({ day: 1, income: 100, balance: 100 });
    expect(r.unlocks.map(u => u.day)).toEqual([2, 22, null]);
    expect(r.warnings.map(w => w.kind).sort()).toEqual(['gap', 'late', 'never']);
    const idle = simulate({ ...e, unlocks: [e.unlocks[0]] });
    expect(idle.warnings.map(w => w.kind)).toEqual(['idle']);
    const grow = simulate({ ...e, days: 3, income: [{ id: 'i', name: 'x', amount: 100, growth: 10 }], unlocks: [] });
    expect(grow.days.map(d => d.income)).toEqual([200, 220, 242]);
  });

  it('içerik bütçesi tablodaki satır sayısını hazır sayar', () => {
    const g = gddTemplate();
    g.tables = [
      { id: 't-balik', name: 'Balıklar', unity: 'Fish', cols: [{ key: 'ad', name: 'Ad', type: 'text' }], rows: ['a', 'b', 'c'].map(id => ({ id, ad: id })) },
    ];
    g.content = [{ id: 'c1', name: 'Balık', target: 20, done: 0, size: 'S', table: 't-balik' }];
    const b = contentBudget(g);
    const fish = b.lines.find(l => l.name === 'Balık')!;
    expect(fish.done).toBe(3);
    expect(fish.left).toBe(17);
    expect(fish.pts).toBe(17);
    expect(b.pts).toBe(b.lines.reduce((s, l) => s + l.pts, 0));
  });

  it('belge sağlığı', () => {
    const g = gddTemplate();
    g.sections.push({
      id: 'balik',
      title: 'Balık tutma',
      hint: '',
      status: 'draft',
      body: '',
      kind: 'feature',
      feature: emptyFeature(),
      updated: '2026-09-01T00:00:00Z',
    });
    g.sections[0].body = '- [ ] Oyunun adı';
    g.pillars = [{ id: 'p1', name: 'Acele yok', desc: '' }];
    g.decisions = [{ id: 'd1', title: 'Kayıt bulutta mı?', why: '', alts: '', status: 'open', date: '', sec: '' }];
    const h = health(g, { balik: '2026-11-10T00:00:00Z' }, Date.parse('2026-11-14T00:00:00Z'));
    const kinds = h.items.map(i => i.kind);
    for (const k of ['empty', 'open', 'noaccept', 'nosuccess', 'nopillar', 'stale', 'decision']) expect(kinds).toContain(k);
    expect(h.pct).toBeGreaterThan(0);
  });

  it('listeler kimlikle birleşir, silinen silinir', () => {
    const srv = gddTemplate();
    srv.hooks = [{ id: 'h1', text: 'Günlük ödül', period: 'day' }];
    const local: Gdd = JSON.parse(JSON.stringify(srv));
    local.pillars!.push({ id: 'p-yeni', name: 'Yeni', desc: '' });
    const gone = local.hooks!.shift()!;
    local.economy!.sessions = 4;
    const m = gddMerge(JSON.parse(JSON.stringify(srv)), local, new Set(['p-yeni', gone.id, '#economy']));
    expect(m.pillars!.some(p => p.id === 'p-yeni')).toBe(true);
    expect(m.hooks!.some(h => h.id === gone.id)).toBe(false);
    expect(m.economy!.sessions).toBe(4);
  });
});

describe('benzer oyun dosyası', () => {
  it('cleanDossier güvensiz kaynakları ve bilinmeyen adımları atar, derinliği sınırlar', async () => {
    const { cleanDossier } = await import('./gdd');
    const d = cleanDossier({
      at: '2026-11-14T10:00:00.000Z',
      steps: { card: { title: 'Stardew Valley', 'kötü anahtar!': 1, deep: { a: { b: { c: { d: { e: 1 } } } } } }, hack: { x: 1 }, players: 'metin' },
      sources: [
        { title: 'Steam', uri: 'https://store.steampowered.com' },
        { title: 'x', uri: 'javascript:alert(1)' },
      ],
      queries: ['a', 5],
      entry: '<a>ara</a>',
    })!;
    expect(Object.keys(d.steps)).toEqual(['card']);
    expect((d.steps.card as any).title).toBe('Stardew Valley');
    expect((d.steps.card as any)['kötü anahtar!']).toBeUndefined();
    expect((d.steps.card as any).deep.a.b.c.d).toBeNull();
    expect(d.sources).toEqual([{ title: 'Steam', uri: 'https://store.steampowered.com' }]);
    expect(d.queries).toEqual(['a']);
    expect(cleanDossier(null)).toBeUndefined();
  });
  it('gddClean benzer oyunun dosyasını korur', () => {
    const g = gddClean({
      sections: [],
      comps: [
        { id: 'k1', name: 'Cozy Grove', take: '', differ: '', dossier: { at: '', steps: { editor: { headline: 'H' } }, sources: [], queries: [], entry: '' } },
      ],
    } as any);
    expect((g!.comps![0].dossier!.steps.editor as any).headline).toBe('H');
  });
});
