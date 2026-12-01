import { test, expect } from '@playwright/test';
import { a11y, open, watchErrors } from './helpers';

const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'; // PKCE S256 örneği

test('yapay zekâ izin ekranı açılır ve erişilebilir; Hesabım bağlanma adresini gösterir', async ({ page, baseURL }) => {
  const done = watchErrors(page);
  const reg = await page.request.post('oauth.php?step=register', {
    data: { client_name: 'E2E Asistan', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] },
  });
  expect(reg.status()).toBe(201);
  const { client_id } = await reg.json();
  const q = new URLSearchParams({
    step: 'authorize',
    response_type: 'code',
    client_id,
    redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
    code_challenge: CHALLENGE,
    code_challenge_method: 'S256',
    state: 'e2e',
    resource: new URL('mcp.php', baseURL).toString(),
  });
  await page.goto('oauth.php?' + q.toString());
  await expect(page.getByRole('heading', { name: 'E2E Asistan panele bağlanmak istiyor' })).toBeVisible();
  await expect(page.getByLabel('Proje', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Pano', { exact: true })).toHaveValue('view');
  await expect(page.getByRole('button', { name: 'İzin ver' })).toBeVisible();
  await a11y(page, 'Yapay zekâ izin ekranı');

  await open(page, 'hesap');
  await page.getByRole('button', { name: /^Yapay zekâ bağlantıları/ }).click();
  await expect(page.locator('code', { hasText: /mcp\.php$/ })).toBeVisible();
  await a11y(page, 'Hesabım: yapay zekâ');
  done();
});
