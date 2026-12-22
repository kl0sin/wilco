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

const outputDir = slot ? `test-results-${slot}` : 'test-results';
// scripts/ci.sh sets WILCO_E2E_RETRIES=1: a test that fails is run once more, and one that passes only then is listed by name at the end of the CI output (scripts/flaky-flows.mjs reads the JSON report, named by WILCO_E2E_REPORT, in the run's outputDir), so it gets fixed rather than hidden. A flow run by hand is not retried.
const retries = Number(process.env['WILCO_E2E_RETRIES'] ?? 0);
// How many workers the project chromium has; chromium-shared's one runs beside them whatever this is.
const flowWorkers = Number(process.env['WILCO_E2E_FLOW_WORKERS'] ?? 3);
// The flows that change what the organisation has only one of run one at a time, in their own project beside the others (they never meet another flow's rows: every other flow makes its own projects and people, stamped with its run). The demo seed's Dispatch, Depot floor and Ideas board: these flows seed them, change them (Dispatch made private, an issue's resolved date set back, an idea's updates and fields) and put them back, and read them. The GitHub connection: code, code-setup, code-rules, releases and epic-branch each seed the organisation's one connection with an App of their own, which ends the other's. The organisation's name and zone: the seed names it on a new database while org-settings changes its zone, and a change between that flow's read and its save would be a version conflict; org-settings renames it for a while, so support-sign-in, which reads the name and finds it on its pages, runs here too (it failed beside that rename in two night CIs).
const shared = [
  'ideas-list',
  'ideas-page',
  'ideas-row',
  'ideas-views',
  'preview-ideas',
  'preview-reading',
  'views-backlog-ideas',
  'code',
  'code-setup',
  'code-rules',
  'releases',
  'epic-branch',
  'org-settings',
  'support-sign-in',
].map((name) => `**/flows/${name}.spec.ts`);
const chrome = { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) };
// chromium alone would leave chromium-shared's flows out without a word: a run of the flows names both.
const named = (name: string) => projects.some((each) => each.toLowerCase() === name);
if (named('chromium') && !named('chromium-shared'))
  throw new Error(
    '--project chromium leaves out the flows of chromium-shared (e2e/playwright.config.ts says which and why): name both, --project chromium chromium-shared.',
  );

export default defineConfig({
  testDir: './flows',
  forbidOnly: !!process.env['CI'],
  retries,
  // Two runs in one checkout must not wipe each other's results, which each run clears at its start.
  outputDir,
  // Browsers at once in the whole run: the flows' workers and chromium-shared's one, and the styleguide's in what is left (its own three when it runs alone). Seven at once (3 + 1 + 3, beside the app and the styleguide's server) stalled a run for minutes on 2026-12-02; five is a ceiling, not yet a proven one.
  workers: flowWorkers + 2,
  // A ceiling for a busy machine: quiet, the slowest test takes about 33 s; with the load average near 40 a styleguide test with many axe scans took 60 s.
  timeout: 120_000,
  // On CI the HTML report goes next to the traces in test-results, and the workflow keeps both when the flow fails.
  reporter: [
    ['list'],
    ...(process.env['CI'] ? [['html', { open: 'never' }] as const] : []),
    ...(retries
      ? [
          [
            'json',
            { outputFile: `${outputDir}/${process.env['WILCO_E2E_REPORT'] ?? 'report.json'}` },
          ] as const,
        ]
      : []),
  ],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    // A click or fill that waits longer fails with its own line, not as a bare test timeout (issue-delete hang, 2026-12-13).
    actionTimeout: 30_000,
  },
  projects: [
    // The flows write wilco_e2e side by side, each file on one worker in its order.
    { name: 'chromium', workers: flowWorkers, testIgnore: shared, use: chrome },
    { name: 'chromium-shared', workers: 1, testMatch: shared, use: chrome },
    // The production image has no styleguide, so this project runs against the development server. It only reads its pretend server, so its tests run side by side.
    {
      name: 'styleguide',
      testDir: './styleguide',
      fullyParallel: true,
      workers: 3,
      // On a busy machine a category page takes more than the default five seconds to draw. One ceiling for every wait after a goto, not an expected time.
      expect: { timeout: 15_000 },
      use: {
        ...chrome,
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
