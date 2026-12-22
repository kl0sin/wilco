import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { WEBHOOK_SECRET, postWebhook, pullRequestEvent, pushEvent } from '../github.js';
import { stampNow } from '../stamp.js';

// Code and releases, delivery 2 (plan, "Delivery 2"): the issue page's "Copy branch name" and "Copy line for assistant", both said by toast; then, with lane API's delivery 1 on the stack, a connection seeded through the dev route, a signed push and pull request, the Code section's head with its counts and newest words, the fold, Organisation › GitHub's connection, Settings › Code and environments' tick and branch prefix, and the prefix seen in the copied name. At 1440 and 390, light and dark, axe on each. Its own project (a key new on every run), archived at the end. Invented data: Dispatch's GitHub organisation dispatch-team, Anna K., Tom R.
//
// The signing and the payloads live here, small, until delivery 1's e2e/github.ts is on main; then they move to it. The dev route's body (`POST /api/v1/dev/code/connection`) is this file's guess at delivery 1's shape: the controller checks it when both lanes are stacked.

const WEB = { id: 910_001, name: 'dispatch-web', full_name: 'dispatch-team/dispatch-web' };

async function signIn(page: Page, email = 'anna@example.com', name = 'Anna K.'): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function post(page: Page, path: string, data: object): Promise<Record<string, unknown>> {
  const answer = await page.request.post(`/api/v1${path}`, { data, headers: origin(page) });
  expect(answer.ok(), `${path} answered ${answer.status()}`).toBe(true);
  return answer.json() as Promise<Record<string, unknown>>;
}

async function archive(page: Page, key: string): Promise<void> {
  const answer = await page.request.get(`/api/v1/projects/${key}`);
  if (!answer.ok()) return;
  const { configVersion } = (await answer.json()) as { configVersion: number };
  await page.request.post(`/api/v1/projects/${key}/archive`, {
    data: { version: configVersion },
    headers: origin(page),
  });
}

/** A project with one issue; its key and the issue's. */
async function seed(page: Page, title: string): Promise<{ key: string; issue: string }> {
  const key = `C${stampNow().toString(36).toUpperCase().slice(-7)}`;
  await post(page, '/projects', { key, name: 'Dispatch', template: 'software' });
  const created = await post(page, `/projects/${key}/issues`, { title });
  return { key, issue: created.key as string };
}

/** The toast that says a copy, and the clipboard's text after it. */
async function copied(page: Page, button: string, words: string | RegExp): Promise<string> {
  await page.getByRole('button', { name: button, exact: true }).first().click();
  await expect(page.getByRole('status').filter({ hasText: words })).toBeVisible();
  return page.evaluate(() => navigator.clipboard.readText());
}

async function noSideScroll(page: Page, width: number): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
}

/** Posts one GitHub event to the stack's webhook, signed as GitHub signs it. */

/** Dispatch's code settings in the contract's shape, dispatch-web used: the page holds the Code section's room. */
const PROJECT_CODE = {
  version: 1,
  connection: {
    state: 'installed',
    app: {
      slug: 'wilco-dispatch',
      installUrl: 'https://github.com/apps/wilco-dispatch/installations/new',
    },
    account: 'dispatch-team',
    accountType: 'Organization',
    startedBy: { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null },
    since: '2026-11-12T10:00:00.000Z',
    lastHeardAt: '2026-12-01T09:00:00.000Z',
    manageUrl: 'https://github.com/organizations/dispatch-team/settings/installations/1',
  },
  repositories: [
    {
      id: '5a1e0c0d-0000-4000-8000-000000000001',
      fullName: WEB.full_name,
      url: `https://github.com/${WEB.full_name}`,
      used: true,
      usedBy: [],
    },
  ],
  branchPrefix: 'feature/',
  hiddenTicks: false,
  environments: [],
  nextIssueNumber: 48,
};
/** An issue's code with one open pull request: the folded head says its newest words, on a second line under 640. */
const issueCode = (issue: string) => ({
  connected: true,
  branchName: `feature/${issue.toLowerCase()}`,
  counts: { pullRequests: 1, commits: 0 },
  pullRequests: [
    {
      repository: WEB.full_name,
      number: 133,
      title: 'Keep the pad centred after rotation',
      state: 'open',
      headBranch: `feature/${issue.toLowerCase()}-pad-rotation`,
      baseBranch: 'main',
      url: `https://github.com/${WEB.full_name}/pull/133`,
      author: { login: 'anna-k', name: 'Anna K.' },
      openedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
      mergedAt: null,
      mergedBy: null,
      closedAt: null,
      waitingFor: [{ login: 'tom-r', name: 'Tom R.' }],
    },
  ],
  branches: [],
  direct: [],
});

