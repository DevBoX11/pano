import { expect, test, type Page } from '@playwright/test';
import { a11y, watchErrors } from './helpers';

/** Yeni tasarım sistemi: ?evo=1 bayrağı arkasında (docs/DESIGN.md, docs/MOTION.md). */

async function overview(page: Page, flag: '1' | '0' = '1') {
  await page.goto(`./?evo=${flag}#/genel`);
  await expect(page.locator('main')).toBeVisible();
  await page.waitForLoadState('networkidle');
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Ana menü' });

test.describe('evo bayrağı', () => {
  test('?evo=1 açar, sayfalar arası açık kalır; ?evo=0 kapatır', async ({ page }) => {
    const ok = watchErrors(page);
    await overview(page, '1');
    await expect(page.locator('html')).toHaveAttribute('data-evo', '');
    await nav(page).getByRole('button', { name: 'Görevler' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-evo', '');
    await overview(page, '0');
    await expect(page.locator('html')).not.toHaveAttribute('data-evo');
    ok();
  });
});

test.describe('erişilebilirlik ayarları', () => {
  test('hareketi azaltılmışsa sonsuz animasyonlar durur', async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', storageState: 'e2e/.results/state.json' });
    const page = await ctx.newPage();
    await overview(page);
    const n = await page.evaluate(() => {
      const el = document.createElement('div');
      el.style.animation = 'spin 1s infinite';
      document.body.append(el);
      const c = getComputedStyle(el).animationIterationCount;
      el.remove();
      return c;
    });
    expect(n).toBe('1');
    await ctx.close();
  });

  test('yüksek kontrast: cam neredeyse opak', async ({ browser }) => {
    const ctx = await browser.newContext({ contrast: 'more', storageState: 'e2e/.results/state.json' });
    const page = await ctx.newPage();
    await overview(page);
    const a = await page
      .locator('aside.lg')
      .first()
      .evaluate(el => getComputedStyle(el).getPropertyValue('--lg-a').trim());
    expect(a).toMatch(/^0?\.96$/);
    await ctx.close();
  });

  test('saydamlığı azalt: cam gradyanı ve bulanıklık yok', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    await overview(page);
    const s = await page
      .locator('aside.lg')
      .first()
      .evaluate(el => {
        const c = getComputedStyle(el);
        return { img: c.backgroundImage, blur: c.backdropFilter };
      });
    expect(s.img).toBe('none');
    expect(s.blur).toBe('none');
  });
});

test.describe('kenar çubuğu', () => {
  const pill = '[aria-label="Ana menü"] [data-pill]';
  const active = '[aria-label="Ana menü"] [data-on="true"]';
  const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
  const near = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => {
    for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(a[k] - b[k]), k).toBeLessThanOrEqual(1);
  };

  test('ağır yapısal cam, baş harf kutucuğu, basınca tepki', async ({ page }) => {
    await overview(page);
    await expect(page.locator('aside.mat-chrome')).toHaveCount(1);
    const tile = page.locator('aside [data-project-tile]');
    // Baş harf CSS ile çizilir (düğmenin erişilebilir adına karışmasın)
    await expect(tile).toHaveAttribute('data-letter', /^\p{Lu}$/u);
    expect(await tile.evaluate(el => getComputedStyle(el, '::before').content)).toMatch(/^"\p{Lu}"$/u);
    const item = nav(page).getByRole('button', { name: 'Pano' });
    await item.hover();
    await page.mouse.down();
    // Yay oturana kadar bekle (yavaş CI'da 160 ms yetmiyordu: 0.9906)
    await expect
      .poll(async () => Number((await item.evaluate(el => getComputedStyle(el).transform)).match(/^matrix\(([\d.]+)/)?.[1] ?? 1), { timeout: 2000 })
      .toBeLessThan(0.985);
    await page.mouse.up();
  });

  test('hap yaylı: art arda tıklamada etkin öğede durur', async ({ page }) => {
    await overview(page);
    for (const n of ['Görevler', 'Pano', 'Tasarım belgesi']) {
      await nav(page).getByRole('button', { name: n }).click();
      await page.waitForTimeout(50);
    }
    await page.waitForTimeout(700);
    near(await box(page, pill), await box(page, active));
  });

  test('hareketi azaltılmışsa hap anında yerine geçer', async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', storageState: 'e2e/.results/state.json' });
    const page = await ctx.newPage();
    await overview(page);
    await nav(page).getByRole('button', { name: 'Görevler' }).click();
    await page.waitForTimeout(60);
    near(await box(page, pill), await box(page, active));
    await ctx.close();
  });
});

