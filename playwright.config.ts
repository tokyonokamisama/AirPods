import { defineConfig, devices } from '@playwright/test';

/**
 * E2E tests run against the PRODUCTION build (dist/) served by tools/serve.mjs, so the real
 * CSP, service worker and code-split chunks are exercised. Run `npm run build` first.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 2,
  reporter: [['list'], ['json', { outputFile: 'test-results/e2e-results.json' }]],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    acceptDownloads: true,
  },
  webServer: {
    command: 'node tools/serve.mjs dist 4173',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 30_000,
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } } },
    { name: 'iphone-viewport', use: { ...devices['iPhone 13'], browserName: 'chromium' }, testMatch: /ui\.spec\.ts/ },
  ],
});
