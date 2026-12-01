// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DUR, EASE, initEvo, tr } from './motion';

function memory(initial: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(initial));
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: k => m.get(k) ?? null,
    key: i => [...m.keys()][i] ?? null,
    removeItem: k => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

const broken = {
  getItem() {
    throw new Error('blocked');
  },
  setItem() {
    throw new Error('blocked');
  },
  removeItem() {
    throw new Error('blocked');
  },
} as unknown as Storage;

const root = () => document.documentElement;

afterEach(() => {
  delete root().dataset.evo;
});

describe('initEvo (v4.29: yeni tasarım varsayılan)', () => {
  it('varsayılan açık', () => {
    expect(initEvo('', memory())).toBe(true);
    expect(root().hasAttribute('data-evo')).toBe(true);
  });

  it('?evo=0 kapatır ve tarayıcıda hatırlar (geri dönüş yolu)', () => {
    const mem = memory();
    expect(initEvo('?evo=0', mem)).toBe(false);
    expect(mem.getItem('evo')).toBe('0');
    expect(root().hasAttribute('data-evo')).toBe(false);
    expect(initEvo('', mem)).toBe(false);
  });

  it('?evo=1 yeniden açar ve geri dönüş kaydını siler', () => {
    const mem = memory({ evo: '0' });
    expect(initEvo('?evo=1', mem)).toBe(true);
    expect(mem.getItem('evo')).toBeNull();
    expect(root().hasAttribute('data-evo')).toBe(true);
  });

  it('eski "1" kaydı açık sayılır', () => {
    expect(initEvo('', memory({ evo: '1' }))).toBe(true);
  });

  it('depolama hata verirse çökmez; adres çubuğu yine çalışır, kayıt yoksa açık', () => {
    expect(initEvo('?evo=0', broken)).toBe(false);
    expect(initEvo('', broken)).toBe(true);
    expect(initEvo('', null)).toBe(true);
  });
});

describe('token eşitliği (index.css ↔ motion.ts)', () => {
  // Vitest CSS içe aktarmalarını boş verir; dosya web/ kökünden okunur
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
  const v = (name: string) => css.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();
  const bez = (a: readonly number[]) => `cubic-bezier(${a.join(',')})`;
  const kebab = (k: string) => k.replace(/[A-Z]/g, c => '-' + c.toLowerCase());

  it('süreler', () => {
    for (const [k, sec] of Object.entries(DUR)) expect(v(`--dur-${kebab(k)}`), k).toBe(`${Math.round(sec * 1000)}ms`);
  });

  it('eğriler', () => {
    for (const [k, a] of Object.entries(EASE)) expect(v(`--ease-${kebab(k)}`)?.replace(/\s/g, ''), k).toBe(bez(a));
  });

  it('beceri kuralları: düğme 100–160 ms, ipucu 125–200, menü 150–250, pencere 200–500; çıkış girişten kısa', () => {
    expect(DUR.press).toBeGreaterThanOrEqual(0.1);
    expect(DUR.press).toBeLessThanOrEqual(0.16);
    expect(DUR.tip).toBeGreaterThanOrEqual(0.125);
    expect(DUR.tip).toBeLessThanOrEqual(0.2);
    expect(DUR.menuIn).toBeGreaterThanOrEqual(0.15);
    expect(DUR.menuIn).toBeLessThanOrEqual(0.25);
    expect(DUR.menuOut).toBeLessThan(DUR.menuIn);
    expect(DUR.modalIn).toBeGreaterThanOrEqual(0.2);
    expect(DUR.modalIn).toBeLessThanOrEqual(0.5);
    expect(DUR.modalOut).toBeLessThan(DUR.modalIn);
  });

  it('giriş ve çıkış eğrileri hızlı başlar (ease-in yok)', () => {
    for (const a of [EASE.out, EASE.drawer]) expect(a[1], 'ilk kontrol noktası x1 kadar ya da daha yüksek').toBeGreaterThanOrEqual(a[0]);
  });
});

describe('tr', () => {
  it('hareketi azaltılmışsa anında', () => {
    expect(tr('ui', true)).toEqual({ duration: 0 });
  });
  it('varsayılan yay sıçramasız (Apple: kritik sönümlü)', () => {
    expect(tr('ui', false)).toMatchObject({ type: 'spring', bounce: 0 });
  });
});
