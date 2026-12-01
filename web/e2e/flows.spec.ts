import { test, expect } from '@playwright/test';
import { open, pickTab, watchErrors } from './helpers';

test('görev oluşturulur ve tahtada görünür', async ({ page }) => {
  const done = watchErrors(page);
  await open(page, 'gorevler');
  await page.getByRole('navigation', { name: 'Görev görünümü' }).getByRole('button', { name: 'Tahta' }).click();
  await page.getByRole('button', { name: 'Görev', exact: true }).click();
  const title = `E2E görev ${Date.now()}`;
  // Geniş ekranda sağdaki panelde, dar ekranda pencerede açılır
  await page.getByPlaceholder('Ne yapılacak?').fill(title);
  await page.keyboard.press('Escape');
  await expect(page.locator('main')).toContainText(title);
  // Yenileyince kaybolmuyor (sunucuya kaydedildi)
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(page.locator('main')).toContainText(title);
  done();
});

test('tasarım belgesinin sekmeleri açılır', async ({ page }) => {
  const done = watchErrors(page);
  await open(page, 'belge');
  for (const name of ['Özellikler', 'Oyuncu deneyimi', 'Ekonomi', 'İçerik', 'Temeller', 'Belge']) {
    await pickTab(page, 'Tasarım belgesi bölümleri', name);
    await expect(page.locator('main')).toBeVisible();
  }
  done();
});

test('benzer oyun araştırması (Gemini yanıtı taklit edilir)', async ({ page }) => {
  const done = watchErrors(page);
  const mock: Record<string, unknown> = {
    card: { title: 'Cozy Grove', genre: 'Yaşam simülasyonu', pitch: 'Hayalet ayıların adası.' },
    mechanics: { core_loop: 'Topla, üret, süsle', systems: [{ name: 'Gerçek zamanlı gün', how: 'Günde sınırlı iş', why: 'Kısa oturum' }] },
    players: { loved: [{ point: 'Sanat', detail: 'El çizimi' }], disliked: [{ point: 'Bekleme', detail: 'Yavaş' }], sentiment: 'Memnun.' },
    editor: { headline: 'Yavaşlığı seçen bir ada', verdict: 'Güzel ama sabır ister.', strengths: ['Sanat'], weaknesses: ['Tempo'] },
    lessons: {
      take: [{ idea: 'Günlük kısa ritim', why: 'Oyuncu geri gelir' }],
      avoid: [{ pitfall: 'Aşırı bekletme', why: 'Şikâyet çok' }],
      differ: ['Göl doğası'],
    },
  };
  await page.route('**/api.php?action=ai_research_step*', async route => {
    const step = JSON.parse(route.request().postData() || '{}').step as string;
    await route.fulfill({
      json: {
        ok: true,
        data: mock[step],
        sources: [{ title: 'ornek', uri: 'https://example.com/' + step }],
        queries: [],
        entry: '',
        grounded: step !== 'mechanics',
      },
    });
  });
  await open(page, 'belge');
  await pickTab(page, 'Tasarım belgesi bölümleri', 'Temeller');
  await page.getByRole('button', { name: 'Oyun ekle' }).click();
  const row = page.locator('[data-comp]').last();
  await row.getByRole('textbox', { name: 'Oyun' }).fill('Cozy Grove');
  await row.getByRole('button', { name: 'Araştır' }).click();
  await expect(page.locator('main')).toContainText('Yavaşlığı seçen bir ada');
  await expect(page.locator('main')).toContainText('Al: Günlük kısa ritim');
  await expect(page.locator('main')).toContainText("Web'de aranmadan yazıldı");
  await expect(page.getByRole('link', { name: /HowLongToBeat/ })).toHaveAttribute('href', /howlongtobeat\.com\/\?q=Cozy%20Grove/);
  done();
});

test('komut menüsü açılır ve sayfaya gider', async ({ page }) => {
  const done = watchErrors(page);
  await open(page, 'genel');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  const box = page.getByRole('dialog');
  await expect(box).toBeVisible();
  await page.keyboard.type('Görevler');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/gorevler/);
  done();
});

