import { defineConfig, devices } from '@playwright/test';

// WILCO_E2E_CHANNEL picks an installed browser instead of Playwright's own Chromium, e.g. `chrome` on a machine with Google Chrome.
const channel = process.env['WILCO_E2E_CHANNEL'];

// The flows write projects, people, tokens and fields, so they run against the e2e stack (compose profile e2e, database wilco_e2e, port 3100), never against the development app on port 3000 and its database wilco.
// WILCO_E2E_SLOT (one letter from b to z, scripts/e2e.sh) is a second stack beside the first, on port 3100 + 10 per letter after a (3110 for b) and its own database; the slot's styleguide server moves by as much from 4300.
const slot = process.env['WILCO_E2E_SLOT'] ?? '';
if (slot && !/^[b-z]$/.test(slot))
  throw new Error(`WILCO_E2E_SLOT is ${slot}: a slot is one letter from b to z.`);
const shift = slot ? 10 * (slot.charCodeAt(0) - 97) : 0;
const port = String(3100 + shift);
const baseURL = process.env['WILCO_E2E_URL'] ?? `http://localhost:${port}`;
if (new URL(baseURL).port === '3000')
  throw new Error(
    `WILCO_E2E_URL is ${baseURL}: port 3000 is the development app and its database. The flows run against the e2e stack on port 3100 (scripts/e2e.sh).`,
  );
// A slot's flows drive only the slot's own app, never the first stack's or another slot's.
if (slot && new URL(baseURL).port !== port)
  throw new Error(
    `WILCO_E2E_URL is ${baseURL}: slot ${slot}'s stack, on its database wilco_e2e_${slot}, is on port ${port} (scripts/e2e.sh).`,
  );
const styleguidePort = 4300 + shift;
// Playwright starts web servers for the whole run, not per project, so the styleguide's server starts only when its project runs: no --project given, or one that names it (or a pattern with *). The names after --project run up to the next option, as Playwright reads them.
const projects = process.argv.flatMap((arg, i, args) => {
  if (arg.startsWith('--project=')) return [arg.slice('--project='.length)];
  if (arg !== '--project') return [];
  const end = args.findIndex((next, j) => j > i && next.startsWith('-'));
  return args.slice(i + 1, end < 0 ? undefined : end);
});
const styleguideRuns = !projects.length || projects.some((name) => /styleguide|\*/i.test(name));

// scripts/ci.sh sets WILCO_E2E_RETRIES=1: a test that fails is run once more, and one that passes only then is listed by name at the end of the CI output (scripts/flaky-flows.mjs reads the JSON report), so it gets fixed rather than hidden. A flow run by hand is not retried.
const retries = Number(process.env['WILCO_E2E_RETRIES'] ?? 0);

export default defineConfig({
  testDir: './flows',
  forbidOnly: !!process.env['CI'],
  retries,
  // Two runs in one checkout must not wipe each other's results, which each run clears at its start.
  ...(slot ? { outputDir: `test-results-${slot}` } : {}),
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
        baseURL: `http://localhost:${styleguidePort}`,
      },
    },
  ],
  ...(styleguideRuns && {
    webServer: {
      // No watching and no reload client: a file saved during the run (or a rebuild) must not reload a page under test, as it did once inside an axe check.
      command: `pnpm --filter @wilco/web exec ng serve --port ${styleguidePort} --watch=false --live-reload=false --hmr=false`,
      stdout: 'pipe',
      url: `http://localhost:${styleguidePort}/styleguide`,
      reuseExistingServer: !process.env['CI'],
      timeout: 120_000,
    },
  }),
});
