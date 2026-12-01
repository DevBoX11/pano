/** Gerçek Excel (.xlsx) dosyası üretir. ExcelJS ilk kullanımda ayrı dosyadan yüklenir (lib/vendor). */
import { APP_NAME } from './api';
import { loadVendor } from './vendor';

type XCol = {
  header: string;
  key: string;
  width?: number;
  /** money: 1.234,56 ₺ · num: 1.234,56 · int: 1.234 · pct: %12 · date: 14.11.2026 · text */
  fmt?: 'money' | 'num' | 'int' | 'pct' | 'date' | 'text';
  /** Alt satıra bu sütunun toplamı yazılsın */
  sum?: boolean;
};
export type XSheet = { name: string; columns: XCol[]; rows: Record<string, unknown>[]; title?: string };

const FMT: Record<NonNullable<XCol['fmt']>, string | undefined> = {
  money: '#,##0.00 "₺";[Red]-#,##0.00 "₺"',
  num: '#,##0.00',
  int: '#,##0',
  pct: '0%',
  date: 'dd.mm.yyyy',
  text: '@',
};

/** "2026-11-14" → Excel tarihi (saat dilimi kaymasın diye UTC gece yarısı) */
const toDate = (v: unknown) => {
  if (v instanceof Date) return v;
  const m = typeof v === 'string' && v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : v;
};

/** Sayfa adı Excel kurallarına uysun: en fazla 31 karakter, : \ / ? * [ ] yok */
const sheetName = (s: string) => s.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31) || 'Sayfa';

async function buildXlsx(sheets: XSheet[]): Promise<Blob> {
  const ExcelJS = await loadVendor<any>('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = APP_NAME;
  wb.created = new Date();
  for (const sh of sheets) {
    const ws = wb.addWorksheet(sheetName(sh.name), { views: [{ state: 'frozen', ySplit: sh.title ? 2 : 1 }] });
    if (sh.title) {
      ws.addRow([sh.title]).font = { bold: true, size: 13 };
      ws.mergeCells(1, 1, 1, Math.max(1, sh.columns.length));
    }
    const head = ws.addRow(sh.columns.map(c => c.header));
    head.font = { bold: true };
    head.eachCell((cell: any) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F1F4' } };
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFBDBDC6' } } };
    });
    const first = ws.rowCount + 1;
    for (const r of sh.rows) ws.addRow(sh.columns.map(c => (c.fmt === 'date' ? toDate(r[c.key]) : (r[c.key] ?? null))));
    const last = ws.rowCount;
    sh.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.width ?? Math.min(48, Math.max(10, c.header.length + 2));
      if (c.fmt && FMT[c.fmt]) for (let n = first; n <= last; n++) ws.getCell(n, i + 1).numFmt = FMT[c.fmt];
    });
    if (sh.rows.length) {
      ws.autoFilter = { from: { row: first - 1, column: 1 }, to: { row: last, column: sh.columns.length } };
      if (sh.columns.some(c => c.sum)) {
        const tot = ws.addRow(sh.columns.map((_c, i) => (i === 0 ? 'Toplam' : null)));
        tot.font = { bold: true };
        sh.columns.forEach((c, i) => {
          if (!c.sum) return;
          const L = ws.getColumn(i + 1).letter;
          const cell = tot.getCell(i + 1);
          cell.value = { formula: `SUBTOTAL(9,${L}${first}:${L}${last})` };
          cell.numFmt = FMT[c.fmt || 'num'];
          cell.border = { top: { style: 'thin' } };
        });
      }
    }
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/** Excel dosyasını oluşturup indirir. */
export async function downloadXlsx(fileName: string, sheets: XSheet[]) {
  const blob = await buildXlsx(sheets);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName.endsWith('.xlsx') ? fileName : fileName + '.xlsx';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
