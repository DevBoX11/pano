import { describe, expect, it } from 'vitest';
import { BOARD_SCHEMA, cardText, clean, isFiltered, type Card } from './model';

const card = (p: Partial<Card>): Card => ({ id: 'k' + Math.random().toString(36).slice(2, 8), type: 'note', x: 0, y: 0, w: 200, h: 100, ...p });

describe('clean (pano verisinin temizlenmesi)', () => {
  it('eski panoyu bozmadan açar ve biçim sürümünü 2 yapar', () => {
    const old = { cards: [card({ id: 'a', text: 'Göl' })], links: [] };
    const d = clean(old);
    expect(d.v).toBe(BOARD_SCHEMA);
    expect(d.cards[0]).toMatchObject({ id: 'a', text: 'Göl' });
    expect(d.cards[0].status).toBeUndefined();
  });

  it('geçerli durum, öncelik, kategori ve zamanları korur', () => {
    const c = card({ status: 'approved', priority: 'high', cat: 'light', created: 1_762_000_000_000, updated: 1_762_100_000_000 });
    expect(clean({ cards: [c], links: [] }).cards[0]).toMatchObject({ status: 'approved', priority: 'high', cat: 'light', created: 1_762_000_000_000 });
  });

  it('bilinmeyen değerleri atar ama kartı silmez', () => {
    const c = card({ id: 'b', status: 'bitti' as any, priority: 'acil' as any, cat: 'ses' as any, created: 42 });
    const out = clean({ cards: [c], links: [] }).cards[0];
    expect(out.id).toBe('b');
    expect(out.status).toBeUndefined();
    expect(out.priority).toBeUndefined();
    expect(out.cat).toBeUndefined();
    expect(out.created).toBeUndefined();
  });

  it('bilinmeyen alanları (gelecek sürümlerin alanları) silmez', () => {
    const c = { ...card({ id: 'c' }), gelecek: { x: 1 } } as any;
    expect((clean({ cards: [c], links: [] }).cards[0] as any).gelecek).toEqual({ x: 1 });
  });
});

describe('isFiltered (süzgeç)', () => {
  const a = card({ tags: ['Level'], status: 'idea', cat: 'world' });
  const b = card({ tags: ['VFX'], status: 'approved', cat: 'light' });
  const none = card({});

  it('süzgeç boşken hiçbir kart soluklaşmaz', () => {
    expect([a, b, none].some(c => isFiltered(c, new Set()))).toBe(false);
  });
  it('aynı çeşit içinde "veya"', () => {
    const f = new Set(['durum:idea', 'durum:approved']);
    expect(isFiltered(a, f)).toBe(false);
    expect(isFiltered(b, f)).toBe(false);
    expect(isFiltered(none, f)).toBe(true);
  });
  it('çeşitler arasında "ve"', () => {
    const f = new Set(['Level', 'kat:light']);
    expect(isFiltered(a, f)).toBe(true);
    expect(isFiltered(b, f)).toBe(true);
    expect(isFiltered(card({ tags: ['Level'], cat: 'light' }), f)).toBe(false);
  });
});

it('arama metni durum ve kategori adlarını içerir', () => {
  const t = cardText(card({ text: 'Güneş rengi', status: 'totest', cat: 'light' }));
  expect(t).toContain('Test edilecek');
  expect(t).toContain('Işıklandırma');
});

