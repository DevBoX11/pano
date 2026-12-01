// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from './button';

// React 18: act() uyarısı olmasın
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const btn = () => host.querySelector('button')!;
const status = () => host.querySelector('[role="status"]')?.textContent ?? '';

function deferred() {
  let resolve!: (v?: unknown) => void, reject!: (e: unknown) => void;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Button onAction (önemli işlemlerde onay)', () => {
  it('işlem sürerken meşgul; başarılıysa onay durumu ve duyuru, sonra eski hâli', async () => {
    const d = deferred();
    act(() =>
      root.render(
        <Button onAction={() => d.promise} done="Kaydedildi">
          Kaydet
        </Button>,
      ),
    );
    act(() => btn().click());
    expect(btn().getAttribute('aria-busy')).toBe('true');
    expect(btn().disabled).toBe(true);
    await act(async () => d.resolve());
    expect(btn().dataset.state).toBe('ok');
    expect(status()).toBe('Kaydedildi');
    act(() => vi.advanceTimersByTime(1600));
    expect(btn().dataset.state).toBe('idle');
    expect(btn().disabled).toBe(false);
  });

  it('hata olursa hata durumu, kısa süre sonra eski hâli; onFail çağrılır', async () => {
    const d = deferred();
    const onFail = vi.fn();
    act(() =>
      root.render(
        <Button onAction={() => d.promise} onFail={onFail}>
          Kaydet
        </Button>,
      ),
    );
    act(() => btn().click());
    await act(async () => d.reject(new Error('Sunucu yanıt vermedi')));
    expect(btn().dataset.state).toBe('error');
    expect(onFail).toHaveBeenCalledWith(expect.objectContaining({ message: 'Sunucu yanıt vermedi' }));
    act(() => vi.advanceTimersByTime(800));
    expect(btn().dataset.state).toBe('idle');
  });

  it('onay süresince ikinci basış yok sayılır (çift kayıt olmaz)', async () => {
    const fn = vi.fn(async () => 'ok');
    act(() => root.render(<Button onAction={fn}>Kaydet</Button>));
    await act(async () => btn().click());
    expect(btn().dataset.state).toBe('ok');
    await act(async () => btn().click());
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('false dönerse (vazgeçildi) onay verilmez', async () => {
    act(() => root.render(<Button onAction={async () => false}>Sil</Button>));
    await act(async () => btn().click());
    expect(btn().dataset.state).toBe('idle');
    expect(status()).toBe('');
  });

  it('onAction yoksa eski davranış: onClick çalışır, durum özniteliği yok', () => {
    const onClick = vi.fn();
    act(() => root.render(<Button onClick={onClick}>Tamam</Button>));
    act(() => btn().click());
    expect(onClick).toHaveBeenCalled();
    expect(btn().dataset.state).toBeUndefined();
  });
});
