/* Finans PDF'leri: kayıt listesi, yevmiye defteri, mizan ve tek kaydın muhasebe fişi. */
import { APP_NAME } from '@/lib/api';
import { savePdf, pdfMoney, PDF_GREEN, type Cell } from '@/lib/pdf';
import { sqlDate, todayIso } from '@/lib/utils';
import { entryJournal, KIND_NAMES, statusName, type Entry, type FinData } from './model';

const day = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const longDay = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const when = (v: string | null) =>
  v ? sqlDate(v).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const R = (content: string, bold = false): Cell => ({ content, styles: { halign: 'right', ...(bold ? { fontStyle: 'bold' } : {}) } });
const nameOf = (data: FinData) => {
  const m = new Map(data.accounts.map(a => [a.code, a.name]));
  return (c: string) => m.get(c) || '';
};

/** Görünen kayıtların listesi (yatay A4). */
export function entriesPdf(list: Entry[], data: FinData, filterText: string, by?: string) {
  const name = nameOf(data);
  let inc = 0,
    exp = 0;
  for (const e of list)
    if (e.status !== 'cancelled') {
      if (e.kind === 'income') inc += e.amount_try;
      else if (e.kind === 'expense') exp += e.amount_try;
    }
  return savePdf(`panel-finans-kayitlar-${todayIso()}`, { title: 'Finans kayıtları', by, landscape: true }, w => {
    w.title(
      'Finans kayıtları',
      `${list.length} kayıt${filterText ? ' · ' + filterText : ''}. Tutarlar KDV dahildir; TL karşılıkları kaydedilen kurla hesaplanmıştır.`,
    );
    w.table({
      head: ['No', 'Tarih', 'Tür', 'Açıklama', 'Hesap', 'Ödeme hesabı', 'Tutar', 'TL karşılığı', 'Durum', 'Onay'],
      widths: [11, 20, 13, 'auto', 40, 34, 26, 26, 22, 20],
      align: ['left', 'left', 'left', 'left', 'left', 'left', 'right', 'right', 'left', 'left'],
      size: 8.5,
      body: list.map(e => [
        `#${e.id}`,
        day(e.date),
        KIND_NAMES[e.kind],
        e.description + (e.party ? `\n${e.party}` : '') + (e.tags.length ? ` · ${e.tags.join(', ')}` : ''),
        `${e.account_code} ${name(e.account_code)}`,
        `${e.pay_code} ${name(e.pay_code)}`,
        (e.kind === 'expense' ? '-' : e.kind === 'income' ? '+' : '') + pdfMoney(e.amount, e.currency),
        pdfMoney(e.amount_try) + (e.currency !== 'TRY' ? `\nkur ${e.rate.toLocaleString('tr-TR', { maximumFractionDigits: 6 })}` : ''),
        statusName(e.status, e.kind),
        e.stamped_at ? `Onaylı\n${data.users[String(e.stamped_by)] || ''}` : 'Onaysız',
      ]),
      foot: [
        [
          {
            content: `Gelir ${pdfMoney(inc)}   ·   Gider ${pdfMoney(exp)}   ·   Net ${pdfMoney(inc - exp)}   (iptaller hariç)`,
            colSpan: 10,
            styles: { halign: 'right' },
          },
        ],
      ],
    });
    w.space(8);
    w.signatures([
      ['Düzenleyen', by || ''],
      ['Stüdyo onayı', APP_NAME, true],
    ]);
  });
}

/** Yevmiye defteri: kayıtların borç ve alacak satırları, tarih sırasıyla. */
export function journalPdf(list: Entry[], data: FinData, by?: string) {
  const name = nameOf(data);
  const rows: Cell[][] = [];
  let D = 0,
    C = 0;
  for (const e of [...list].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)) {
    const lines = entryJournal(e);
    lines.forEach((l, i) => {
      D += l.debit;
      C += l.credit;
      rows.push([
        i ? '' : `#${e.id}`,
        i ? '' : day(e.date),
        `${l.credit ? '      ' : ''}${l.code} ${name(l.code)}`,
        i ? '' : e.description,
        l.debit ? R(pdfMoney(l.debit)) : '',
        l.credit ? R(pdfMoney(l.credit)) : '',
      ]);
    });
  }
  return savePdf(`panel-yevmiye-${todayIso()}`, { title: 'Yevmiye defteri', by, landscape: true }, w => {
    w.title('Yevmiye defteri', `${list.length} kayıt. İptal edilen kayıtların yevmiye satırı yoktur.`);
    w.table({
      head: ['Fiş', 'Tarih', 'Hesap', 'Açıklama', 'Borç', 'Alacak'],
      widths: [14, 22, 70, 'auto', 32, 32],
      align: ['left', 'left', 'left', 'left', 'right', 'right'],
      size: 8.5,
      body: rows,
      foot: [['', '', '', 'Toplam', R(pdfMoney(D), true), R(pdfMoney(C), true)]],
    });
    w.space(8);
    w.signatures([
      ['Düzenleyen', by || ''],
      ['Stüdyo onayı', APP_NAME, true],
    ]);
  });
}

