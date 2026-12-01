import { test, expect } from '@playwright/test';
import { a11y, open, watchErrors } from './helpers';

test('proje ayarlarında alan, yedek ve kayıtlar; sistemde tam yedek', async ({ page }) => {
  const done = watchErrors(page);
  await open(page, 'proje');
  await page.getByRole('button', { name: /^Alan/ }).click();
  await expect(page.getByRole('progressbar', { name: 'Kullanılan alan' })).toBeVisible();
  await page.getByRole('button', { name: /^Proje yedeği/ }).click();
  await expect(page.getByRole('link', { name: 'Yedeği indir' })).toBeVisible();
  await page.getByRole('button', { name: /^Kayıtlar Bu projede/ }).click();
  await expect(page.getByText('Bu projede son 100 olay')).toBeVisible();
  await a11y(page, 'Proje ayarları: veri');

  await open(page, 'sistem');
  await page.getByRole('button', { name: /^Tam yedek/ }).click();
  await expect(page.getByRole('link', { name: 'Tam yedeği indir' })).toHaveAttribute('href', 'api.php?action=full_backup');
  done();
});