describe('dal katlama ve Game Design Hub şablonu', () => {
  it('katlanan kartın altındakiler gizlenir, kendisi ve ataları görünür kalır', async () => {
    const { hiddenCards } = await import('./model');
    const d = {
      cards: [card({ id: 'r' }), card({ id: 'a', collapsed: true }), card({ id: 'b' }), card({ id: 'c' })],
      links: [
        { id: 'l1', from: 'r', to: 'a' },
        { id: 'l2', from: 'a', to: 'b' },
        { id: 'l3', from: 'b', to: 'c' },
        { id: 'l4', from: 'c', to: 'a' },
      ],
    };
    const h = hiddenCards(d);
    expect([...h].sort()).toEqual(['b', 'c']);
  });
  it('şablon 6 kategori ve listedeki bütün alt başlıkları içerir, bağlantılar sağlam', async () => {
    const { hubBoard, HUB_TREE, clean } = await import('./model');
    const d = hubBoard();
    expect(d.cards.filter(c => c.type === 'category')).toHaveLength(6);
    const subs = HUB_TREE.reduce((n, [, s]) => n + s.length, 0);
    expect(d.cards.filter(c => c.type === 'sub')).toHaveLength(subs);
    expect(clean(d).links).toHaveLength(d.links.length); // temizlikte hiçbir bağlantı düşmez
    expect(new Set(d.cards.map(c => c.id)).size).toBe(d.cards.length);
    // kartlar üst üste binmez
    const overlap = d.cards.some((a, i) => d.cards.some((b, j) => j > i && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y));
    expect(overlap).toBe(false);
  });
});

describe('renk paletleri', () => {
  it('HEX normalleştirme ve RGB', async () => {
    const { normHex, rgbText } = await import('./model');
    expect(normHex('8fd0e0')).toBe('#8FD0E0');
    expect(normHex('#abc')).toBe('#AABBCC');
    expect(normHex('#12345')).toBeNull();
    expect(rgbText('#8FD0E0')).toBe('143, 208, 224');
  });
  it('başlangıç paletleri istenen 8 rengi içerir', async () => {
    const { STARTER_PALETTES } = await import('./model');
    const all = STARTER_PALETTES.flatMap(([, c]) => c.map(x => x[1]));
    expect(all).toEqual(['#8FD0E0', '#6FBF73', '#F3E1B6', '#C9A27E', '#C74D43', '#95613D', '#376A9C', '#F49AA0']);
  });
  it('bozuk renkleri temizler, geçerlileri korur', () => {
    const c = card({
      type: 'palette',
      swatches: [
        { id: 'a', name: 'Çimen', hex: '#6fbf73' },
        { id: 'b', name: 'x', hex: 'kırmızı' },
        { id: '!', name: 'y', hex: '#000000' },
      ] as any,
    });
    expect(clean({ cards: [c], links: [] }).cards[0].swatches).toEqual([{ id: 'a', name: 'Çimen', hex: '#6FBF73', usage: undefined }]);
  });
});

describe('referans → karar → test zinciri', () => {
  const ref = card({ id: 'ref1', type: 'image', src: 'a.webp', title: 'Gün batımı' });
  const pal = card({ id: 'pal1', type: 'palette', swatches: [] });
  const dec = card({ id: 'dec1', type: 'decision', text: 'Kamera yüksekliği 9 m', status: 'totest', cat: 'tech', priority: 'high', updated: 2000 });
  const dec2 = card({ id: 'dec2', type: 'decision', text: 'Sıcak gün ışığı', desc: 'Işık sarımsı', status: 'approved', cat: 'light', updated: 3000 });
  const t1 = card({ id: 'tst1', type: 'test', text: 'iPhone 13', result: 'pass' });
  const other = card({ id: 'title1', type: 'title', text: 'Dal' });
  const links = [
    { id: 'l1', from: 'ref1', to: 'dec1' },
    { id: 'l2', from: 'dec1', to: 'pal1' },
    { id: 'l3', from: 'tst1', to: 'dec1' },
    { id: 'l4', from: 'dec1', to: 'title1' },
  ];
  const d = { cards: [ref, pal, dec, dec2, t1, other], links };

  it('karara bağlı referansları ve testleri bulur, diğer bağları saymaz', async () => {
    const { chainOf } = await import('./model');
    const ch = chainOf(d, 'dec1');
    expect(ch.refs.map(c => c.id).sort()).toEqual(['pal1', 'ref1']);
    expect(ch.tests.map(c => c.id)).toEqual(['tst1']);
    expect(chainOf(d, 'tst1').decisions.map(c => c.id)).toEqual(['dec1']);
  });
  it('akış bağını tanır', async () => {
    const { isFlowLink } = await import('./model');
    expect(isFlowLink(ref, dec)).toBe(true);
    expect(isFlowLink(t1, dec)).toBe(true);
    expect(isFlowLink(ref, t1)).toBe(false);
    expect(isFlowLink(other, dec)).toBe(false);
  });
  it('kararları süzer ve arar (Türkçe harflerden bağımsız)', async () => {
    const { listDecisions } = await import('./model');
    expect(listDecisions(d).map(c => c.id)).toEqual(['dec2', 'dec1']);
    expect(listDecisions(d, { status: 'totest' }).map(c => c.id)).toEqual(['dec1']);
    expect(listDecisions(d, { cat: 'light' }).map(c => c.id)).toEqual(['dec2']);
    expect(listDecisions(d, { priority: 'high' }).map(c => c.id)).toEqual(['dec1']);
    expect(listDecisions(d, { q: 'YUKSEKLIGI' }).map(c => c.id)).toEqual(['dec1']);
    expect(listDecisions(d, { q: 'SARIMSI' }).map(c => c.id)).toEqual(['dec2']);
  });
  it('test sonucunu ve cihazı temizler', () => {
    const out = clean({
      cards: [card({ type: 'test', result: 'harika' as any, device: 'x'.repeat(200) }), card({ type: 'test', result: 'fail' })],
      links: [],
    }).cards;
    expect(out[0].result).toBeUndefined();
    expect(out[0].device).toHaveLength(80);
    expect(out[1].result).toBe('fail');
  });
  it('kamera bölümü 6 ayar içerir', async () => {
    const { CAMERA_TOPICS } = await import('./model');
    expect(CAMERA_TOPICS.map(t => t[0])).toContain('Görüş açısı (FOV)');
    expect(CAMERA_TOPICS).toHaveLength(6);
  });
});