test.describe('kenar çubuğu düzeni', () => {
  test('menü sırası: ana sayfa, üretim, işletme, ayarlar, yönetim, bilgi; her öğede renkli kutucuk', async ({ page }) => {
    await overview(page);
    const n = nav(page);
    const labels = await n.locator('button[data-on]').allInnerTexts();
    expect(labels[0].trim()).toBe('Genel bakış');
    const order = ['Genel bakış', 'Görevler', 'Oyun testleri', 'Tasarım belgesi', 'Pano', 'Finans', 'Raporlar', 'Proje ayarları', 'Hesabım ve güvenlik'];
    expect(labels.map(l => l.trim()).filter(l => order.includes(l))).toEqual(order);
    await expect(n.locator('[data-tile]')).toHaveCount(labels.length);
    const heads = await n.locator(':scope > div').allInnerTexts();
    expect(heads.map(h => h.trim()).filter(Boolean)).toEqual(expect.arrayContaining(['Üretim', 'İşletme', 'Ayarlar']));
  });
});

test.describe('sayfa içi menüler: grup 1', () => {
  test('Görevler: sekmeler araç çubuğunda, kayan başparmaklı; süzgeç çipi seçili tonunda', async ({ page }) => {
    await page.goto('./?evo=1#/gorevler');
    await page.waitForLoadState('networkidle');
    const tabs = page.locator('header nav[aria-label="Görev görünümü"]');
    await expect(tabs).toHaveCount(1);
    await tabs.getByRole('button', { name: /Liste/ }).click();
    await page.waitForTimeout(500);
    const thumb = await tabs.locator('[data-pill]').boundingBox();
    const on = await tabs.locator('[data-on="true"]').boundingBox();
    expect(Math.abs(thumb!.x - on!.x)).toBeLessThanOrEqual(1);
    const bug = page.getByRole('toolbar', { name: 'Görev filtresi' }).getByRole('button', { name: /Hatalar/ });
    await bug.click();
    const bg = await bug.evaluate(el => getComputedStyle(el).backgroundColor);
    expect(bg).not.toMatch(/^rgb\(2[0-9]{2}, [0-9]{1,2}, [0-9]{1,2}\)$/); // dolgun kırmızı değil, hafif ton
  });
});

test.describe('anahtar', () => {
  test('Hesabım: güvenlik uyarıları anahtarı tıklayınca ve Boşluk ile değişir', async ({ page }) => {
    await page.goto('./?evo=1#/hesap');
    await page.waitForLoadState('networkidle');
    const sw = page.getByRole('switch', { name: 'Güvenlik uyarıları' });
    test.skip((await sw.count()) === 0, 'Hesapta e-posta yok: uyarı ayarı görünmez');
    const before = await sw.getAttribute('aria-checked');
    await sw.click();
    await expect(sw).not.toHaveAttribute('aria-checked', before!);
    await sw.focus();
    await page.keyboard.press('Space');
    await expect(sw).toHaveAttribute('aria-checked', before!);
  });
});

test.describe('sayfa içi menüler: grup 2', () => {
  test('Kayıtlar: Yenile yalnız simge (adı korunur), arama kutusu kapsül 28 px', async ({ page }) => {
    await page.goto('./?evo=1#/kayitlar');
    await page.waitForLoadState('networkidle');
    const re = page.getByRole('button', { name: 'Yenile' }).first();
    await expect(re).toBeVisible();
    expect((await re.innerText()).trim()).toBe('');
    const box = await page.getByRole('textbox', { name: 'Kayıtlarda ara' }).boundingBox();
    expect(Math.round(box!.height)).toBe(28);
  });
});

test.describe('menüler, pencereler, palet', () => {
  test('menü tetikleyiciden açılır, yumuşakça kapanır, sonra kalkar; odak düğmeye döner', async ({ page }) => {
    await overview(page);
    const trigger = page.getByRole('button', { name: 'Hesap menüsü' });
    await trigger.click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    const open = await menu.evaluate(el => getComputedStyle(el).animationDuration);
    expect(open).toBe('0.18s');
    await page.keyboard.press('Escape');
    const closing = await page.evaluate(() => {
      const el = document.querySelector('[role="menu"]');
      return el ? { state: el.getAttribute('data-state'), dur: getComputedStyle(el).animationDuration } : null;
    });
    expect(closing).toEqual({ state: 'closed', dur: '0.14s' });
    await expect(menu).toHaveCount(0, { timeout: 1000 });
    await expect(trigger).toBeFocused();
  });

  test('arama paleti (klavyeyle açılan) animasyonsuz açılır ve kapanır', async ({ page }) => {
    await overview(page);
    await page.keyboard.press('Control+k');
    const dlg = page.getByRole('dialog');
    await expect(dlg).toBeVisible();
    expect(await dlg.evaluate(el => getComputedStyle(el).animationName)).toBe('none');
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0, { timeout: 300 });
  });

  test('yardım penceresi: odak içeride, Esc kapatır, odak geri döner', async ({ page }) => {
    await overview(page);
    const trigger = page.getByRole('button', { name: 'Hesap menüsü' });
    await trigger.click();
    await page.getByRole('menuitem', { name: 'Yardım' }).click();
    const dlg = page.getByRole('dialog');
    await expect(dlg).toBeVisible();
    expect(await dlg.evaluate(el => getComputedStyle(el).animationDuration)).toBe('0.24s');
    expect(await dlg.evaluate(el => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0, { timeout: 1000 });
  });
});

