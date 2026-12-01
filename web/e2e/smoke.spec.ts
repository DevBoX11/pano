import { test, expect } from '@playwright/test';
import { a11y, open, watchErrors } from './helpers';

/** Her ana sayfa açılıyor, hata vermiyor ve ciddi erişilebilirlik sorunu taşımıyor. */
const PAGES: [string, RegExp][] = [
  ['genel', /Görev dağılımı/],
  ['pano', /pano/i],
  ['gorevler', /Görev/],
  ['testler', /Oyun testleri/],
  ['belge', /Tasarım|Belge/],
  ['finans', /Finans|Muhasebe|Gelir/],
  ['hesap', /Hesap|Şifre/],
  ['kullanicilar', /Kullanıcı/],
  ['sistem', /Sistem|Güncelleme/],
  ['kayitlar', /Kayıt|Olay/],
  ['yol-haritasi', /Yol haritası|Sürüm/],
];

for (const [route, text] of PAGES) {
  test(`${route} sayfası açılıyor`, async ({ page }) => {
    const done = watchErrors(page);
    await open(page, route);
    // Masaüstünde sayfa başlığı pencerenin araç çubuğundadır; telefonda sayfanın içinde
    await expect(page.locator('#root')).toContainText(text);
    await a11y(page, route);
    done();
  });
}

test('giriş sayfası erişilebilir', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await ctx.newPage();
  await page.goto('./');
  await expect(page.locator('#u')).toBeVisible();
  await a11y(page, 'giriş');
  await ctx.close();
});
