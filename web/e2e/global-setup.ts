import { chromium, type FullConfig } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/** Bir kez giriş yapar (boş panelde ilk hesabı oluşturur) ve oturumu testlere paylaştırır. */
export default async function globalSetup(config: FullConfig) {
  const base = config.projects[0].use.baseURL!;
  const user = process.env.E2E_USER || 'otomatik';
  const pass = process.env.E2E_PASS || 'Mavi-Göl-Sabahı-Panel-2026!';
  mkdirSync('e2e/.results', { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ locale: 'tr-TR' });
  await page.goto(base);
  await page.locator('#u').waitFor();
  const setup = await page.locator('#p2').isVisible();
  await page.fill('#u', user);
  await page.fill('#p', pass);
  if (setup) await page.fill('#p2', pass);
  // "Robot değilim" bulmacası yazmaya başlayınca arka planda çözülür
  await page
    .locator('#hw[data-state="done"]')
    .waitFor({ timeout: 30_000 })
    .catch(() => {});
  await page.locator('#go').click();
  await page
    .getByRole('navigation', { name: 'Ana menü' })
    .or(page.getByRole('navigation', { name: 'Sekmeler' }))
    .first()
    .waitFor({ timeout: 30_000 });
  await page.context().storageState({ path: 'e2e/.results/state.json' });
  await browser.close();
}