const frames = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

// Activity under the Code section does not move when the section comes (owner's rule: nothing jumps): on a cold open, where the project's code settings are not known yet, and on an in-app open, where they are. Both code reads are answered here in the contract's shapes and held until the page has drawn, so this runs without lane API's delivery 1.
for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const)
  test(`Activity stays put when the Code section arrives, cold and in-app, at ${viewport.width}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    let key = '';
    try {
      await signIn(page);
      const first = await seed(page, 'Keep the map tiles on the phone');
      key = first.key;
      const second = (
        await post(page, `/projects/${key}/issues`, {
          title: 'Signature pad draws off-centre on small tablets',
        })
      ).key as string;
      let release = () => undefined as void;
      let held = Promise.resolve();
      const hold = () => (held = new Promise<void>((done) => (release = () => done())));
      // The project's code settings answer at once: the issue's body waits for them by design (delivery 4, so Details' Environment row never pushes the rows under it); only the issue's own code read is held.
      await page.route('**/api/v1/projects/*/code', (route) =>
        route.fulfill({ json: PROJECT_CODE }),
      );
      await page.route('**/api/v1/issues/*/code', async (route) => {
        await held;
        const issue = decodeURIComponent(
          new URL(route.request().url()).pathname.split('/').at(-2)!,
        );
        await route.fulfill({ json: issueCode(issue) });
      });
      // Activity's top on every frame, once asked to watch.
      await page.addInitScript(() => {
        const w = window as unknown as { tops: number[] };
        w.tops = [];
        const tick = () => {
          const activity = document.querySelector('app-activity-section');
          if (activity && (window as unknown as { watch?: boolean }).watch) {
            const top = Math.round(activity.getBoundingClientRect().top + scrollY);
            if (w.tops.at(-1) !== top) w.tops.push(top);
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      const watch = () =>
        page.evaluate(() => {
          (window as unknown as { tops: number[] }).tops = [];
          (window as unknown as { watch: boolean }).watch = true;
        });
      const tops = () => page.evaluate(() => (window as unknown as { tops: number[] }).tops);
      const settles = async (title: string) => {
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
        await expect(page.locator('.code-room')).toBeAttached();
        await expect(page.locator('app-activity-section')).toBeVisible();
        await frames(page);
        await watch();
        await frames(page);
        release();
        await expect(page.locator('app-code-section .head .words')).toHaveText(/^#133 opened /);
        await frames(page);
        expect(await tops()).toHaveLength(1);
      };

      // Cold: a reload of the first issue, both reads held.
      hold();
      await page.goto(`/issues/${first.issue}`);
      await settles('Keep the map tiles on the phone');

      // In-app: the router opens the second issue (no reload); its project is known, its code held.
      hold();
      await page.evaluate((path) => {
        history.pushState(null, '', path);
        dispatchEvent(new PopStateEvent('popstate', { state: null }));
      }, `/issues/${second}`);
      await settles('Signature pad draws off-centre on small tablets');
    } finally {
      if (key) await archive(page, key);
      await context.close();
    }
  });

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const)
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the header copies the line and the branch name, each said by toast, ${colorScheme} at ${viewport.width}`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ viewport, colorScheme });
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      const page = await context.newPage();
      let key = '';
      try {
        await signIn(page);
        const seeded = await seed(page, 'Keep the map tiles on the phone');
        key = seeded.key;
        await page.goto(`/issues/${seeded.issue}`);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(
          'Keep the map tiles on the phone',
        );
        // Beside "Copy line for assistant", quiet; neither moves the row when it confirms.
        const branch = page.getByRole('button', { name: 'Copy branch name', exact: true });
        await expect(branch).toBeVisible();
        const before = await branch.boundingBox();
        expect(
          await copied(page, 'Copy line for assistant', 'Copied the line for your assistant'),
        ).toBe(
          `Start ${seeded.issue} in wilco: call start_issue with key ${seeded.issue}, then work from its brief.`,
        );
        const name = `feature/${seeded.issue.toLowerCase()}-keep-the-map-tiles`;
        expect(await copied(page, 'Copy branch name', `Copied the branch name ${name}`)).toBe(name);
        expect(await branch.boundingBox()).toEqual(before);
        if (viewport.width < 640) {
          // At 390 the copy buttons take their own line, the first icon flush with the status pill's edge.
          const pill = await page.getByRole('button', { name: 'To do', exact: true }).boundingBox();
          const icon = await page
            .getByRole('button', { name: 'Copy line for assistant' })
            .locator('app-icon')
            .boundingBox();
          expect(Math.abs((icon?.x ?? 0) - (pill?.x ?? -99))).toBeLessThanOrEqual(1);
          await noSideScroll(page, viewport.width);
        }
        await checkAccessibility(page, `the issue page's copy buttons at ${viewport.width}`);
      } finally {
        if (key) await archive(page, key);
        await context.close();
      }
    });

    test(`the Code section and Settings › Code and environments, ${colorScheme} at ${viewport.width}`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ viewport, colorScheme });
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      const page = await context.newPage();
      let key = '';
      try {
        await signIn(page);
        const seeded = await seed(page, 'Signature pad draws off-centre on small tablets');
        key = seeded.key;
        const probe = await page.request.get(`/api/v1/projects/${key}/code`);
        test.skip(!probe.ok(), 'needs lane API’s delivery 1 on the stack');

        // 1. A connection through the dev route (the real seal), then dispatch-web ticked in Settings.
        const appId = 400_000 + Math.floor(Math.random() * 100_000);
        const installation = appId + 1;
        await post(page, '/dev/code/connection', {
          appId,
          webhookSecret: WEBHOOK_SECRET,
          account: 'dispatch-team',
          installationId: installation,
          // 85 repositories, as an App installed on all of an organisation's: nothing used yet, so all open with the filter.
          repositories: [
            { id: WEB.id, fullName: WEB.full_name },
            ...Array.from({ length: 84 }, (_, i) => ({
              id: appId * 100 + i,
              fullName: `dispatch-team/depot-tool-${String(i).padStart(2, '0')}`,
            })),
          ],
        });
        // Organisation › GitHub holds the connection (code rules design, "GitHub moves to the organisation").
        await page.goto('/settings/github');
        await expect(page.getByRole('heading', { level: 2, name: 'GitHub' })).toBeVisible();
        await expect(page.getByText('Connected as the app')).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Repositories wilco hears' })).toBeVisible();
        await checkAccessibility(page, `Organisation › GitHub at ${viewport.width}`);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);
        await page.goto(`/projects/${key}/settings/code`);
        await expect(page.getByRole('searchbox', { name: 'Find a repository' })).toBeVisible();
        await expect(page.getByRole('heading', { level: 2, name: 'GitHub' })).toBeVisible();
        await expect(page.getByText('Connected on')).toBeVisible();
        const tick = page.getByRole('checkbox', { name: 'dispatch-web', exact: true });
        // A tick only marks the row; the save bar sends the set (github-setup, option A).
        await tick.check();
        await expect(page.getByText('Added when you save')).toBeVisible();
        const bar = page.getByRole('region', { name: 'Unsaved changes' });
        await expect(bar).toBeVisible();
        const ticked = page.waitForResponse(
          (r) =>
            r.url().endsWith(`/projects/${key}/code/repositories`) &&
            r.request().method() === 'PUT',
        );
        await bar.getByRole('button', { name: 'Save' }).click();
        expect((await ticked).ok()).toBe(true);
        await expect(page.getByRole('region', { name: 'Changes saved' })).toContainText('Saved');
        // Saved, dispatch-web stands under the project's repositories, its words in its name.
        await expect(page.locator('app-code-settings .repos li')).toHaveText([
          /^dispatch-web\s+Branches and pull requests( · Also used by .+)?$/,
        ]);
        const used = page.locator('app-code-settings .repos').getByRole('checkbox');
        await expect(used).toBeChecked();
        // Leaving with an unsaved tick asks first; Stay keeps it, and Discard puts the tick back.
        await used.uncheck();
        await expect(page.getByText('Removed when you save')).toBeVisible();
        await page.getByRole('link', { name: 'Organisation › GitHub' }).click();
        const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
        await leave.getByRole('button', { name: 'Stay' }).click();
        await expect(leave).toHaveCount(0);
        await expect(used).not.toBeChecked();
        await page
          .getByRole('region', { name: 'Unsaved changes' })
          .getByRole('button', { name: 'Discard' })
          .click();
        await expect(used).toBeChecked();
        // dispatch-web is the last of 85 rows: at 390 the tick scrolled it far down, where axe counts the rows half under the sticky top line as too small. Read the page from its top.
        await page.evaluate(() => window.scrollTo(0, 0));
        await checkAccessibility(page, `Settings › Code and environments at ${viewport.width}`);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);

        // 2. A signed push to the issue's branch and a pull request from it.
        const issue = seeded.issue;
        const ref = `feature/${issue.toLowerCase()}-pad-rotation`;
        const repo = { id: WEB.id, fullName: WEB.full_name };
        await postWebhook(
          page.request,
          'push',
          pushEvent(
            repo,
            ref,
            [
              {
                message: `Re-measure the pad on rotation (${issue})`,
                author: { name: 'Anna K.', username: 'anna-k' },
              },
              {
                message: 'Keep the stroke under the pen after rotation',
                author: { name: 'Anna K.', username: 'anna-k' },
              },
            ],
            installation,
            { created: true },
          ),
          appId,
        );
        await postWebhook(
          page.request,
          'pull_request',
          pullRequestEvent(
            repo,
            {
              number: 133,
              title: 'Keep the pad centred after rotation',
              body: `Fixes ${issue}.`,
              head: ref,
              author: 'anna-k',
              reviewers: ['tom-r'],
            },
            installation,
          ),
          appId,
        );

        // 3. The issue's Code section: one line, folded, the counts and the newest words; unfolded, the pull request and the branch's commits.
        await page.goto(`/issues/${issue}`);
        const code = page.locator('app-code-section');
        const toggle = code.getByRole('button', { name: 'Code', exact: true });
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        await expect(code.locator('.counts')).toHaveText('Pull requests 1 · Commits 2');
        await expect(code.locator('.head .words')).toHaveText(/^#133 opened /);
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(
          code.getByRole('link', { name: '#133 Keep the pad centred after rotation' }),
        ).toBeVisible();
        await expect(code.getByText(/waiting for tom-r’s review/)).toBeVisible();
        await code.getByRole('button', { name: 'Show all commits' }).click();
        await expect(code.getByText('Keep the stroke under the pen after rotation')).toBeVisible();
        // A key in a commit line is plain text.
        await expect(code.getByRole('link', { name: new RegExp(issue) })).toHaveCount(0);
        await checkAccessibility(page, `the Code section open at ${viewport.width}`);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);

        // 4. The prefix changed in Settings is the one "Copy branch name" copies.
        const name = (prefix: string) =>
          `${prefix}${issue.toLowerCase()}-signature-pad-draws-off-centre`;
        expect(
          await copied(page, 'Copy branch name', `Copied the branch name ${name('feature/')}`),
        ).toBe(name('feature/'));
        await page.goto(`/projects/${key}/settings/code`);
        // dispatch-web (one GitHub id on every run) may be ticked by an earlier run's project too.
        // The next visit: dispatch-web first with what wilco reads there, the 84 others folded behind one line, Branch names within the first screen.
        await expect(page.locator('app-code-settings .repos li')).toHaveText([
          /^dispatch-web\s+Branches and pull requests( · Also used by .+)?$/,
        ]);
        const others = page.getByRole('button', { name: 'Other repositories on dispatch-team' });
        await expect(others).toHaveAttribute('aria-expanded', 'false');
        const branchNames = page.getByRole('heading', { name: 'Branch names' });
        if (viewport.width >= 1440)
          expect((await branchNames.boundingBox())!.y).toBeLessThan(viewport.height);
        await others.click();
        await expect(page.locator('app-code-settings .cells li')).toHaveCount(84);
        await page.getByRole('searchbox', { name: 'Find a repository' }).fill('tool-07');
        await expect(page.locator('app-code-settings .cells li')).toHaveText(['depot-tool-07']);
        await checkAccessibility(page, `the other repositories at ${viewport.width}`);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);
        const prefix = page.getByRole('textbox', { name: 'Branch prefix' });
        await expect(prefix).toHaveValue('feature/');
        const saved = page.waitForResponse(
          (r) => r.url().endsWith(`/projects/${key}/code`) && r.request().method() === 'PATCH',
        );
        await prefix.fill('hotfix/');
        await prefix.press('Enter');
        expect((await saved).ok()).toBe(true);
        await expect(page.getByText('Saved', { exact: true })).toBeVisible();
        await expect(page.locator('app-code-settings .example')).toContainText(
          `hotfix/${key.toLowerCase()}-221-signature-pad-draws-off-centre`,
        );
        await page.goBack();
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        expect(
          await copied(page, 'Copy branch name', `Copied the branch name ${name('hotfix/')}`),
        ).toBe(name('hotfix/'));
      } finally {
        if (key) await archive(page, key);
        await context.close();
      }
    });
  }