test('ipucu: art arda açılan ipucu animasyonsuz (instant-open)', async ({ page }) => {
  await overview(page);
  await page.locator('aside button[aria-label="Menüyü daralt"]').click();
  await page.mouse.move(700, 500);
  const items = nav(page).locator('button[data-on]');
  await items.nth(0).hover();
  await expect(page.locator('[data-radix-popper-content-wrapper] [data-state="delayed-open"]')).toHaveCount(1);
  const bx = (await items.nth(1).boundingBox())!;
  await page.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2, { steps: 3 });
  const second = page.locator('[data-radix-popper-content-wrapper] [data-state="instant-open"]').first();
  await expect(second).toBeVisible();
  expect(await second.evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  await page.locator('aside button[aria-label="Menüyü aç"]').click();
});

test.describe('sayfa geçişi ve yükleme çizgisi', () => {
  test('yavaş sayfada çizgi görünür, bitince kaybolur; ekran okuyucuya duyurulur', async ({ page }) => {
    await overview(page);
    await page.route(/api\.php\?action=doc_load/, async route => {
      await new Promise(r => setTimeout(r, 900));
      await route.continue();
    });
    await nav(page).getByRole('button', { name: 'Görevler' }).click();
    const bar = page.locator('[data-top-loader]');
    await expect(bar).toHaveAttribute('data-state', 'loading', { timeout: 700 });
    await expect(page.getByRole('status').filter({ hasText: 'Sayfa yükleniyor' })).toHaveCount(1);
    await expect(bar).not.toHaveAttribute('data-state', 'loading', { timeout: 3000 });
  });

  test('yeni sayfa kaymadan ve ölçeklenmeden, kısa solmayla gelir', async ({ page }) => {
    await overview(page);
    await nav(page).getByRole('button', { name: 'Görevler' }).click();
    const t = await page
      .locator('main > div')
      .first()
      .evaluate(el => getComputedStyle(el).transform);
    expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(t);
  });
});

test.describe('grafikler (dataviz)', () => {
  test('ızgara düz ince çizgi; tablo karşılığı var; ipucu camda önce değer', async ({ page }) => {
    await page.goto('./?evo=1#/kayitlar');
    await page.waitForLoadState('networkidle');
    await page
      .getByRole('button', { name: /Son 14 gün/ })
      .first()
      .click();
    const chart = page.locator('[role="img"][aria-label^="Sütun grafik"]').first();
    await expect(chart).toBeVisible();
    // dataviz: kesik ızgara yok
    const dashed = await chart.locator('.recharts-cartesian-grid line').evaluateAll(ls => ls.filter(l => l.getAttribute('stroke-dasharray')).length);
    expect(dashed).toBe(0);
    // dataviz: her grafiğin tablo karşılığı (ekran okuyucu)
    await expect(page.locator('table.sr-only caption').filter({ hasText: 'Sütun grafik' })).toHaveCount(1);
    const box = (await chart.boundingBox())!;
    await page.mouse.move(box.x + box.width - 30, box.y + box.height / 2);
    await expect(page.locator('.recharts-tooltip-wrapper .mat-overlay')).toBeVisible();
  });

  test('eski görünümde (evo=0) ızgara kesik kalır', async ({ page }) => {
    await page.goto('./?evo=0#/kayitlar');
    await page.waitForLoadState('networkidle');
    await page
      .getByRole('button', { name: /Son 14 gün/ })
      .first()
      .click();
    const chart = page.locator('[role="img"][aria-label^="Sütun grafik"]').first();
    await expect(chart).toBeVisible();
    const dashed = await chart.locator('.recharts-cartesian-grid line').evaluateAll(ls => ls.filter(l => l.getAttribute('stroke-dasharray')).length);
    expect(dashed).toBeGreaterThan(0);
  });
});

