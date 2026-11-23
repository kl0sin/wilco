import { defineConfig, devices } from '@playwright/test';

// WILCO_E2E_CHANNEL picks an installed browser instead of Playwright's own Chromium, e.g. `chrome` on a machine with Google Chrome.
const channel = process.env['WILCO_E2E_CHANNEL'];

// The flows write projects, people, tokens and fields, so they run against the e2e stack (compose profile e2e, database wilco_e2e, port 3100), never against the development app on port 3000 and its database wilco.
const baseURL = process.env['WILCO_E2E_URL'] ?? 'http://localhost:3100';
if (new URL(baseURL).port === '3000')
  throw new Error(
    `WILCO_E2E_URL is ${baseURL}: port 3000 is the development app and its database. The flows run against the e2e stack on port 3100 (scripts/e2e.sh).`,
  );

export default defineConfig({
  testDir: './flows',
  forbidOnly: !!process.env['CI'],
  workers: 1,
  timeout: 60_000,
  // On CI the HTML report goes next to the traces in test-results, and the workflow keeps both when the flow fails.
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) } },
    // The production image has no styleguide, so this project runs against the development server.
    {
      name: 'styleguide',
      testDir: './styleguide',
      use: {
        ...devices['Desktop Chrome'],
        ...(channel ? { channel } : {}),
        baseURL: 'http://localhost:4300',
      },
    },
  ],
  // Playwright starts web servers for the whole run, not per project: the flows start it too, which costs a few seconds.
  webServer: {
    command: 'pnpm --filter @wilco/web exec ng serve --port 4300',
    url: 'http://localhost:4300/styleguide',
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
});
