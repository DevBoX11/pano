import { describe, expect, it } from 'vitest';
import { isNavLoading, nextNavAt } from './netload';

describe('isNavLoading (sayfa değişimi sonrası yükleme çizgisi)', () => {
  it('sayfa değiştikten sonra başlayan istek 150 ms aşınca görünür', () => {
    expect(isNavLoading([1000], 990, 1149)).toBe(false);
    expect(isNavLoading([1000], 990, 1150)).toBe(true);
  });

  it('sayfa değişiminden önce başlayan (arka plan) istek tetiklemez', () => {
    expect(isNavLoading([500], 990, 2000)).toBe(false);
  });

  it('istek yoksa görünmez', () => {
    expect(isNavLoading([], 990, 2000)).toBe(false);
  });

  it('sayfa değişiminden 2 sn sonra başlayan istekler (ör. otomatik kayıt) tetiklemez', () => {
    expect(isNavLoading([3000], 1000, 3500)).toBe(false);
  });
});

describe('nextNavAt (aynı sayfa için art arda işaret)', () => {
  it('aynı sayfa 1 sn içinde yeniden işaretlenirse ilk zaman kalır (düğme + hashchange)', () => {
    expect(nextNavAt({ at: 1000, key: 'gorevler' }, 'gorevler', 1040)).toEqual({ at: 1000, key: 'gorevler' });
  });
  it('başka sayfa ya da 1 sn sonrası yeni işarettir', () => {
    expect(nextNavAt({ at: 1000, key: 'gorevler' }, 'raporlar', 1040)).toEqual({ at: 1040, key: 'raporlar' });
    expect(nextNavAt({ at: 1000, key: 'gorevler' }, 'gorevler', 2100)).toEqual({ at: 2100, key: 'gorevler' });
  });
});
