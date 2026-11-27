// Lists the end-to-end tests that passed only on a retry, from Playwright's JSON report (e2e/playwright.config.ts writes it when WILCO_E2E_RETRIES is set). scripts/ci.sh runs it last, so the list is the end of the CI output. It never fails the run: a flaky test is to be fixed, not to turn the run red.
// Usage: node scripts/flaky-flows.mjs [report.json]
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const path = process.argv[2] ?? 'e2e/test-results/report.json';
let report;
try {
  report = JSON.parse(readFileSync(path, 'utf8'));
} catch {
  console.log(`No Playwright report at ${path}: the flow did not finish, so no list.`);
  process.exit(0);
}

// The spec files are named from the config's testDir: a path from here reads plainer.
const root = relative(process.cwd(), report.config.rootDir);
const flaky = [];
const walk = (suite, titles) => {
  const here = suite.title && !suite.title.endsWith('.ts') ? [...titles, suite.title] : titles;
  for (const spec of suite.specs ?? [])
    for (const test of spec.tests)
      if (test.status === 'flaky')
        flaky.push(
          `[${test.projectName}] ${join(root, spec.file)}:${spec.line} › ${[...here, spec.title].join(' › ')}`,
        );
  for (const child of suite.suites ?? []) walk(child, here);
};
for (const suite of report.suites) walk(suite, []);

if (flaky.length === 0) console.log('None: every test passed on its first try.');
else {
  const bar = '!'.repeat(72);
  console.log(
    `${bar}\n${flaky.length} FLAKY: passed only on a retry. Fix these, the retry is not a pass:`,
  );
  for (const line of flaky) console.log(`  ${line}`);
  console.log(bar);
}
