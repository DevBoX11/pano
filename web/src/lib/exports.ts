/* Sayfaların PDF'leri: tasarım belgesi, görevler, kayıtlar (olay günlüğü) ve yol haritası. Ortak üretici lib/pdf.ts. */
import { savePdf } from './pdf';
import { statusLabel, type Gdd } from './gdd';
import { COLS, PRIO, type Board } from './tasks';
import { logLabel } from './labels';
import { fmtDay, sqlDate, todayIso } from './utils';

const longNow = () => new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Oyun tasarım belgesi: içindekiler, sonra her bölüm (markdown biçimiyle). */
export function gddPdf(d: Gdd, by?: string) {
  const done = d.sections.filter(s => s.status === 'done').length;
  return savePdf(`${d.title || 'oyun-tasarim-belgesi'}`, { title: d.title || 'Oyun tasarım belgesi', by }, w => {
    w.title(d.title || 'Oyun tasarım belgesi', `Oyun tasarım belgesi · ${d.sections.length} bölüm, ${done} tanesi tamam · ${longNow()}`);
    w.heading('İçindekiler', 2);
    w.table({
      head: ['No', 'Bölüm', 'Durum'],
      widths: [12, 'auto', 30],
      body: d.sections.map((s, i) => [String(i + 1), s.title, statusLabel(s.status)]),
    });
    // Bölümler art arda akar (boş bölümler için ayrı sayfa açılmaz); ilk bölüm yeni sayfada başlar
    w.newPage();
    d.sections.forEach((s, i) => {
      if (i) {
        w.space(2);
        w.hr();
      }
      w.heading(`${i + 1}. ${s.title}`, 1);
      w.p(`Durum: ${statusLabel(s.status)}`, { size: 9, muted: true });
      if (s.body.trim()) w.markdown(s.body, 2);
      else w.p('Henüz yazılmadı.', { muted: true });
    });
  });
}

/** Görev tahtası: kilometre taşlarına göre görev tabloları. */
export function tasksPdf(b: Board, by?: string) {
  const n = (c: string) => b.tasks.filter(t => t.col === c).length;
  const col = (c: string) => COLS.find(x => x[0] === c)?.[1] || c;
  return savePdf(`${b.title || 'gorevler'}-${todayIso()}`, { title: b.title || 'Görevler', by }, w => {
    w.title(b.title || 'Görevler', `${b.tasks.length} görev · ${n('done')} bitti · ${n('doing')} yapılıyor · ${n('todo')} yapılacak · ${longNow()}`);
    const groups = [...b.milestones, { id: '', title: 'Kilometre taşı olmayanlar', due: '' }];
    for (const m of groups) {
      const list = b.tasks.filter(t => t.ms === m.id);
      if (!list.length) continue;
      const fin = list.filter(t => t.col === 'done').length;
      w.heading(`${m.title}${m.due ? ` · ${fmtDay(m.due)}` : ''}`, 2);
      w.p(`${list.length} görevden ${fin} tanesi bitti (%${Math.round((fin / list.length) * 100)})`, { size: 9, muted: true });
      const order: Record<string, number> = { doing: 0, todo: 1, done: 2 };
      w.table({
        head: ['Durum', 'Görev', 'Öncelik', 'Tarih', 'Not'],
        widths: [22, 78, 18, 24, 'auto'],
        body: [...list]
          .sort((a, c) => order[a.col] - order[c.col] || (a.due || '9').localeCompare(c.due || '9'))
          .map(t => [
            col(t.col),
            t.title,
            PRIO.find(p => p[0] === t.prio)?.[1] || '',
            t.due ? fmtDay(t.due) : '',
            (t.notes || '').replace(/\s+/g, ' ').slice(0, 220),
          ]),
      });
    }
  });
}

type Log = { created_at: string; event: string; ip: string; user_agent: string; detail: string; username: string | null };
/** Olay günlüğü (görünen kayıtlar). */
export function logsPdf(list: Log[], device: (ua: string) => string, by?: string) {
  return savePdf(`panel-kayitlar-${todayIso()}`, { title: 'Olay kayıtları', by, landscape: true }, w => {
    w.title('Olay kayıtları', `${list.length} olay · ${longNow()}`);
    w.table({
      head: ['Zaman', 'Olay', 'Kullanıcı', 'Ayrıntı', 'Cihaz', 'IP'],
      widths: [34, 46, 28, 'auto', 36, 30],
      size: 8.5,
      body: list.map(l => [
        sqlDate(l.created_at).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
        logLabel(l.event)[0],
        l.username || 'Bilinmeyen',
        l.detail || '',
        device(l.user_agent || ''),
        l.ip || '',
      ]),
    });
  });
}

type Ver = { v: string; name: string; current?: boolean; next?: boolean; items: [string, number][] };
/** Yol haritası: sürümler ve özellikleri. */
export function roadmapPdf(all: Ver[], version: string, by?: string) {
  const items = all.flatMap(v => v.items),
    done = items.filter(i => i[1]).length;
  return savePdf(`panel-yol-haritasi-${todayIso()}`, { title: 'Yol haritası', by }, w => {
    w.title('Yol haritası', `Sürüm ${version} · ${items.length} özellikten ${done} tanesi hazır · ${longNow()}`);
    for (const v of all) {
      w.heading(`${v.v} · ${v.name}${v.current ? ' (şu anki sürüm)' : v.next ? ' (sırada)' : ''}`, 3);
      for (const [t, ok] of v.items) w.item(t, 0, !!ok);
      w.space(1.5);
    }
  });
}
