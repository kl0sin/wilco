import { defineConfig, devices } from '@playwright/test';

// WILCO_E2E_CHANNEL picks an installed browser instead of Playwright's own Chromium, e.g. `chrome` on a machine with Google Chrome.
const channel = process.env['WILCO_E2E_CHANNEL'];

export default defineConfig({
  testDir: './flows',
  forbidOnly: !!process.env['CI'],
  workers: 1,
  timeout: 60_000,
  // On CI the HTML report goes next to the traces in test-results, and the workflow keeps both when the flow fails.
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env['WILCO_E2E_URL'] ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) } },
  ],
});
