import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import {
  DISPATCH_WEB,
  postWebhook,
  pullRequestEvent,
  pushEvent,
  seedConnection,
  sha,
} from '../github.js';
import { stampNow } from '../stamp.js';

// Rules that move issues with their code (design 2026-12-11-wilco-code-rules, "Testing", Flow), against the real API: Organisation › GitHub before and after the connection, a project's Settings › Code and environments while GitHub is not connected (its two steps), then Rules: the suggested set, two ticked and turned on, the list, the form with its dry run, a "Branch deleted" rule added through it; a signed pull request merged into main moves the issue, its Activity says wilco moved it by the rule, and Put back puts it back; a branch named with another issue's key deleted with no pull request moves that one back to To do. At 1440 and 390, light and dark, axe on each screen, no sideways scroll at 390. Its own project (a key new on every run), archived at the end. WILCO_SHOTS, a folder, keeps a picture of each screen for the ui-check. Invented data: Dispatch's GitHub organisation dispatch-team, Anna K., maja-w.

const SHOTS = process.env['WILCO_SHOTS'];
const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

async function api(page: Page, method: 'get' | 'post' | 'put', path: string, data?: object) {
  const answer = await page.request[method](`/api/v1${path}`, { data, headers: origin(page) });
  expect(answer.ok(), `${method} ${path} answered ${answer.status()}`).toBe(true);
  return answer.json() as Promise<Record<string, unknown>>;
}

/** axe from the page's top: a row scrolled under the sticky top line reads as a target too small (the code flow's note). */
async function axe(page: Page, name: string): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0));
  await checkAccessibility(page, name);
}

async function noSideScroll(page: Page, width: number): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
}

