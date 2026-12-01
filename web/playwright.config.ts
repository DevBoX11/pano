import { defineConfig, devices } from '@playwright/test';

/**
 * Panelin tarayıcı testleri. Çalışan bir panele karşı koşar:
 *   E2E_BASE=http://127.0.0.1:8114/ E2E_USER=… E2E_PASS=… npx playwright test
 * GitHub'da panel her seferinde boş bir veritabanıyla kurulur, ilk hesap testlerce oluşturulur.
 */
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'e2e/.results',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]] : 'list',
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: process.env.E2E_BASE || 'http://127.0.0.1:8114/',
    storageState: 'e2e/.results/state.json',
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'masaustu', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 960 } } },
    { name: 'telefon', use: { ...devices['Pixel 7'] }, testMatch: /smoke\.spec\.ts/ },
  ],
});
