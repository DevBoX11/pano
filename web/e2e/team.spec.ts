import { test, expect, type Page } from '@playwright/test';
import { a11y, open, watchErrors } from './helpers';

const NAME = 'E2E ekip projesi';
const SECRET = 'E2E-GIZLI-KART';
const PASS = process.env.E2E_PASS || 'Mavi-Göl-Sabahı-Panel-2026!';
const post = (page: Page, action: string, json: object) => page.request.post('api.php?action=' + action, { headers: { 'X-Pano': '1' }, data: json });

/** Test başarısız olsa da: İlk projeye dön, açılan projeyi sil. */
test.afterEach(async ({ page }) => {
  await post(page, 'project_switch', { id: 1 });
  await post(page, 'reauth', { password: PASS });
  const list = await (await page.request.get('api.php?action=projects')).json();
  for (const p of (list.projects || []).filter((p: { name: string }) => p.name.startsWith(NAME))) await post(page, 'project_delete', { id: p.id });
});

test('ikinci proje: seçiciyle geçilir, veri ayrı kalır; proje ayarları ve zil', async ({ page }) => {
  const done = watchErrors(page);
  await open(page, 'genel');
  await post(page, 'reauth', { password: PASS });
  const name = `${NAME} ${Date.now()}`;
  const created = await (await post(page, 'project_create', { name, owner: process.env.E2E_USER || 'otomatik' })).json();
  expect(created.ok).toBe(true);

  // Seçiciyle yeni projeye geç
  await page.reload();
  await page.getByRole('button', { name: /Projeyi değiştir/ }).click();
  await page.getByRole('menuitem', { name }).click();
  await expect(page.getByRole('button', { name: new RegExp(`Proje: ${name}`) })).toBeVisible();

  // Yeni projenin ana panosu boş; bir kart yaz
  const load = await (await page.request.get('api.php?action=load')).json();
  expect(JSON.stringify(load.data || {})).not.toContain(SECRET);
  const saved = await post(page, 'save', {
    board: load.board,
    rev: load.rev,
    data: { v: 2, cards: [{ id: 'e2e1', type: 'note', x: 0, y: 0, text: SECRET }], links: [], view: { x: 0, y: 0, z: 1 } },
  });
  expect(saved.ok()).toBe(true);

  // Proje ayarları ve zil (yeni projede)
  await open(page, 'proje');
  await expect(page.getByRole('heading', { name: 'Proje ayarları', exact: true })).toBeVisible();
  await a11y(page, 'Proje ayarları');
  await page
    .getByRole('button', { name: /^Bildirimler/ })
    .first()
    .click();
  await expect(page.getByText('Bildirimler', { exact: true }).first()).toBeVisible();
  await a11y(page, 'Bildirimler');
  await page.keyboard.press('Escape');

  // İlk projeye dön: kart orada yok
  await page.getByRole('button', { name: /Projeyi değiştir/ }).click();
  await page.getByRole('menuitem', { name: 'İlk proje' }).click();
  await expect(page.getByRole('button', { name: /Proje: İlk proje/ })).toBeVisible();
  const mine = await (await page.request.get('api.php?action=load')).json();
  expect(JSON.stringify(mine.data || {})).not.toContain(SECRET);
  done();
});
