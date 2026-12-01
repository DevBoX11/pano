import { describe, expect, it } from 'vitest';
import { buildTemplate, playtestCards, TEMPLATES, TRAP } from './templates';
import { clean, insideFrame } from './model';
import { confusionHotspots } from '@/tasks/Playtests';
import type { Playtest } from '@/lib/tasks';

describe('pano şablonları', () => {
  it('her şablon çerçeveyle başlar, kartlar çerçevenin içinde, veri temizlemeden geçer', () => {
    for (const [id] of TEMPLATES) {
      const out = buildTemplate(id, 100, 200, { week: { count: 3, pts: 6, min: '2 sa', top: 'Sanat' } });
      const [f, ...rest] = out.cards;
      expect(f.type).toBe('frame');
      expect([f.x, f.y, f.w, f.h]).toEqual([100, 200, out.w, out.h]);
      for (const c of rest) expect(insideFrame(c, f), `${id}: ${c.text || c.title}`).toBe(true);
      const ids = new Set(out.cards.map(c => c.id));
      expect(ids.size).toBe(out.cards.length);
      const cleaned = clean({ cards: out.cards, links: out.links });
      expect(cleaned.cards.length).toBe(out.cards.length);
      expect(cleaned.links.length).toBe(out.links.length);
    }
  });
  it('etki/efor matrisinde zaman tuzağı alanı, döngüde oklar, retroda geçen haftanın sayıları', () => {
    expect(buildTemplate('matrix', 0, 0).cards.some(c => c.type === 'frame' && c.text === TRAP)).toBe(true);
    const loop = buildTemplate('loop', 0, 0);
    expect(loop.links.length).toBeGreaterThanOrEqual(9);
    expect(loop.links.every(l => l.arrow)).toBe(true);
    expect(
      buildTemplate('retro', 0, 0, { week: { count: 3, pts: 6, min: '2 sa', top: 'Sanat' } }).cards.some(c =>
        c.text?.includes('3 görev · 6 puan · odak 2 sa · en çok Sanat'),
      ),
    ).toBe(true);
    expect(
      buildTemplate('launch', 0, 0)
        .cards.filter(c => c.type === 'todo')
        .flatMap(c => c.items || []).length,
    ).toBeGreaterThan(15);
  });
  it('oyun testi notları etiketine göre sütunlara dağılır', () => {
    const out = playtestCards(0, 0, 'Test', [
      { tag: 'bug', text: 'Çöktü' },
      { tag: 'joy', text: 'Güldü' },
      { tag: 'bug', text: 'Takıldı' },
    ]);
    const frames = out.cards.filter(c => c.type === 'frame');
    const bugCol = frames.find(c => c.text === '🐞 Hata')!;
    expect(out.cards.filter(c => c.type === 'note' && insideFrame(c, bugCol)).map(c => c.text)).toEqual(['Çöktü', 'Takıldı']);
  });
  it('kafa karışıklığı: birden çok oturumda geçen kelimeler', () => {
    const t = (id: string, date: string, texts: string[]): Playtest => ({
      id,
      name: id,
      device: '',
      build: '',
      date,
      goal: '',
      fun: 0,
      best: '',
      closed: true,
      notes: texts.map((text, i) => ({ id: `${id}${i}`, at: '', tag: 'confused' as const, text })),
    });
    const h = confusionHotspots([
      t('a', '2026-11-10', ['Balık tutma tuşunu bulamadı', 'Envanter açılmadı sandı']),
      t('b', '2026-11-11', ['Balık nerede tutuluyor anlamadı']),
      t('c', '2026-11-12', ['Envanter kalabalık', 'balık oltası nerede?']),
    ]);
    expect(h.sessions).toBe(3);
    expect(h.top[0]).toEqual(['balık', 3]);
    expect(h.top.map(x => x[0])).toContain('envanter');
    expect(h.top.map(x => x[0])).not.toContain('nerede');
  });
});
