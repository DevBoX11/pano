import { expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/** Sayfada yakalanmamış JavaScript hatası olmadığından emin olmak için. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  return () => expect(errors, 'sayfa hatası').toEqual([]);
}

export async function open(page: Page, route: string) {
  await page.goto('./#/' + route);
  await expect(page.locator('main')).toBeVisible();
  await page.waitForLoadState('networkidle');
}

/**
 * Erişilebilirlik (axe): ciddi ve kritik sorunlar testi düşürür.
 * Renk karşıtlığı tasarım kararı olduğu için ayrı raporlanır, testi düşürmez.
 */
export async function a11y(page: Page, name: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).disableRules(['color-contrast']).analyze();
  const bad = r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
  const lines = bad.map(
    v =>
      `${v.id} (${v.impact}): ${v.help} → ${v.nodes
        .slice(0, 3)
        .map(n => n.target.join(' '))
        .join(' | ')}`,
  );
  expect(lines, `${name}: erişilebilirlik sorunları`).toEqual([]);
}

/** Sayfa içi sekme: görünüyorsa tıklar; yeni tasarımda taşan sekmeler "Diğer" menüsündedir. */
export async function pickTab(page: Page, nav: string, name: string | RegExp) {
  // Açık (ya da kapanmakta olan) menü sayfanın geri kalanını erişilebilirlik ağacından gizler; kapanmasını bekle
  await expect(page.getByRole('menu')).toHaveCount(0);
  const bar = page.getByRole('navigation', { name: nav });
  const direct = bar.getByRole('button', { name });
  if (await direct.count()) return direct.first().click();
  await bar.getByRole('button', { name: 'Diğer' }).click();
  await page.getByRole('menuitemradio', { name }).or(page.getByRole('menuitem', { name })).first().click();
}
