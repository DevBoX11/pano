/* Pano şablonları: boş bir yere çerçeve ve içindeki hazır kartlar olarak düşer, sonra serbestçe düzenlenir. */
import { uid, type Card, type Link, type NoteColor } from './model';

export type TemplateId = 'loop' | 'matrix' | 'retro' | 'character' | 'playtest' | 'launch';
export const TEMPLATES: [TemplateId, string, string][] = [
  ['loop', 'Oyun döngüsü', 'Anlık → günlük → uzun vadeli döngü, oklarla'],
  ['matrix', 'Özellik önceliklendirme (etki / efor)', 'Hızlı kazanç · Büyük bahis · Doldurucu · Zaman tuzağı'],
  ['retro', 'Haftalık değerlendirme', 'İyi giden · Zorlayan · Deneyeceğim'],
  ['character', 'Karakter / yaratık sayfası', 'Görsel, kişilik, gelme koşulu, sevdikleri, diyalog'],
  ['playtest', 'Oyun testi bulguları', 'Keyif · Kafa karışıklığı · Hata · Fikir'],
  ['launch', 'Çıkış hazırlığı (mobil)', 'Mağaza, görseller, fragman, yaş, gizlilik, fiyat'],
];
/** Etki/efor matrisinde "Zaman tuzağı" alanının adı: buradaki görevler için kesme önerilir */
export const TRAP = 'Zaman tuzağı';

type Out = { cards: Card[]; links: Link[]; w: number; h: number };
const NW = 220,
  NH = 110,
  GAP = 20;

function note(x: number, y: number, text: string, fill: NoteColor = 'yellow', w = NW, h = NH): Card {
  return { id: uid(), type: 'note', x, y, w, h, text, fill };
}
function frame(x: number, y: number, w: number, h: number, text: string, hue: number): Card {
  return { id: uid(), type: 'frame', x, y, w, h, text, hue };
}
const link = (from: Card, to: Card, label = ''): Link => ({ id: uid(), from: from.id, to: to.id, arrow: true, ...(label ? { label } : {}) });

/** Sütunlu şablon: her sütun bir çerçeve, içinde notlar. */
function columns(x0: number, y0: number, title: string, cols: [string, NoteColor, number, string[]][], hue = 200): Out {
  const colW = NW + 40,
    inner = Math.max(...cols.map(c => c[3].length), 2);
  const h = 70 + 56 + inner * (NH + GAP) + 30;
  const w = cols.length * (colW + GAP) + 60;
  const outer = frame(x0, y0, w, h, title, hue);
  const cards: Card[] = [outer];
  cols.forEach(([name, fill, ch, items], i) => {
    const cx = x0 + 30 + i * (colW + GAP),
      cy = y0 + 70;
    cards.push(frame(cx, cy, colW, h - 100, name, ch));
    items.forEach((t, k) => cards.push(note(cx + 20, cy + 56 + k * (NH + GAP), t, fill)));
  });
  return { cards, links: [], w, h };
}