test.describe('giriş sayfası (evo)', () => {
  test('kenar cam sayfa: bayrak açılır, erişilebilir, güvenlik satırı ve alanlar görünür', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto('./?evo=1');
    await expect(page.locator('html')).toHaveAttribute('data-evo', '');
    await expect(page.locator('#u')).toBeVisible();
    // alt satır panelin adresini yazar; "şifreli" yalnız https'te (testler http'de çalışır)
    const foot = page.locator('main .foot');
    await expect(foot).toContainText(new URL(page.url()).host);
    await expect(foot.locator('#sec')).toBeHidden();
    // sayfa sabit konumlu cam yüzey; bayrak kapalıyken eski kutu
    expect(await page.locator('main').evaluate(el => getComputedStyle(el).position)).toBe('fixed');
    await a11y(page, 'giriş (evo)');
    await page.goto('./?evo=0');
    await expect(page.locator('html')).not.toHaveAttribute('data-evo', '');
    expect(await page.locator('main').evaluate(el => getComputedStyle(el).position)).toBe('relative');
    await ctx.close();
  });
});

test.describe('Finans banka görünümü (evo)', () => {
  const post = (page: Page, action: string, json: object) => page.request.post('api.php?action=' + action, { headers: { 'X-Pano': '1' }, data: json });
  const today = () => new Date().toISOString().slice(0, 10);
  const finans = async (page: Page) => {
    await page.addInitScript(() => {
      try {
        localStorage.removeItem('moganbox-fin-tab');
      } catch {
        /* yok */
      }
    });
    await page.goto('./?evo=1#/finans');
    await page.waitForLoadState('networkidle');
  };

  test('açılış Genel: toplam nakit, hesaplar, ekstre ve talimatlar; erişilebilir', async ({ page }) => {
    await post(page, 'fin_entry_save', {
      id: 0,
      date: today(),
      kind: 'transfer',
      account_code: '102.01',
      pay_code: '500',
      amount: 1000,
      currency: 'TRY',
      rate: 1,
      vat_rate: 0,
      vat_mode: 'included',
      description: 'e2e açılış',
      tags: [],
      status: 'paid',
    });
    await finans(page);
    await expect(page.getByRole('radio', { name: 'Genel' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('region', { name: 'Toplam nakit' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Talimatlar' })).toBeVisible();
    await a11y(page, 'finans genel (evo)');
    // hesap kartı hareketleri o hesapla süzer ve ekstre bakiyesini gösterir
    await page.getByRole('button', { name: /102\.01 · Ana banka hesabı/ }).click();
    await expect(page.getByRole('radio', { name: 'Hareketler' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('toolbar', { name: 'Hareket süzgeçleri' }).getByRole('button', { name: /102\.01/ })).toBeVisible();
    await expect(
      page
        .getByRole('table')
        .getByText(/Bakiye ₺/)
        .first(),
    ).toBeVisible();
  });

  test('talimat: ödendi işaretle düğme onayıyla listeden çıkar', async ({ page }) => {
    const r = await post(page, 'fin_entry_save', {
      id: 0,
      date: today(),
      kind: 'expense',
      account_code: '750.01',
      pay_code: '102.01',
      amount: 12.5,
      currency: 'TRY',
      rate: 1,
      vat_rate: 0,
      vat_mode: 'included',
      description: 'e2e talimat ' + Date.now(),
      tags: [],
      status: 'pending',
    });
    const body = await r.json();
    expect(body.ok, JSON.stringify(body)).not.toBe(false);
    const entry = body.entry;
    await finans(page);
    await page.getByRole('radio', { name: /Talimatlar/ }).click();
    const row = page.getByRole('region', { name: 'Ödeme ya da tahsilat bekleyen' }).getByRole('listitem').filter({ hasText: entry.description });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Ödendi işaretle' }).click();
    await expect(row.getByRole('button', { name: /Ödendi/ })).toHaveAttribute('data-state', 'ok');
    await expect(page.getByRole('region', { name: 'Ödeme ya da tahsilat bekleyen' }).getByText(entry.description)).toHaveCount(0, { timeout: 4000 });
    await post(page, 'fin_entry_delete', { id: entry.id });
  });

  test('muhasebeci paketi Excel ve PDF indirir', async ({ page }) => {
    await finans(page);
    await page.getByRole('radio', { name: 'Raporlar' }).click();
    const files: string[] = [];
    page.on('download', d => files.push(d.suggestedFilename()));
    await page.getByRole('button', { name: /paketini indir/ }).click();
    await expect.poll(() => files.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(3);
    expect(files.some(f => f.endsWith('.xlsx'))).toBe(true);
    expect(files.filter(f => f.endsWith('.pdf')).length).toBeGreaterThanOrEqual(2);
  });

  test('bayrak kapalıyken eski Finans (Kayıtlar sekmesi)', async ({ page }) => {
    await page.goto('./?evo=0#/finans');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('radio', { name: 'Kayıtlar' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Genel' })).toHaveCount(0);
  });
});
