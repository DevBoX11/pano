/*
 * Ortak PDF üretici. Bütün sayfalardaki "PDF olarak indir" bu dosyayı kullanır.
 *
 * - PDF kütüphanesi (jsPDF) ve yazı tipi yalnızca PDF istendiğinde yüklenir; paneli yavaşlatmaz.
 * - Yazı tipi panelin kendi yazısı Figtree'dir (SIL Open Font License); Türkçe harflerin hepsi vardır.
 * - Her sayfada üst bilgi (işaret, panel adı, belge adı) ve alt bilgi (oluşturma zamanı, kişi, sayfa no) bulunur.
 * - A4, kenar boşlukları 16 mm. Tablolar sayfaya sığmazsa bir sonraki sayfada başlıklarıyla devam eder.
 */
import type { jsPDF as JsPdf } from 'jspdf';
import { MARK_SVG } from '@/components/brand';
import { APP_NAME } from '@/lib/api';

type RGB = [number, number, number];
const INK: RGB = [24, 32, 38],
  MUTED: RGB = [110, 118, 128],
  LINE: RGB = [224, 227, 232],
  ACCENT: RGB = [250, 93, 53],
  SOFT: RGB = [245, 246, 248];
export const PDF_GREEN: RGB = [31, 138, 76];
const FONT = 'Figtree';
const SIGN_FONT = 'PanelSignature';

