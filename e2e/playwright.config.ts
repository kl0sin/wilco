import { defineConfig, devices } from '@playwright/test';

// WILCO_E2E_CHANNEL picks an installed browser instead of Playwright's own Chromium, e.g. `chrome` on a machine with Google Chrome.
const channel = process.env['WILCO_E2E_CHANNEL'];

// The flows write projects, people, tokens and fields, so they run against the e2e stack (compose profile e2e, database wilco_e2e, port 3100), never against the development app on port 3000 and its database wilco.
const baseURL = process.env['WILCO_E2E_URL'] ?? 'http://localhost:3100';
if (new URL(baseURL).port === '3000')
  throw new Error(
    `WILCO_E2E_URL is ${baseURL}: port 3000 is the development app and its database. The flows run against the e2e stack on port 3100 (scripts/e2e.sh).`,
  );

// scripts/ci.sh sets WILCO_E2E_RETRIES=1: a test that fails is run once more, and one that passes only then is listed by name at the end of the CI output (scripts/flaky-flows.mjs reads the JSON report), so it gets fixed rather than hidden. A flow run by hand is not retried.
const retries = Number(process.env['WILCO_E2E_RETRIES'] ?? 0);

export default defineConfig({
  testDir: './flows',
  forbidOnly: !!process.env['CI'],
  retries,
  // The flows run one at a time (project chromium); the styleguide's three run beside them.
  workers: 4,
  // A ceiling for a busy machine: quiet, the slowest test takes about 33 s; with the load average near 40 a styleguide test with many axe scans took 60 s.
  timeout: 120_000,
  // On CI the HTML report goes next to the traces in test-results, and the workflow keeps both when the flow fails.
  reporter: [
    ['list'],
    ...(process.env['CI'] ? [['html', { open: 'never' }] as const] : []),
    ...(retries ? [['json', { outputFile: 'test-results/report.json' }] as const] : []),
  ],
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    // The flows write wilco_e2e and follow one another, so one at a time.
    {
      name: 'chromium',
      workers: 1,
      use: { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) },
    },
    // The production image has no styleguide, so this project runs against the development server. It only reads its pretend server, so its tests run side by side.
    {
      name: 'styleguide',
      testDir: './styleguide',
      fullyParallel: true,
      workers: 3,
      // The styleguide is one long page: on a busy machine it takes more than the default five seconds to draw. One ceiling for every wait after a goto, not an expected time.
      expect: { timeout: 15_000 },
      use: {
        ...devices['Desktop Chrome'],
        ...(channel ? { channel } : {}),
        baseURL: 'http://localhost:4300',
      },
    },
  ],
  // Playwright starts web servers for the whole run, not per project: the flows start it too, which costs a few seconds.
  webServer: {
    // No watching and no reload client: a file saved during the run (or a rebuild) must not reload a page under test, as it did once inside an axe check.
    command:
      'pnpm --filter @wilco/web exec ng serve --port 4300 --watch=false --live-reload=false --hmr=false',
    stdout: 'pipe',
    url: 'http://localhost:4300/styleguide',
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
});