async function shoot(
  page: Page,
  name: string,
  tag: string,
  colorScheme: 'light' | 'dark',
  part?: string,
): Promise<void> {
  if (!SHOTS) return;
  // The axe check before leaves the page in dark: the picture is taken in the test's own scheme.
  await page.emulateMedia({ colorScheme });
  await page.waitForTimeout(250);
  const target = part ? page.locator(part).first() : null;
  if (target) await target.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/${name}-${tag}.png`, fullPage: !target });
}

/** GitHub as nobody connected it yet, for the screens that say so: answered here, so other flows' connection on the stack does not matter. */
async function notConnected(page: Page): Promise<void> {
  const none = {
    state: 'none',
    app: null,
    account: null,
    accountType: null,
    startedBy: null,
    since: null,
    lastHeardAt: null,
    manageUrl: null,
  };
  await page.route('**/api/v1/code/github', (route) =>
    route.fulfill({ json: { connection: none, repositories: [] } }),
  );
  await page.route(/\/api\/v1\/projects\/[A-Z0-9]+\/code$/, async (route) => {
    const real = await route.fetch();
    const body = (await real.json()) as Record<string, unknown>;
    await route.fulfill({ json: { ...body, connection: none, repositories: [] } });
  });
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
])
  for (const colorScheme of ['light', 'dark'] as const)
    test(`rules move an issue with its code, ${colorScheme} at ${viewport.width}`, async ({
      browser,
    }) => {
      test.setTimeout(120_000);
      const tag = `${viewport.width}-${colorScheme}`;
      const context = await browser.newContext({ viewport, colorScheme });
      const page = await context.newPage();
      const key = `R${stampNow().toString(36).toUpperCase().slice(-7)}`;
      try {
        await signIn(page);
        await api(page, 'post', '/projects', { key, name: 'Dispatch', template: 'software' });
        const issue = (await api(page, 'post', `/projects/${key}/issues`, {
          title: 'Signature pad draws off-centre after rotation',
        })) as { key: string };

        // 1. Before GitHub is connected: Organisation › GitHub's steps, and the project's (nothing set up yet: its two steps, code settings setup design).
        await notConnected(page);
        await page.goto('/settings/github');
        await expect(
          page.getByRole('link', { name: 'Create the app on the organisation' }),
        ).toBeVisible();
        await shoot(page, 'org-github-none', tag, colorScheme);
        await checkAccessibility(
          page,
          `Organisation › GitHub, not connected, at ${viewport.width}`,
        );
        if (viewport.width < 640) await noSideScroll(page, viewport.width);
        await page.goto(`/projects/${key}/settings/code`);
        await expect(page.getByRole('link', { name: 'Connect GitHub', exact: true })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'On an issue' })).toBeVisible();
        await shoot(page, 'code-not-connected', tag, colorScheme);
        await checkAccessibility(
          page,
          `Code and environments, not connected, at ${viewport.width}`,
        );
        await page.unrouteAll({ behavior: 'ignoreErrors' });

        // 2. Connected: Organisation › GitHub lists what wilco hears; the project ticks dispatch-web.
        const ids = await seedConnection(page.request, new URL(page.url()).origin);
        await page.goto('/settings/github');
        await expect(page.getByRole('heading', { name: 'Repositories wilco hears' })).toBeVisible();
        await shoot(page, 'org-github-connected', tag, colorScheme);
        await axe(page, `Organisation › GitHub, connected, at ${viewport.width}`);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);
        const code = (await api(page, 'get', `/projects/${key}/code`)) as { version: number };
        await api(page, 'put', `/projects/${key}/code/repositories`, {
          version: code.version,
          repositoryIds: [ids.get(DISPATCH_WEB.id)],
        });

        // 3. Rules: the suggested set, two ticked and turned on.
        await page.goto(`/projects/${key}/settings/code`);
        const rules = page.locator('app-code-rules');
        await expect(
          rules.getByRole('heading', { name: 'Suggested for Dispatch’s statuses' }),
        ).toBeVisible();
        await shoot(page, 'rules-empty', tag, colorScheme, 'app-code-rules');
        await axe(page, `Rules, none yet, at ${viewport.width}`);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);
        await rules.getByRole('checkbox', { name: /ready for review/ }).check();
        await rules.getByRole('checkbox', { name: /merged into main/ }).check();
        await rules.getByRole('button', { name: 'Turn on the ticked rules' }).click();
        await expect(
          page.getByRole('status').filter({ hasText: 'The ticked rules are on.' }),
        ).toBeVisible();
        await expect(rules.getByRole('switch')).toHaveCount(2);
        await shoot(page, 'rules-list', tag, colorScheme, 'app-code-rules');
        await axe(page, `Rules, two on, at ${viewport.width}`);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);

        // 4. The form: Add a rule, its dry run; "Branch deleted" asks no branch, says when it moves, and is saved.
        await rules.getByRole('button', { name: 'Add a rule' }).click();
        await expect(rules.getByRole('heading', { name: 'On recent code' })).toBeVisible();
        await expect(rules.getByText('Nothing yet to try it on.')).toBeVisible();
        await shoot(page, 'rules-form', tag, colorScheme, '.rule-form');
        await axe(page, `A rule's form at ${viewport.width}`);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);
        await rules.getByRole('button', { name: /^When/ }).click();
        await page.getByRole('option', { name: 'A branch named with the key is deleted' }).click();
        await expect(
          rules.getByText('Only when no pull request for the issue is open or merged.'),
        ).toBeVisible();
        await expect(rules.locator('input[name="into"]')).toHaveCount(0);
        await rules.getByRole('button', { name: /^Move it to/ }).click();
        await page.getByRole('option', { name: 'To do', exact: true }).click();
        await rules.getByRole('radio', { name: /^Forward or back/ }).check();
        await shoot(page, 'rules-form-deleted', tag, colorScheme, '.rule-form');
        await axe(page, `A rule's form for a deleted branch at ${viewport.width}`);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);
        await rules.getByRole('button', { name: 'Save', exact: true }).click();
        await expect(
          page.getByRole('status').filter({ hasText: 'Rule Branch deleted is on.' }),
        ).toBeVisible();
        await expect(rules.getByRole('switch')).toHaveCount(3);
        await expect(rules).toContainText(
          'When a branch named with the key is deleted, move it to',
        );

        // 5. A pull request merged into main moves the issue (in Code review, moved there by a person before the merge).
        const project = (await api(page, 'get', `/projects/${key}`)) as {
          statuses: { id: string; name: string }[];
        };
        const status = (name: string) => project.statuses.find((s) => s.name === name)!.id;
        const read = async () =>
          (await api(page, 'get', `/issues/${issue.key}`)) as {
            version: number;
            status: { name: string };
          };
        await api(page, 'post', `/issues/${issue.key}/transition`, {
          version: (await read()).version,
          toStatusId: status('Code review'),
        });
        const at = new Date(Date.now() + 60_000).toISOString();
        await postWebhook(
          page.request,
          'pull_request',
          pullRequestEvent(
            DISPATCH_WEB,
            {
              number: 133,
              title: `${issue.key} Keep the pad centred after rotation`,
              head: `feature/${issue.key.toLowerCase()}-pad`,
              author: 'maja-w',
              merged: { at, by: 'maja-w', sha: sha(`merge:${key}`) },
            },
            undefined,
            'closed',
          ),
        );
        await expect.poll(async () => (await read()).status.name).toBe('Ready for QA');

        // 5b. A branch named with another issue's key, deleted with no pull request: its work was given up, back to To do.
        const given = (await api(page, 'post', `/projects/${key}/issues`, {
          title: 'Depot scales read twice',
        })) as { key: string };
        const givenRead = async () =>
          (await api(page, 'get', `/issues/${given.key}`)) as {
            version: number;
            status: { name: string };
          };
        await api(page, 'post', `/issues/${given.key}/transition`, {
          version: (await givenRead()).version,
          toStatusId: status('In progress'),
        });
        const branch = `feature/${given.key.toLowerCase()}-scales`;
        await postWebhook(
          page.request,
          'push',
          pushEvent(DISPATCH_WEB, branch, [{ message: `Scales for ${given.key}` }]),
        );
        await postWebhook(
          page.request,
          'push',
          pushEvent(DISPATCH_WEB, branch, [], undefined, { deleted: true }),
        );
        await expect.poll(async () => (await givenRead()).status.name).toBe('To do');

        // 6. Activity: wilco moved it, by the rule, with Put back.
        await page.goto(`/issues/${issue.key}`);
        const first = page.locator('app-activity-list li').first();
        await expect(first).toContainText('wilco moved this from Code review to Ready for QA');
        await expect(first).toContainText('by the rule Merged into main · #133 by maja-w');
        await shoot(page, 'activity-rule', tag, colorScheme, 'app-activity-list');
        await axe(page, `Activity with a rule's move at ${viewport.width}`);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);
        await first.getByRole('button', { name: 'Put back' }).click();
        await expect(
          page
            .getByRole('status')
            .filter({ hasText: 'Rule Merged into main will not move it again for #133.' }),
        ).toBeVisible();
        await expect.poll(async () => (await read()).status.name).toBe('Code review');
        await shoot(page, 'activity-put-back', tag, colorScheme, 'app-activity-list');

        // 7. Back in Settings: the rule's Recent says the move, and its form tries itself on that merge.
        await page.goto(`/projects/${key}/settings/code`);
        const merged = rules.locator('li').filter({ hasText: 'merged into main' }).first();
        await merged.getByRole('button', { name: 'Recent' }).click();
        await expect(merged).toContainText(`Moved ${issue.key} from Code review to Ready for QA`);
        await shoot(page, 'rules-recent', tag, colorScheme, 'app-code-rules .rules');
        await axe(page, `Rules with Recent open at ${viewport.width}`);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);
        await merged.getByRole('button', { name: /^More for the rule/ }).click();
        await page.getByRole('menuitem', { name: 'Edit' }).click();
        await expect(rules.locator('.tried li').first()).toContainText(issue.key);
        await shoot(page, 'rules-edit', tag, colorScheme, '.rule-form');
        await axe(page, `A rule's Edit with its dry run at ${viewport.width}`);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);

        // 8. The Workflow tab says rules move issues too.
        await page.goto(`/projects/${key}/settings/workflow`);
        await expect(
          page.getByRole('link', { name: 'Rules in Code and environments can move issues too.' }),
        ).toBeVisible();
        await shoot(page, 'workflow-line', tag, colorScheme);
      } finally {
        const answer = await page.request.get(`/api/v1/projects/${key}`);
        if (answer.ok()) {
          const { configVersion } = (await answer.json()) as { configVersion: number };
          await page.request.post(`/api/v1/projects/${key}/archive`, {
            data: { version: configVersion },
            headers: origin(page),
          });
        }
        await context.close();
      }
    });
