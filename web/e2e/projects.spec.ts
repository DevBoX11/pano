import { test, expect } from '@playwright/test';
import { a11y, open, watchErrors } from './helpers';

const NAME = 'E2E projesi';

/** Test başarısız olsa da açtığı proje silinir (yönetici oturumuyla; silme şifre doğrulaması ister). */
test.afterEach(async ({ page }) => {
  const api = (action: string, json: object) => page.request.post('api.php?action=' + action, { headers: { 'X-Pano': '1' }, data: json });
  await api('reauth', { password: process.env.E2E_PASS || 'Mavi-Göl-Sabahı-Panel-2026!' });
  const list = await (await page.request.get('api.php?action=projects')).json();
  for (const p of (list.projects || []).filter((p: { name: string }) => p.name.startsWith(NAME))) await api('project_delete', { id: p.id });
});

async function password(page: import('@playwright/test').Page) {
  const pw = page.getByLabel(/şifre/i).first();
  if (await pw.isVisible({ timeout: 1500 }).catch(() => false)) {
    await pw.fill(process.env.E2E_PASS || 'Mavi-Göl-Sabahı-Panel-2026!');
    await page.keyboard.press('Enter');
  }
}

test('sistem yöneticisi proje açar, dondurur ve siler', async ({ page }) => {
  const done = watchErrors(page);
  await open(page, 'projeler');
  await expect(page.getByRole('heading', { name: 'Projeler', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'İlk proje', exact: true })).toBeVisible();
  await a11y(page, 'Projeler');

  const name = `${NAME} ${Date.now()}`;
  await page.getByRole('button', { name: 'Proje aç' }).first().click();
  await page.getByLabel('Proje adı').fill(name);
  await page.getByLabel('Sahip').fill(process.env.E2E_USER || 'otomatik');
  await page.getByRole('dialog').getByRole('button', { name: 'Proje aç' }).click();
  await password(page);
  const row = page.getByRole('row', { name: new RegExp(name) });
  await expect(row).toBeVisible();
  await expect(row.getByText('Açık')).toBeVisible();

  await row.getByRole('button', { name: `${name} işlemleri` }).click();
  await page.getByRole('menuitem', { name: 'Dondur' }).click();
  await expect(row.getByText('Dondurulmuş')).toBeVisible();

  await row.getByRole('button', { name: `${name} işlemleri` }).click();
  await page.getByRole('menuitem', { name: 'Projeyi sil' }).click();
  await page.getByRole('button', { name: 'Projeyi sil' }).click();
  await password(page);
  await expect(row).toHaveCount(0);
  done();
});
