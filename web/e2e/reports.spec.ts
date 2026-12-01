import { test, expect, request as playwrightRequest } from '@playwright/test';
import { a11y, open, watchErrors } from './helpers';

/** Test başarısız olsa da yarattığı kayıtlar ve anahtar silinir (yönetici oturumuyla). */
test.afterEach(async ({ page }) => {
  const api = (action: string, json: object) => page.request.post('api.php?action=' + action, { headers: { 'X-Pano': '1' }, data: json });
  const reports = await (await page.request.get('api.php?action=reports')).json();
  for (const r of reports.reports.filter((r: { date: string }) => r.date === '2001-01-01')) await api('report_delete', { id: r.id });
  const approvals = await (await page.request.get('api.php?action=approvals&topic=E2E')).json();
  for (const a of approvals.items) await api('approval_delete', { id: a.id });
  const keys = await (await page.request.get('api.php?action=report_keys')).json();
  for (const k of keys.keys.filter((k: { name: string }) => k.name.startsWith('E2E aracı'))) await api('report_key_revoke', { id: k.id });
});

/**
 * Raporlar: yönetici rapor anahtarı oluşturur, rapor aracı (çerezsiz) PDF ve onaylı değişiklik gönderir,
 * panelde görünür.
 */
test('rapor aracı anahtarla gönderir, raporlar sayfasında görünür', async ({ page, baseURL }) => {
  const done = watchErrors(page);
  await open(page, 'proje');
  await page.getByRole('button', { name: /Rapor anahtarları/ }).click();
  const name = `E2E aracı ${Date.now()}`;
  await page.locator('#report-key-name').fill(name);
  await page.getByRole('button', { name: 'Anahtar oluştur' }).click();
  // Hassas işlem: şifre son 10 dakikada doğrulanmadıysa sorulur
  const pw = page.getByLabel(/şifre/i).first();
  if (await pw.isVisible({ timeout: 1500 }).catch(() => false)) {
    await pw.fill(process.env.E2E_PASS || 'Mavi-Göl-Sabahı-Panel-2026!');
    await page.keyboard.press('Enter');
  }
  const code = page.locator('code', { hasText: /^mgr_/ });
  await expect(code).toBeVisible();
  const key = (await code.textContent())!.trim();

  // Rapor aracı: çerez yok, X-Pano yok, yalnızca anahtar
  const tool = await playwrightRequest.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
    extraHTTPHeaders: { Authorization: `Bearer ${key}` },
  });
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n% e2e ' + Date.now() + '\ntrailer << /Root 1 0 R >>\n%%EOF\n');
  const up = await tool.post('api.php?action=report_add', {
    multipart: {
      file: { name: 'rapor.pdf', mimeType: 'application/pdf', buffer: pdf },
      date: '2001-01-01',
      title: 'E2E günlük rapor',
      topics: JSON.stringify([{ name: 'Test', items: ['Uçtan uca deneme'] }]),
    },
  });
  expect(up.status()).toBe(200);
  const report = await up.json();
  expect(report.ok).toBe(true);
  expect(report.url).toContain('api.php?action=report_file&id=' + report.id);
  const idem = `e2e-${Date.now()}`;
  const ap = await tool.post('api.php?action=approval_add', {
    data: { date: '2001-01-01', topic: 'E2E', summary: 'Uçtan uca onay', commit: 'abcdef1', key: idem },
  });
  expect((await ap.json()).ok).toBe(true);
  const again = await (await tool.post('api.php?action=approval_add', { data: { date: '2001-01-01', topic: 'E2E', summary: 'x', key: idem } })).json();
  expect(again.duplicate).toBe(true);
  // Anahtar başka işlemde geçmez
  expect((await tool.get('api.php?action=reports')).status()).toBe(403);
  // Giriş yapmamış biri PDF'i açamaz
  const anon = await playwrightRequest.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  expect((await anon.get('api.php?action=report_file&id=' + report.id)).status()).toBe(401);

  await open(page, 'raporlar');
  await page.getByRole('radio', { name: 'Günlük raporlar' }).click();
  await expect(page.locator('main')).toContainText('E2E günlük rapor');
  const pdfRes = await page.request.get('api.php?action=report_file&id=' + report.id);
  expect(pdfRes.headers()['content-type']).toBe('application/pdf');
  await a11y(page, 'Raporlar');
  await page.getByRole('radio', { name: 'Onaylı değişiklikler' }).click();
  await expect(page.locator('main')).toContainText('Uçtan uca onay');
  await a11y(page, 'Onaylı değişiklikler');

  done();
});