/** Mizan: her hesabın borç, alacak ve bakiyesi. */
export function mizanPdf(data: FinData, by?: string) {
  const rows = data.accounts.filter(a => a.debit || a.credit);
  const T = rows.reduce(
    (s, a) => ({ d: s.d + a.debit, c: s.c + a.credit, bd: s.bd + Math.max(0, a.debit - a.credit), bc: s.bc + Math.max(0, a.credit - a.debit) }),
    { d: 0, c: 0, bd: 0, bc: 0 },
  );
  const balanced = Math.abs(T.d - T.c) < 0.005;
  return savePdf(`panel-mizan-${todayIso()}`, { title: 'Mizan', by }, w => {
    w.title(
      'Mizan',
      `${longDay(todayIso())} itibarıyla, TL. ${balanced ? 'Borç ve alacak toplamları eşit (dengede).' : 'DİKKAT: borç ve alacak toplamları eşit değil.'}`,
    );
    w.table({
      head: ['Hesap', 'Borç', 'Alacak', 'Borç bakiye', 'Alacak bakiye'],
      widths: ['auto', 28, 28, 28, 28],
      align: ['left', 'right', 'right', 'right', 'right'],
      body: rows.map(a => [
        `${a.code}  ${a.name}`,
        a.debit ? pdfMoney(a.debit) : '',
        a.credit ? pdfMoney(a.credit) : '',
        a.debit > a.credit ? pdfMoney(a.debit - a.credit) : '',
        a.credit > a.debit ? pdfMoney(a.credit - a.debit) : '',
      ]),
      foot: [['Toplam', R(pdfMoney(T.d), true), R(pdfMoney(T.c), true), R(pdfMoney(T.bd), true), R(pdfMoney(T.bc), true)]],
    });
    w.space(8);
    w.signatures([
      ['Düzenleyen', by || ''],
      ['Stüdyo onayı', APP_NAME, true],
    ]);
  });
}

/** Tek kaydın muhasebe fişi: bilgiler, yevmiye satırları, belgeler, onay damgası ve imza alanları. */
export function voucherPdf(e: Entry, data: FinData, by?: string) {
  const name = nameOf(data),
    user = (id: number | null) => (id ? data.users[String(id)] || '' : '');
  const lines = entryJournal(e);
  const D = lines.reduce((s, l) => s + l.debit, 0),
    C = lines.reduce((s, l) => s + l.credit, 0);
  return savePdf(`panel-fis-${e.id}`, { title: `Muhasebe fişi #${e.id}`, by }, w => {
    w.title(`Muhasebe fişi #${e.id}`, `${KIND_NAMES[e.kind]} · ${longDay(e.date)}`);
    w.kv([
      ['Açıklama', e.description],
      [e.kind === 'income' ? 'Kimden' : e.kind === 'expense' ? 'Kime' : 'Karşı taraf', e.party || ''],
      ['Tutar', `**${pdfMoney(e.amount, e.currency)}**${e.vat_rate ? (e.vat_mode === 'reverse' ? '' : ` (KDV %${e.vat_rate} dahil)`) : ''}`],
      ...(e.vat_rate && e.vat_mode === 'reverse'
        ? [['KDV', `%${e.vat_rate} sorumlu sıfatıyla (yurt dışından hizmet, 2 No.lu KDV beyannamesi)`] as [string, string]]
        : []),
      ...(e.currency !== 'TRY'
        ? [
            ['Kur', `1 ${e.currency} = ${e.rate.toLocaleString('tr-TR', { maximumFractionDigits: 6 })} TL`] as [string, string],
            ['TL karşılığı', `**${pdfMoney(e.amount_try)}**`] as [string, string],
            ...(e.paid_try != null
              ? [['Bankadan çıkan', `${pdfMoney(e.paid_try)} (kur farkı ${pdfMoney(e.paid_try - e.amount_try)})`] as [string, string]]
              : []),
          ]
        : []),
      ['Hesap', `${e.account_code} ${name(e.account_code)}`],
      [e.kind === 'transfer' ? 'Kaynak hesap' : 'Ödeme hesabı', `${e.pay_code} ${name(e.pay_code)}`],
      ['Durum', statusName(e.status, e.kind)],
      ['Proje', e.project || ''],
      ['Etiketler', e.tags.join(', ')],
    ]);
    w.heading('Yevmiye kaydı', 2);
    if (lines.length)
      w.table({
        head: ['Hesap kodu', 'Hesap adı', 'Borç', 'Alacak'],
        widths: [28, 'auto', 32, 32],
        align: ['left', 'left', 'right', 'right'],
        body: lines.map(l => [l.code, name(l.code), l.debit ? pdfMoney(l.debit) : '', l.credit ? pdfMoney(l.credit) : '']),
        foot: [['', 'Toplam', R(pdfMoney(D), true), R(pdfMoney(C), true)]],
      });
    else w.p('İptal edilen kaydın yevmiye satırı yoktur.', { muted: true });
    if (e.files.length) {
      w.heading('Ekli belgeler', 2);
      for (const f of e.files) w.item(f.name);
      w.space(2);
    }
    w.heading('Onay', 2);
    if (e.stamped_at) w.stamp(['ONAYLANDI', `${user(e.stamped_by)} · ${when(e.stamped_at)}`, 'Kayıt kilitli'], PDF_GREEN);
    else w.p('Bu kayıt henüz onaylanmadı.', { muted: true });
    w.p(
      `Kaydı giren: ${user(e.created_by) || '—'} · ${when(e.created_at)}${e.updated_at && e.updated_at !== e.created_at ? `   Son değişiklik: ${user(e.updated_by) || '—'} · ${when(e.updated_at)}` : ''}`,
      { size: 8.5, muted: true },
    );
    w.space(6);
    // Onaylı fişte "Onaylayan" alanına stüdyonun temsilî imzası basılır; onaysız fişte alan boş kalır
    w.signatures([
      ['Hazırlayan', user(e.created_by)],
      ['Onaylayan', e.stamped_at ? `${APP_NAME} adına ${user(e.stamped_by)}` : '', !!e.stamped_at],
    ]);
  });
}