export function buildTemplate(id: TemplateId, x0: number, y0: number, extra: { week?: { count: number; pts: number; min: string; top: string } } = {}): Out {
  if (id === 'loop') {
    // Üç halka: anlık döngü (ortada), günlük döngü, uzun vadeli hedef
    const W = 1240,
      H = 760;
    const f = frame(x0, y0, W, H, 'Oyun döngüsü', 150);
    const ring = (cx: number, cy: number, r: number, steps: string[], fill: NoteColor) =>
      steps.map((s, i) => {
        const a = -Math.PI / 2 + (i / steps.length) * Math.PI * 2;
        return note(Math.round(cx + Math.cos(a) * r - NW / 2), Math.round(cy + Math.sin(a) * r - NH / 2), s, fill, NW, 90);
      });
    const core = ring(x0 + 360, y0 + 400, 220, ['Ekini dik', 'Bekle / bakım yap', 'Hasat et', 'Sat', 'Yeni tohum al'], 'green');
    const day = ring(x0 + 930, y0 + 300, 170, ['Sabah: ada turu', 'Gün: işler ve keşif', 'Akşam: satış ve sohbet', 'Gece: dinlen, kaydet'], 'blue');
    const goal = note(x0 + 820, y0 + 560, 'Uzun vadeli hedef: adayı canlandır, yaratıkları çek, evi büyüt', 'purple', 300, 120);
    const head = [
      { ...note(x0 + 40, y0 + 70, 'Anlık döngü (saniyeler-dakikalar)', 'gray', 240, 56) },
      { ...note(x0 + 820, y0 + 70, 'Günlük döngü', 'gray', 220, 56) },
    ];
    const links: Link[] = [
      ...core.map((c, i) => link(c, core[(i + 1) % core.length])),
      ...day.map((c, i) => link(c, day[(i + 1) % day.length])),
      link(core[3], day[2], 'para'),
      link(day[3], goal, 'ilerleme'),
    ];
    return { cards: [f, ...head, ...core, ...day, goal], links, w: W, h: H };
  }
  if (id === 'matrix') {
    const Q = 560,
      W = Q * 2 + 100,
      H = Q * 2 + 120;
    const f = frame(x0, y0, W, H, 'Özellik önceliklendirme: etki / efor', 205);
    const quads: [string, string, number, NoteColor][] = [
      ['Hızlı kazanç', 'Yüksek etki · az efor → hemen yap', 145, 'green'],
      ['Büyük bahis', 'Yüksek etki · çok efor → planla', 205, 'blue'],
      ['Doldurucu', 'Az etki · az efor → boşlukta yap', 48, 'yellow'],
      [TRAP, 'Az etki · çok efor → kes ya da sonraya at', 4, 'pink'],
    ];
    const cards: Card[] = [f, note(x0 + 30, y0 + 64, '↑ Etki', 'gray', 120, 44), note(x0 + W - 150, y0 + H - 60, 'Efor →', 'gray', 120, 44)];
    quads.forEach(([name, hint, hue, fill], i) => {
      const qx = x0 + 50 + (i % 2) * (Q + 10),
        qy = y0 + 120 + Math.floor(i / 2) * (Q + 10);
      cards.push(frame(qx, qy, Q, Q - 20, name, hue), note(qx + 24, qy + 60, hint, fill, 260, 80));
    });
    return { cards, links: [], w: W, h: H };
  }
  if (id === 'retro') {
    const wk = extra.week;
    const out = columns(
      x0,
      y0,
      'Haftalık değerlendirme',
      [
        ['İyi giden', 'green', 145, ['', '']],
        ['Zorlayan', 'orange', 28, ['', '']],
        ['Deneyeceğim', 'blue', 205, ['', '']],
      ],
      268,
    );
    if (wk)
      out.cards.push(
        note(
          x0 + out.w - 300,
          y0 + 14,
          `Geçen hafta: ${wk.count} görev · ${wk.pts} puan · odak ${wk.min}${wk.top ? ` · en çok ${wk.top}` : ''}`,
          'gray',
          270,
          44,
        ),
      );
    return out;
  }
  if (id === 'character') {
    const W = 980,
      H = 620;
    const f = frame(x0, y0, W, H, 'Karakter / yaratık: (ad)', 330);
    const cards: Card[] = [
      f,
      note(x0 + 30, y0 + 70, 'Görsel: referans görselleri buraya sürükle', 'gray', 300, 250),
      note(x0 + 350, y0 + 70, 'Kişilik: 3 kelime', 'pink', 280, NH),
      note(x0 + 650, y0 + 70, 'Adaya gelme koşulu: hangi ortam, hangi mevsim?', 'green', 300, NH),
      note(x0 + 350, y0 + 200, 'Sevdiği eşyalar / yemekler', 'yellow', 280, NH),
      note(x0 + 650, y0 + 200, 'Sevmediği şeyler', 'orange', 300, NH),
      note(x0 + 30, y0 + 340, 'Günlük rutini: sabah · öğle · akşam · gece', 'blue', 440, 120),
      note(x0 + 490, y0 + 340, 'Diyalog notları: selamlaşma, ilk tanışma, dostluk seviyeleri', 'purple', 460, 120),
      note(x0 + 30, y0 + 480, 'Oyuncuya ne kazandırır? (eşya, tarif, bölge)', 'yellow', 440, 110),
      note(x0 + 490, y0 + 480, 'Açık sorular', 'gray', 460, 110),
    ];
    return { cards, links: [], w: W, h: H };
  }
  if (id === 'playtest') {
    return columns(
      x0,
      y0,
      'Oyun testi bulguları',
      [
        ['😊 Keyif', 'green', 145, ['']],
        ['😕 Kafa karışıklığı', 'orange', 28, ['']],
        ['🐞 Hata', 'pink', 340, ['']],
        ['💡 Fikir', 'blue', 205, ['']],
      ],
      38,
    );
  }
  // Çıkış hazırlığı: mobil mağaza kontrol listesi (yapılacaklar kartları)
  const W = 1020,
    H = 560;
  const f = frame(x0, y0, W, H, 'Çıkış hazırlığı (iOS / Android)', 95);
  const todo = (x: number, y: number, title: string, items: string[]): Card => ({
    id: uid(),
    type: 'todo',
    x,
    y,
    w: 300,
    h: 60 + items.length * 34,
    title,
    items: items.map(text => ({ id: uid(), text, done: false })),
  });
  const cards: Card[] = [
    f,
    todo(x0 + 30, y0 + 70, 'Mağaza sayfası', [
      'Oyun adı ve kısa açıklama',
      'Uzun açıklama (TR / EN)',
      'Anahtar kelimeler',
      'Kategori ve etiketler',
      'Destek e-postası ve web sayfası',
    ]),
    todo(x0 + 350, y0 + 70, 'Görseller ve video', [
      'Uygulama simgesi (1024 px)',
      'Telefon ekran görüntüleri',
      'Tablet ekran görüntüleri',
      'Fragman (15–30 sn)',
      'Öne çıkan görsel (Google Play)',
    ]),
    todo(x0 + 670, y0 + 70, 'Yasal ve ayarlar', [
      'Yaş derecelendirmesi (IARC / App Store)',
      'Gizlilik politikası adresi',
      'Veri güvenliği formu (Google Play)',
      'Gizlilik etiketleri (App Store)',
      'Fiyat ve ülkeler',
    ]),
    todo(x0 + 30, y0 + 330, 'Teknik', [
      'Sürüm numarası ve derleme no',
      'İmzalama (keystore / sertifika)',
      'Kapalı test: TestFlight / dahili test',
      'Çökme raporlama açık',
    ]),
    todo(x0 + 350, y0 + 330, 'Çıkış günü', ['Sürüm notları', 'Duyuru metni ve görseli', 'İlk hafta takip planı', 'Yorumlara yanıt planı']),
  ];
  return { cards, links: [], w: W, h: H };
}

/** Oyun testi oturumundan bulgu panosu: notlar etiketlerine göre sütunlara dağılır. */
export function playtestCards(x0: number, y0: number, title: string, notes: { tag: 'joy' | 'confused' | 'bug' | 'idea'; text: string }[]): Out {
  const order: ['joy' | 'confused' | 'bug' | 'idea', string, NoteColor, number][] = [
    ['joy', '😊 Keyif', 'green', 145],
    ['confused', '😕 Kafa karışıklığı', 'orange', 28],
    ['bug', '🐞 Hata', 'pink', 340],
    ['idea', '💡 Fikir', 'blue', 205],
  ];
  return columns(
    x0,
    y0,
    title,
    order.map(
      ([tag, name, fill, hue]) =>
        [
          name,
          fill,
          hue,
          notes
            .filter(n => n.tag === tag)
            .map(n => n.text)
            .slice(0, 30),
        ] as [string, NoteColor, number, string[]],
    ),
    38,
  );
}