test('tarih seçici Türkçe takvim açar ve tarih seçer', async ({ page }) => {
  const done = watchErrors(page);
  await open(page, 'finans');
  await page
    .getByRole('button', { name: /^(Gider ekle|Ödeme talimatı)$/ })
    .first()
    .click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: /^Tarih:/ }).click();
  const cal = page.locator('.mgb-rdp');
  await expect(cal).toBeVisible();
  await expect(cal).toContainText('Pt');
  await page.locator('[data-radix-popper-content-wrapper]').getByRole('button', { name: 'Bugün', exact: true }).click();
  await expect(cal).toHaveCount(0);
  done();
});

test('zengin editör Markdown olarak kaydeder ve diyagram çizer', async ({ page }) => {
  const done = watchErrors(page);
  const csp: string[] = [];
  page.on('console', m => {
    if (m.type() === 'error' && /Content Security Policy|integrity/i.test(m.text())) csp.push(m.text());
  });
  await open(page, 'belge');
  await page
    .getByRole('radio', { name: 'Zengin' })
    .or(page.getByRole('button', { name: 'Zengin', exact: true }))
    .first()
    .click();
  const ed = page.locator('.ProseMirror');
  await expect(ed).toBeVisible();
  await ed.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  const line = `Zengin satır ${Date.now()}`;
  await page.keyboard.type(line);
  await page.getByRole('button', { name: 'Diyagram (akış şeması)' }).click();
  await expect(page.locator('figure[aria-label="Diyagram"] svg').first()).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(
      async () => {
        const r = await page.evaluate(async () => (await (await fetch('api.php?action=doc_load&doc=1', { headers: { 'X-Pano': '1' } })).json()).data);
        return (r?.sections || []).map((s: { body: string }) => s.body).join('\n');
      },
      { timeout: 15_000 },
    )
    .toContain(line);
  expect(csp, 'CSP ya da SRI hatası').toEqual([]);
  done();
});

test('finans kaydı inceleme panelinde açılır', async ({ page }) => {
  const done = watchErrors(page);
  await open(page, 'finans');
  const row = page.locator('table.ui-table tbody tr').first();
  if (!(await row.count())) test.skip(true, 'Finans kaydı yok');
  await row.click();
  await expect(page.getByRole('button', { name: /Düzenle|Görüntüle/ }).first()).toBeVisible();
  await expect(page.getByText('Yevmiye', { exact: true }).first()).toBeVisible();
  done();
});

test('görevlerde zaman çizelgesi açılır', async ({ page }) => {
  const done = watchErrors(page);
  await open(page, 'gorevler');
  await pickTab(page, 'Görev görünümü', /Zaman çizelgesi/);
  await expect(page.getByRole('region', { name: 'Zaman çizelgesi' })).toBeVisible();
  done();
});

test('finans tablosu klavyeyle gezilir', async ({ page }) => {
  const done = watchErrors(page);
  await open(page, 'finans');
  if ((await page.locator('table.ui-table tbody tr').count()) < 2) test.skip(true, 'Yeterli finans kaydı yok');
  const region = page.getByRole('region', { name: 'Kayıt tablosu' });
  await region.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('tr[aria-selected="true"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('tr[aria-selected="true"]')).toHaveCount(0);
  done();
});

test('kenar çubuğu ok tuşlarıyla gezilir ve odak görünür', async ({ page, isMobile }) => {
  test.skip(!!isMobile, 'Kenar çubuğu masaüstünde');
  const done = watchErrors(page);
  await open(page, 'genel');
  const menu = page.getByRole('navigation', { name: 'Ana menü' });
  const first = menu.getByRole('button').first();
  await first.focus();
  await page.keyboard.press('ArrowDown');
  const second = menu.getByRole('button').nth(1);
  await expect(second).toBeFocused();
  // Klavye odağı görünür bir çizgiyle işaretlenir
  const outline = await second.evaluate(el => getComputedStyle(el).outlineStyle);
  expect(outline).toBe('solid');
  await page.keyboard.press('End');
  await expect(menu.getByRole('button').last()).toBeFocused();
  done();
});
