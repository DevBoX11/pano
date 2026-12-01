/* Tek sayfalık tanıtım (pitch) PDF'i: belgeden otomatik. */
import { savePdf } from '@/lib/pdf';
import { todayIso } from '@/lib/utils';
import type { Gdd } from '@/lib/gdd';

/** Markdown'dan sade metin: başlık, kalın, liste işaretleri ve açık sorular atılır. */
const plain = (md: string) =>
  md
    .split('\n')
    .filter(l => !/^\s*[-*+]\s+\[[ xX]\]/.test(l))
    .join('\n')
    .replace(/^#+\s*/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/\[\[(.+?)\]\]/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .trim();
const firstPara = (md: string) =>
  plain(md)
    .split(/\n\s*\n/)[0]
    ?.replace(/\n/g, ' ')
    .trim() || '';
const bullets = (md: string, n = 4) =>
  plain(md)
    .split('\n')
    .map(l => l.replace(/^\s*[-*+]\s+/, '').trim())
    .filter(Boolean)
    .slice(0, n);

export function pitchPdf(g: Gdd, by?: string) {
  const sec = (id: string) => g.sections.find(s => s.id === id);
  const feats = g.sections.filter(s => s.kind === 'feature' && s.feature?.scope === '' && s.title.trim());
  const name = g.title.split('·')[0].trim() || g.title;
  return savePdf(`${name.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}-tanitim-${todayIso()}`, { title: `${name} · tek sayfa`, by }, w => {
    w.title(name, g.tagline || firstPara(sec('ozet')?.body || ''));
    if ((g.pillars || []).length) {
      w.heading('Tasarım sütunları', 2);
      for (const p of g.pillars!) w.item(`**${p.name}**${p.desc ? ` — ${p.desc}` : ''}`);
    }
    const loop = sec('dongu');
    if (loop?.body.trim()) {
      w.heading('Temel döngü', 2);
      for (const b of bullets(loop.body, 4)) w.item(b);
    }
    if (feats.length) {
      w.heading('Çıkıştaki özellikler', 2);
      for (const f of feats.slice(0, 6)) w.item(`**${f.title}**${f.feature!.fantasy ? ` — ${f.feature!.fantasy}` : ''}`);
    }
    if ((g.comps || []).some(c => c.name.trim())) {
      w.heading('Benzer oyunlar', 2);
      w.table({
        head: ['Oyun', 'Aldığımız', 'Farkımız'],
        widths: [36, 'auto', 'auto'],
        body: g
          .comps!.filter(c => c.name.trim())
          .slice(0, 4)
          .map(c => [c.name, c.take, c.differ]),
        size: 9,
      });
    }
    const meta: [string, string][] = [];
    const kitle = sec('kitle'),
      fiyat = sec('fiyat');
    if (kitle?.body.trim()) meta.push(['Kitle ve platform', bullets(kitle.body, 3).join(' · ')]);
    if (fiyat?.body.trim()) meta.push(['Fiyat', bullets(fiyat.body, 2).join(' · ')]);
    if (meta.length) {
      w.heading('Kitle ve fiyat', 2);
      w.kv(meta);
    }
  });
}