/** Yazı tipinde olmayan işaretleri karşılığıyla değiştirir, gerisini atar (emoji vb.). */
export function pdfText(s: unknown): string {
  return (
    String(s ?? '')
      .replace(/₺/g, 'TL')
      .replace(/→|⟶|➜/g, '->')
      .replace(/←/g, '<-')
      .replace(/✓|✔/g, '+')
      .replace(/✗|✘/g, 'x')
      .replace(/[\u2028\u2029]/g, ' ')
      .replace(/\t/g, '  ')
      // eslint-disable-next-line no-control-regex -- PDF yazı tipinde olmayan karakterler atılır
      .replace(/[^\u0000-\u024f\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac\u2030\u2122\u00a0-\u00ff\n]/g, '')
  );
}
/** PDF'te para: "1.234,56 TL", "20,00 USD". */
export function pdfMoney(v: number, cur = 'TRY') {
  const n = (Math.abs(v) < 0.005 ? 0 : v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n} ${cur === 'TRY' ? 'TL' : cur}`;
}
const fmtNow = () => new Date().toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
/** Dosya adı: Türkçe harfler sadeleşir, boşluk tire olur ("Oyun Tasarım Belgesi" → "oyun-tasarim-belgesi"). Her sistemde ve e-postada sorunsuz açılır. */
export const safeName = (s: string) => {
  const tr: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', İ: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', Ö: 'o', Ş: 's', Ü: 'u' };
  return (
    s
      .replace(/[çğıİöşüÇĞÖŞÜ]/g, c => tr[c])
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^[-.]+|[-.]+$/g, '') || 'moganbox'
  );
};

let logoPng: Promise<string | null> | null = null;
/** Logo (vektör) bir kez PNG'ye çevrilir; jsPDF SVG çizemez. */
function logo() {
  logoPng ??= new Promise(res => {
    try {
      const svg = MARK_SVG;
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = 192;
        c.height = 192;
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/png'));
      };
      img.onerror = () => res(null);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    } catch {
      res(null);
    }
  });
  return logoPng;
}

type Seg = { t: string; b?: boolean; m?: boolean };
/** Satır içi markdown: **kalın**, _eğik_ (soluk), `kod`, [bağlantı](adres), ![görsel](adres). */
export function inline(md: string): Seg[] {
  const out: Seg[] = [];
  const re = /(\*\*|__)(.+?)\1|`([^`]+)`|!\[([^\]]*)\]\([^)]*\)|\[([^\]]+)\]\(([^)]*)\)|(?<![\w*])[*_](?!\s)(.+?)(?<!\s)[*_](?![\w*])/g;
  let last = 0,
    m: RegExpExecArray | null;
  while ((m = re.exec(md))) {
    if (m.index > last) out.push({ t: md.slice(last, m.index) });
    if (m[2]) out.push({ t: m[2], b: true });
    else if (m[3]) out.push({ t: m[3] });
    else if (m[4] !== undefined) out.push({ t: `[görsel${m[4] ? ': ' + m[4] : ''}]`, m: true });
    else if (m[5]) out.push({ t: m[5] });
    else if (m[7]) out.push({ t: m[7], m: true });
    last = re.lastIndex;
  }
  if (last < md.length) out.push({ t: md.slice(last) });
  return out.map(s => ({ ...s, t: pdfText(s.t.replace(/\\([\\`*_[\]#>|-])/g, '$1')) })).filter(s => s.t);
}

export type Cell = string | { content: string; styles?: Record<string, unknown>; colSpan?: number };
type TableOpts = {
  head: string[];
  body: Cell[][];
  foot?: Cell[][];
  widths?: (number | 'auto')[];
  align?: ('left' | 'right' | 'center')[];
  size?: number;
};

/** PDF'i adım adım yazan yardımcı. Sayfa sonları kendiliğinden gelir. */
export class PdfWriter {
  y: number;
  readonly W: number;
  readonly H: number;
  readonly M = 16;
  readonly top = 27;
  readonly bottom: number;
  constructor(
    readonly doc: JsPdf,
    private readonly table_: (doc: JsPdf, o: any) => void,
  ) {
    this.W = doc.internal.pageSize.getWidth();
    this.H = doc.internal.pageSize.getHeight();
    this.bottom = this.H - 18;
    this.y = this.top;
  }
  get width() {
    return this.W - this.M * 2;
  }
  private font(bold = false, size = 10, color: RGB = INK) {
    this.doc.setFont(FONT, bold ? 'bold' : 'normal');
    this.doc.setFontSize(size);
    this.doc.setTextColor(...color);
  }
  newPage() {
    this.doc.addPage();
    this.y = this.top;
  }
  /** Bu kadar yer yoksa yeni sayfaya geç. */
  ensure(h: number) {
    if (this.y + h > this.bottom) this.newPage();
  }
  space(mm = 3) {
    this.y += mm;
  }

  /** Belgenin başı: büyük başlık, altında açıklama. */
  title(text: string, sub?: string) {
    this.font(true, 20);
    const lines = this.doc.splitTextToSize(pdfText(text), this.width) as string[];
    this.ensure(lines.length * 8 + 8);
    this.doc.text(lines, this.M, this.y + 6);
    this.y += lines.length * 8 + 2;
    if (sub) {
      this.font(false, 10, MUTED);
      const s = this.doc.splitTextToSize(pdfText(sub), this.width) as string[];
      this.doc.text(s, this.M, this.y + 3);
      this.y += s.length * 4.6 + 2;
    }
    this.doc.setDrawColor(...ACCENT);
    this.doc.setLineWidth(0.8);
    this.doc.line(this.M, this.y + 1, this.M + 18, this.y + 1);
    this.y += 7;
  }
  heading(text: string, level: 1 | 2 | 3 = 1) {
    const size = level === 1 ? 15 : level === 2 ? 12.5 : 11;
    this.font(true, size);
    const lines = this.doc.splitTextToSize(pdfText(text), this.width) as string[];
    const lh = size * 0.42;
    this.ensure(lines.length * lh + 14); // başlık sayfanın dibinde yalnız kalmasın
    this.y += level === 1 ? 4 : 2.5;
    this.doc.text(lines, this.M, this.y + lh * 0.8);
    this.y += lines.length * lh + (level === 1 ? 3 : 2);
  }
  /** Kalın yazı destekli, sarmalanan paragraf. */
  rich(segs: Seg[], o: { x?: number; width?: number; size?: number; muted?: boolean; bold?: boolean; lh?: number } = {}) {
    const size = o.size ?? 10,
      x0 = o.x ?? this.M,
      maxW = o.width ?? this.W - this.M - x0,
      lh = o.lh ?? size * 0.47;
    type W = { t: string; b: boolean; m: boolean; w: number; sp: boolean };
    const words: W[] = [];
    for (const s of segs)
      for (const part of s.t.split(/(\s+)/)) {
        if (!part) continue;
        if (/\n/.test(part)) {
          words.push({ t: '\n', b: false, m: false, w: 0, sp: false });
          continue;
        }
        const b = !!(s.b || o.bold);
        this.font(b, size);
        words.push({ t: part, b, m: !!(s.m || o.muted), w: this.doc.getTextWidth(/^\s+$/.test(part) ? ' ' : part), sp: /^\s+$/.test(part) });
      }
    const lines: W[][] = [[]];
    let lw = 0;
    for (const w of words) {
      let line = lines[lines.length - 1];
      if (w.t === '\n') {
        lines.push([]);
        lw = 0;
        continue;
      }
      if (w.sp && !line.length) continue;
      if (lw + w.w > maxW && line.length && !w.sp) {
        while (line.length && line[line.length - 1].sp) line.pop();
        lines.push([]);
        line = lines[lines.length - 1];
        lw = 0;
        if (w.w > maxW) {
          // tek kelime satırdan uzunsa harf harf böl
          this.font(w.b, size);
          const chunks = this.doc.splitTextToSize(w.t, maxW) as string[];
          chunks.forEach((c, i) => {
            line.push({ ...w, t: c, w: this.doc.getTextWidth(c) });
            if (i < chunks.length - 1) {
              lines.push([]);
              line = lines[lines.length - 1];
            }
          });
          lw = line.reduce((a, x) => a + x.w, 0);
          continue;
        }
      }
      line.push(w);
      lw += w.w;
    }
    for (const line of lines) {
      this.ensure(lh + 0.5);
      let x = x0;
      for (const w of line) {
        if (!w.sp) {
          this.font(w.b, size, w.m ? MUTED : INK);
          this.doc.text(w.t, x, this.y + lh * 0.78);
        }
        x += w.w;
      }
      this.y += lh;
    }
  }
  p(text: string, o: { size?: number; muted?: boolean; bold?: boolean } = {}) {
    this.rich(inline(text), o);
    this.y += 2;
  }
  /** Madde işaretli satır; level iç içe düzey. check: undefined (madde), false (boş kutu), true (işaretli kutu), number (numaralı). */
  item(text: string, level = 0, check?: boolean | number) {
    const x = this.M + 2 + level * 6,
      size = 10,
      lh = size * 0.47;
    this.ensure(lh + 1);
    if (typeof check === 'boolean') {
      this.doc.setDrawColor(...MUTED);
      this.doc.setLineWidth(0.3);
      this.doc.roundedRect(x, this.y + 0.9, 3, 3, 0.6, 0.6);
      if (check) {
        this.doc.setDrawColor(...PDF_GREEN);
        this.doc.setLineWidth(0.6);
        this.doc.lines(
          [
            [0.8, 0.9],
            [1.6, -2],
          ],
          x + 0.6,
          this.y + 2.5,
        );
      }
    } else {
      this.font(typeof check === 'number', size, MUTED);
      this.doc.text(typeof check === 'number' ? `${check}.` : '•', x, this.y + lh * 0.78);
    }
    this.rich(inline(text), { x: x + 5, size, muted: check === true });
    this.y += 0.8;
  }
  quote(text: string) {
    const start = this.y;
    this.rich(inline(text), { x: this.M + 5, muted: true });
    this.doc.setDrawColor(...LINE);
    this.doc.setLineWidth(1);
    this.doc.line(this.M + 1, start + 0.5, this.M + 1, this.y - 0.5);
    this.y += 2;
  }
  code(text: string) {
    this.font(false, 8.5);
    const lines = text.split('\n').flatMap(l => this.doc.splitTextToSize(pdfText(l) || ' ', this.width - 8) as string[]);
    const lh = 4;
    let i = 0;
    while (i < lines.length) {
      this.ensure(lh * 2 + 4);
      const fit = Math.max(1, Math.min(lines.length - i, Math.floor((this.bottom - this.y - 4) / lh)));
      const chunk = lines.slice(i, i + fit),
        h = chunk.length * lh + 4;
      this.doc.setFillColor(...SOFT);
      this.doc.roundedRect(this.M, this.y, this.width, h, 2, 2, 'F');
      this.font(false, 8.5, [60, 66, 74]);
      this.doc.text(chunk, this.M + 4, this.y + 5);
      this.y += h + 2;
      i += fit;
    }
  }
  hr() {
    this.ensure(6);
    this.doc.setDrawColor(...LINE);
    this.doc.setLineWidth(0.3);
    this.doc.line(this.M, this.y + 2, this.W - this.M, this.y + 2);
    this.y += 5;
  }
  /** Etiket ve değer satırları (iki sütun). */
  kv(rows: [string, string][], labelW = 38) {
    for (const [k, v] of rows) {
      if (!v) continue;
      this.font(false, 9.5, MUTED);
      const start = this.y;
      this.ensure(5);
      this.doc.text(pdfText(k), this.M, this.y + 3.6);
      this.rich(inline(v), { x: this.M + labelW, size: 10 });
      this.y = Math.max(this.y, start + 5) + 1;
    }
    this.y += 1;
  }
  table(o: TableOpts) {
    const columnStyles: Record<number, Record<string, unknown>> = {};
    o.head.forEach((_, i) => {
      columnStyles[i] = { ...(o.widths?.[i] !== undefined ? { cellWidth: o.widths[i] } : {}), ...(o.align?.[i] ? { halign: o.align[i] } : {}) };
    });
    const clean = (rows: Cell[][]) => rows.map(r => r.map(c => (typeof c === 'string' ? pdfText(c) : { ...c, content: pdfText(c.content) })));
    this.ensure(18);
    this.table_(this.doc, {
      startY: this.y,
      head: [o.head.map(pdfText)],
      body: clean(o.body),
      foot: o.foot ? clean(o.foot) : undefined,
      margin: { top: this.top, bottom: this.H - this.bottom, left: this.M, right: this.M },
      theme: 'plain',
      showFoot: 'lastPage',
      rowPageBreak: 'avoid',
      styles: {
        font: FONT,
        fontStyle: 'normal',
        fontSize: o.size ?? 9,
        textColor: INK,
        cellPadding: { top: 2, bottom: 2, left: 2, right: 2 },
        lineColor: LINE,
        valign: 'top',
        overflow: 'linebreak',
      },
      headStyles: { fontStyle: 'bold', textColor: MUTED, fontSize: (o.size ?? 9) - 0.5, fillColor: SOFT },
      footStyles: { fontStyle: 'bold', textColor: INK, fillColor: SOFT },
      bodyStyles: { lineWidth: { bottom: 0.2 }, lineColor: LINE },
      columnStyles,
      // Sütun hizası başlık ve toplam satırına da uygulanır (sayı sütunlarının başlığı sağa yaslı)
      didParseCell: (h: any) => {
        const al = o.align?.[h.column.index];
        if (al && h.section !== 'body' && (h.cell.colSpan ?? 1) === 1) h.cell.styles.halign = al;
      },
    });
    this.y = ((this.doc as any).lastAutoTable?.finalY ?? this.y) + 4;
  }
  /** Görseli sayfa genişliğine (ve kalan yüksekliğe) sığdırır. */
  image(dataUrl: string, w: number, h: number, maxH = this.bottom - this.top) {
    const r = Math.min(this.width / w, maxH / h, 1e9),
      iw = w * r,
      ih = h * r;
    this.ensure(ih + 2);
    const fmt = dataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
    this.doc.addImage(dataUrl, fmt, this.M + (this.width - iw) / 2, this.y, iw, ih, undefined, 'FAST');
    this.y += ih + 4;
  }
  /** Onay damgası: yeşil çift çerçeve, içinde yazılar. */
  stamp(lines: string[], color: RGB = PDF_GREEN, x = this.M) {
    this.font(true, 11);
    const w =
        Math.max(
          ...lines.map((l, i) => {
            this.font(i === 0, i === 0 ? 11 : 8.5);
            return this.doc.getTextWidth(pdfText(l));
          }),
        ) + 10,
      h = 7 + (lines.length - 1) * 4.2 + 4;
    this.ensure(h + 4);
    this.doc.setDrawColor(...color);
    this.doc.setLineWidth(0.7);
    this.doc.roundedRect(x, this.y, w, h, 2, 2);
    this.doc.setLineWidth(0.25);
    this.doc.roundedRect(x + 1.2, this.y + 1.2, w - 2.4, h - 2.4, 1.4, 1.4);
    lines.forEach((l, i) => {
      this.font(i === 0, i === 0 ? 11 : 8.5, color);
      this.doc.text(pdfText(l), x + 5, this.y + 6.5 + i * 4.2 + (i ? 1 : 0));
    });
    this.y += h + 4;
  }
  /** İmza alanları: "Hazırlayan", "Onaylayan"… */
  /**
   * İmza alanları. sign: true olan alana stüdyonun temsilî imzası basılır (gerçek bir kişinin imzası değildir;
   * el yazısı yazı tipiyle panel adı, mürekkep mavisi, kalem kuyruğuyla).
   */
  signatures(cols: [label: string, name: string, sign?: boolean][]) {
    this.ensure(34);
    const w = this.width / cols.length;
    cols.forEach(([label, name, sign], i) => {
      const x = this.M + i * w;
      this.font(false, 8.5, MUTED);
      this.doc.text(pdfText(label), x, this.y + 4);
      this.font(true, 10);
      if (name) this.doc.text(pdfText(name), x, this.y + 9.5);
      if (sign) this.studioSignature(x + 3, this.y + 24);
      this.doc.setDrawColor(...LINE);
      this.doc.setLineWidth(0.3);
      this.doc.line(x, this.y + 26, x + w - 8, this.y + 26);
      this.font(false, 7.5, MUTED);
      this.doc.text(sign ? `İmza (${pdfText(APP_NAME)})` : 'İmza', x, this.y + 29.5);
    });
    this.y += 34;
  }
  /** Stüdyonun temsilî imzası: el yazısıyla panel adının ilk kelimesi ve altında hızlı bir kalem darbesi. (x, y) yazının taban çizgisi. */
  studioSignature(x: number, y: number) {
    const ink: RGB = [27, 48, 125];
    this.doc.setFont(SIGN_FONT, 'normal');
    this.doc.setFontSize(34);
    this.doc.setTextColor(...ink);
    const word = pdfText(APP_NAME.split(/\s+/)[0] || APP_NAME).slice(0, 14);
    this.doc.text(word, x, y - 2, { angle: 5 });
    const tw = this.doc.getTextWidth(word);
    // kuyruk: yazının altından sağa doğru inceltilmiş iki kıvrım
    this.doc.setDrawColor(...ink);
    this.doc.setLineCap('round');
    this.doc.setLineWidth(0.55);
    this.doc.lines([[tw * 0.3, 1.6, tw * 0.75, -1.2, tw * 1.02, -4.6]], x - 1, y + 0.6, [1, 1], 'S', false);
    this.doc.setLineWidth(0.3);
    this.doc.lines([[3, 0.9, 7, -0.6, 9.5, -2.6]], x + tw * 1.01 - 1, y - 4.1, [1, 1], 'S', false);
    this.doc.setLineCap('butt');
  }

  /** Markdown metnini (başlık, madde, kutu, tablo, alıntı, kod) PDF'e yazar. */
  markdown(md: string, base: 1 | 2 = 2) {
    const lines = md.replace(/\r/g, '').split('\n');
    let para: string[] = [];
    const flush = () => {
      if (para.length) {
        this.p(para.join(' '));
        para = [];
      }
    };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/^\s*```/.test(l)) {
        flush();
        const buf: string[] = [];
        for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) buf.push(lines[i]);
        this.code(buf.join('\n'));
        continue;
      }
      if (!l.trim()) {
        flush();
        continue;
      }
      let m: RegExpMatchArray | null;
      if ((m = l.match(/^(#{1,6})\s+(.*)$/))) {
        flush();
        this.heading(m[2].replace(/#+\s*$/, ''), Math.min(3, m[1].length - 1 + base) as 1 | 2 | 3);
        continue;
      }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) {
        flush();
        this.hr();
        continue;
      }
      if ((m = l.match(/^(\s*)[-*+]\s+\[( |x|X)\]\s+(.*)$/))) {
        flush();
        this.item(m[3], Math.floor(m[1].length / 2), m[2] !== ' ');
        continue;
      }
      if ((m = l.match(/^(\s*)[-*+]\s+(.*)$/))) {
        flush();
        this.item(m[2], Math.floor(m[1].length / 2));
        continue;
      }
      if ((m = l.match(/^(\s*)(\d+)[.)]\s+(.*)$/))) {
        flush();
        this.item(m[3], Math.floor(m[1].length / 2), Number(m[2]));
        continue;
      }
      if (/^\s*>/.test(l)) {
        flush();
        const buf: string[] = [];
        for (; i < lines.length && /^\s*>/.test(lines[i]); i++) buf.push(lines[i].replace(/^\s*>\s?/, ''));
        i--;
        this.quote(buf.join(' '));
        continue;
      }
      if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
        flush();
        const row = (s: string) =>
          s
            .trim()
            .replace(/^\||\|$/g, '')
            .split('|')
            .map(c => c.trim().replace(/\*\*|__|`/g, ''));
        const head = row(l);
        const body: string[][] = [];
        for (i += 2; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) body.push(row(lines[i]));
        i--;
        this.table({ head, body });
        continue;
      }
      para.push(l.trim());
    }
    flush();
  }
}

/**
 * PDF oluşturup indirir. build içinde PdfWriter ile yazılır.
 * title üst bilgide görünür; by alt bilgiye "oluşturan" olarak yazılır.
 */
export async function savePdf(file: string, meta: { title: string; by?: string; landscape?: boolean }, build: (w: PdfWriter) => void | Promise<void>) {
  const [{ jsPDF }, { autoTable }, fonts, mark] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    import('@/assets/fonts/figtree-data'),
    logo(),
  ]);
  const sign = await import('@/assets/fonts/signature-data');
  const doc = new jsPDF({ orientation: meta.landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
  doc.addFileToVFS('Figtree-400.ttf', fonts.FIGTREE_400);
  doc.addFont('Figtree-400.ttf', FONT, 'normal');
  doc.addFileToVFS('Figtree-600.ttf', fonts.FIGTREE_600);
  doc.addFont('Figtree-600.ttf', FONT, 'bold');
  doc.addFileToVFS('Signature.ttf', sign.SIGNATURE_FONT);
  doc.addFont('Signature.ttf', SIGN_FONT, 'normal');
  doc.setFont(FONT, 'normal');
  doc.setProperties({ title: pdfText(meta.title), creator: pdfText(APP_NAME), author: meta.by ? pdfText(meta.by) : pdfText(APP_NAME) });
  doc.viewerPreferences({ DisplayDocTitle: true }); // tarayıcı sekmesinde adres yerine belgenin adı görünsün
  const w = new PdfWriter(doc, autoTable);
  await build(w);

  // Üst ve alt bilgi her sayfaya en son yazılır (toplam sayfa sayısı ancak o zaman belli)
  const n = doc.getNumberOfPages(),
    stamp = fmtNow();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    if (mark) doc.addImage(mark, 'PNG', w.M, 9.2, 6.4, 6.4);
    doc.setFont(FONT, 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...INK);
    doc.text(pdfText(APP_NAME), w.M + 8.6, 13.6);
    doc.setFont(FONT, 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    const t = doc.splitTextToSize(pdfText(meta.title), w.width * 0.55)[0] as string;
    doc.text(t, w.W - w.M, 13.6, { align: 'right' });
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.3);
    doc.line(w.M, 18, w.W - w.M, 18);
    doc.line(w.M, w.H - 13, w.W - w.M, w.H - 13);
    doc.setFontSize(8);
    doc.text(pdfText(`Oluşturma: ${stamp}${meta.by ? ' · ' + meta.by : ''}`), w.M, w.H - 8.5);
    doc.text(`Sayfa ${i} / ${n}`, w.W - w.M, w.H - 8.5, { align: 'right' });
  }
  doc.save(safeName(file).replace(/\.pdf$/i, '') + '.pdf');
  showInTab(doc.output('blob'));
}

/* ---------- PDF'i tarayıcıda da aç ----------
 * Tarayıcılar, tıklamadan sonra geç açılan pencereleri engeller. Bu yüzden sekme tıklama anında
 * ("PDF hazırlanıyor…" yazısıyla) açılır, PDF hazır olunca o sekme PDF'e gider. Engellenirse yalnızca indirilir. */
let tab: Window | null = null;
/** Tıklama anında, her türlü beklemeden önce çağrılmalı. */
export function openPdfTab() {
  try {
    tab = window.open('', '_blank');
  } catch {
    tab = null;
  }
  if (!tab) return;
  try {
    tab.document.write(
      '<!doctype html><meta charset="utf-8"><title>PDF hazırlanıyor…</title>' +
        '<body style="margin:0;height:100vh;display:grid;place-items:center;font:15px system-ui,sans-serif;color:#6b7280;background:#f5f5f7">PDF hazırlanıyor…</body>',
    );
    tab.document.close();
  } catch {
    /* yazılamazsa boş sekme kalır, PDF yine gelir */
  }
}
export function closePdfTab() {
  try {
    tab?.close();
  } catch {
    /* yok */
  }
  tab = null;
}
function showInTab(blob: Blob) {
  const t = tab;
  tab = null;
  if (!t || t.closed) return;
  const url = URL.createObjectURL(blob);
  try {
    t.location.href = url;
  } catch {
    t.close();
  }
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000); // sekme yenilenirse diye 10 dakika tutulur
}

/** PDF hazırlanırken bildirim gösterir; hata olursa anlaşılır mesaj verir. */
export async function pdfToast(job: () => Promise<void>) {
  openPdfTab(); // beklemeden önce: açılır pencere engeline takılmasın
  const { toast } = await import('sonner');
  const id = toast.loading('PDF hazırlanıyor…');
  try {
    await job();
    toast.success('PDF indirildi ve yeni sekmede açıldı.', { id });
  } catch (e) {
    console.error(e);
    closePdfTab();
    toast.error('PDF oluşturulamadı. Sayfayı yenileyip tekrar dene.', { id });
  }
}