describe('görünür alan (culling)', () => {
  it('ekranı ve yarım ekran payı kapsar, 400 birime yuvarlar', async () => {
    const { cullRect, hits } = await import('./model');
    const r = cullRect({ x: 0, y: 0, z: 1 }, 1440, 900);
    expect(r).toEqual({ x1: -800, y1: -800, x2: 2400, y2: 1600 });
    expect(hits(r, 1400, 800, 1600, 900)).toBe(true);
    expect(hits(r, 5000, 0, 5200, 100)).toBe(false);
  });
  it('küçük kaydırmada alan değişmez (gereksiz yeniden çizim yok)', async () => {
    const { cullRect } = await import('./model');
    expect(cullRect({ x: -30, y: -10, z: 1 }, 1440, 900)).toEqual(cullRect({ x: -20, y: -5, z: 1 }, 1440, 900));
  });
  it('uzaklaşınca daha geniş alan alır', async () => {
    const { cullRect } = await import('./model');
    const near = cullRect({ x: 0, y: 0, z: 1 }, 1440, 900),
      far = cullRect({ x: 0, y: 0, z: 0.2 }, 1440, 900);
    expect(far.x2 - far.x1).toBeGreaterThan((near.x2 - near.x1) * 4);
  });
});

describe('karar notları', () => {
  it('notlar saklanır, aramada bulunur, boşsa atılır', async () => {
    const { listDecisions } = await import('./model');
    const d = clean({
      cards: [
        card({ id: 'n1', type: 'decision', text: 'Gölge kalitesi', notes: 'Mobilde soft shadow kapalı' }),
        card({ id: 'n2', type: 'decision', notes: '' }),
      ],
      links: [],
    });
    expect(d.cards[0].notes).toBe('Mobilde soft shadow kapalı');
    expect(d.cards[1].notes).toBeUndefined();
    expect(listDecisions(d, { q: 'soft shadow' }).map(c => c.id)).toEqual(['n1']);
  });
});

describe('yeni kartın yeri', () => {
  it('boş yer arar, üst üste bindirmez', async () => {
    const { freeSpot } = await import('./model');
    const a = card({ x: 0, y: 0, w: 200, h: 100 });
    expect(freeSpot([a], 500, 0, 100, 100)).toEqual([500, 0]);
    const [, y] = freeSpot([a], 20, 20, 100, 100);
    expect(y).toBeGreaterThanOrEqual(100);
  });
});
