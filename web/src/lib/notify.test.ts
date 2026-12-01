import { describe, expect, it } from 'vitest';
import { sentence, routeOf, type Activity } from './notify';

const a = (x: Partial<Activity>): Activity => ({
  id: 1,
  actor: 'Ayşe',
  module: 'board',
  verb: 'edited',
  target_type: 'board',
  target_id: '1',
  target_name: 'Ana pano',
  count: 1,
  at: '',
  unread: true,
  ...x,
});

describe('notify', () => {
  it('writes Turkish sentences', () => {
    expect(sentence(a({}))).toBe('Ayşe “Ana pano” panosunu değiştirdi');
    expect(sentence(a({ module: 'finance', verb: 'created', target_name: 'Kira' }))).toBe("Ayşe Finans'a yeni kayıt girdi: Kira");
    expect(sentence(a({ module: 'team', verb: 'joined', target_name: 'Mehmet' }))).toBe('Mehmet ekibe katıldı');
    expect(sentence(a({ module: 'reports', verb: 'report_added', actor: 'Gece raporcusu', target_name: '2026-11-25' }))).toBe(
      'Gece raporcusu yeni rapor gönderdi: 2026-11-25',
    );
  });
  it('adds repeat count', () => {
    expect(sentence(a({ count: 3 }))).toBe('Ayşe “Ana pano” panosunu değiştirdi (3 kez)');
  });
  it('unknown verb still reads', () => {
    expect(sentence(a({ verb: 'mystery' }))).toBe('Ayşe Pano: “Ana pano”');
  });
  it('routes to the module page', () => {
    expect(routeOf('finance')).toBe('finans');
    expect(routeOf('tasks')).toBe('gorevler');
    expect(routeOf('team')).toBe('proje');
    expect(routeOf('shares')).toBe('pano');
    expect(routeOf('ai')).toBe('belge');
  });
});
