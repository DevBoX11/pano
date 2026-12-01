import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gddTemplate } from '@/lib/gdd';

const calls: any[] = [];
vi.mock('@/lib/api', () => ({
  api: vi.fn(async (_a: string, o: any) => {
    calls.push(o.json);
    if (o.json.step === 'players') throw new Error('Gemini kotası doldu');
    return {
      data: { step: o.json.step },
      sources: [{ title: 'S', uri: 'https://a.com/' + (calls.length % 2) }],
      queries: ['q' + calls.length],
      entry: o.json.step === 'card' ? '<b>e</b>' : '',
    };
  }),
}));

describe('araştırma ajanı', () => {
  beforeEach(() => {
    calls.length = 0;
  });
  it('adımları sırayla yapar, her adımda kaydeder, hata olursa biten adımlar kalır ve devam eder', async () => {
    const { research } = await import('./research');
    const g = gddTemplate();
    const saved: any[] = [];
    await expect(
      research(
        'Cozy Grove',
        g,
        undefined,
        d => saved.push(d),
        () => {},
        { stop: false },
      ),
    ).rejects.toThrow('kota');
    expect(calls.map(c => c.step)).toEqual(['card', 'mechanics', 'players']);
    expect(calls[1].known).toEqual({ card: { step: 'card' } });
    const last = saved[saved.length - 1];
    expect(Object.keys(last.steps)).toEqual(['card', 'mechanics']);
    expect(last.sources.length).toBe(2); // aynı adres bir kez
    expect(last.entry).toBe('<b>e</b>');
    // Devam: card ve mechanics tekrar istenmez; durdurulursa sonraki adıma geçmez
    calls.length = 0;
    const stop = { stop: true };
    const d = await research(
      'Cozy Grove',
      g,
      last,
      () => {},
      () => {},
      stop,
    );
    expect(calls).toEqual([]);
    expect(d.steps.card).toBeTruthy();
  });
});
