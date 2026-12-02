import { createHmac, randomUUID } from 'node:crypto';
import { expect, test, type Page, type Route } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';

// Code and releases, delivery 4 (plan, "Delivery 4"): the issue's Details "Environment" and "Release" rows with the one hover card, the sidebar's Releases row, the Releases page (Next release, Cut release in the accent, On dev, every release), the release page (the description drafted from the issues under the hinted first line, saved, copied as Markdown) and Settings' environments. At 1440 and 390, light and dark, axe on each.
//
// Part 1 answers the code reads in the contracts' shapes (strict schemas), so it runs without lane API's delivery 3; part 2 drives the real API (a connection through the dev route, three environments added in Settings, signed pushes to main, release/staging and production) and skips itself until delivery 3 is on the stack. Each test makes its own project (a key new on every run) and archives it at the end. Invented data: Dispatch's GitHub organisation dispatch-team, Anna K., Jan S., Tom R., Maja W.

const SECRET = 'e2e-code-webhook-secret';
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

/** A project with issues; its key and the issues' keys. */
async function seed(page: Page, titles: string[]): Promise<{ key: string; issues: string[] }> {
  const key = `R${Date.now().toString(36).toUpperCase().slice(-7)}`;
  await post(page, '/projects', { key, name: 'Dispatch', template: 'software' });
  const issues: string[] = [];
  for (const title of titles)
    issues.push((await post(page, `/projects/${key}/issues`, { title })).key as string);
  return { key, issues };
}

/** With WILCO_E2E_SHOTS set to a folder, a picture of the page there for the delivery's review; nothing otherwise. */
async function shot(page: Page, name: string, colorScheme: 'light' | 'dark'): Promise<void> {
  const folder = process.env['WILCO_E2E_SHOTS'];
  if (!folder) return;
  // The accessibility check leaves the page in dark: the test's own scheme again first.
  await page.emulateMedia({ colorScheme });
  const { width } = page.viewportSize() ?? { width: 0 };
  await page.screenshot({ path: `${folder}/${name}-${width}-${colorScheme}.png`, fullPage: true });
}

async function noSideScroll(page: Page, width: number): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
}

/* ===== Part 1: the code reads answered in the contracts' shapes ===== */

const iso = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
const sha = (short: string) => short.padEnd(40, '0');
const REPO_ID = '5a1e0c0d-0000-4000-8000-000000000001';
const ENV = (n: number, name: string, branch: string, host: string) => ({
  id: `e0e0e0e0-0000-4000-8000-00000000000${n}`,
  name,
  repositoryId: REPO_ID,
  repository: WEB.full_name,
  branch,
  url: `https://${host}`,
  headSha: null,
  lastArrivalAt: null,
});
const ENVIRONMENTS = [
  ENV(1, 'dev', 'main', 'dev.dispatch.test'),
  ENV(2, 'staging', 'release/*', 'staging.dispatch.test'),
  ENV(3, 'production', 'production', 'app.dispatch.test'),
];
const ref = (env: (typeof ENVIRONMENTS)[number]) => ({
  id: env.id,
  name: env.name,
  branch: env.branch,
});
const PROJECT_CODE = {
  version: 1,
  connection: {
    state: 'installed',
    app: {
      slug: 'wilco-dispatch',
      installUrl: 'https://github.com/apps/wilco-dispatch/installations/new',
    },
    account: 'dispatch-team',
    since: '2026-11-12T10:00:00.000Z',
    lastHeardAt: iso(0.05),
    manageUrl: 'https://github.com/organizations/dispatch-team/settings/installations/1',
  },
  repositories: [
    {
      id: REPO_ID,
      fullName: WEB.full_name,
      url: `https://github.com/${WEB.full_name}`,
      used: true,
    },
  ],
  branchPrefix: 'feature/',
  environments: ENVIRONMENTS,
};
const where = (staged: string) => ({
  environments: [
    {
      ...ref(ENVIRONMENTS[0]!),
      url: ENVIRONMENTS[0]!.url,
      reached: {
        at: staged,
        sha: sha('4e1a9c2'),
        how: 'merge_commit',
        pullRequest: { number: 128, url: `https://github.com/${WEB.full_name}/pull/128` },
        by: { login: 'jan-s', name: 'Jan S.' },
      },
    },
    {
      ...ref(ENVIRONMENTS[1]!),
      url: ENVIRONMENTS[1]!.url,
      reached: {
        at: staged,
        sha: sha('9f2c1e0'),
        how: 'promotion',
        pullRequest: null,
        by: { login: 'maja-w', name: 'Maja W.' },
      },
    },
    { ...ref(ENVIRONMENTS[2]!), url: ENVIRONMENTS[2]!.url, reached: null },
  ],
  release: null,
  openPullRequests: [
    {
      number: 133,
      url: `https://github.com/${WEB.full_name}/pull/133`,
      waitingFor: [{ login: 'tom-r', name: 'Tom R.' }],
    },
  ],
});
const issueRow = (key: string, title: string, bug: boolean, at: string) => ({
  key,
  title,
  type: bug ? { name: 'Bug', icon: 'bug' } : { name: 'Task', icon: 'task' },
  status: { name: 'To do', color: 'st-todo', category: 'todo' },
  section: bug ? 'fixes' : 'new',
  reachedAt: at,
});

/** Every code read of one project answered as delivery 3 would, from a little state: cut or not, the description written. */
function answer(page: Page, issues: { key: string; title: string; bug: boolean }[]) {
  const staged = iso(3);
  const rows = issues.map((one) => issueRow(one.key, one.title, one.bug, staged));
  const draft = `### New\n\n${rows
    .filter((row) => row.section === 'new')
    .map((row) => `- ${row.title} (${row.key})`)
    .join('\n')}\n\n### Fixes\n\n${rows
    .filter((row) => row.section === 'fixes')
    .map((row) => `- ${row.title} (${row.key})`)
    .join('\n')}\n`;
  const state = { cut: false, description: '', version: 1, patched: [] as unknown[] };
  const release = () => ({
    name: '2.4',
    version: state.version,
    state: 'open',
    cutFrom: ref(ENVIRONMENTS[1]!),
    shipsTo: ref(ENVIRONMENTS[2]!),
    cutAt: iso(0.01),
    cutBy: { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null },
    shippedAt: null,
    from: { release: '2.3.1', sha: sha('a90c3f1') },
    to: sha('9f2c1e0'),
    toBranch: 'release/staging',
    compareUrl: `https://github.com/${WEB.full_name}/compare/a90c3f1...9f2c1e0`,
    description: state.description,
    issues: rows.map((row) => ({ ...row, where: 'staging' })),
    warnings: [],
  });
  const releases = () => ({
    cutFrom: ref(ENVIRONMENTS[1]!),
    shipsTo: ref(ENVIRONMENTS[2]!),
    next: { open: state.cut ? { name: '2.4' } : null, issues: rows },
    earlier: [{ environment: ref(ENVIRONMENTS[0]!), issues: [] }],
    releases: [
      ...(state.cut
        ? [
            {
              name: '2.4',
              firstLine: state.description.split('\n')[0] || null,
              state: 'open',
              cutAt: iso(0.01),
              shippedAt: null,
            },
          ]
        : []),
      {
        name: '2.3.1',
        firstLine: 'Proof-of-delivery photos wait for signal instead of failing.',
        state: 'shipped',
        cutAt: iso(80),
        shippedAt: iso(70),
      },
    ],
  });
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, json: body });
  return {
    state,
    draft,
    install: () =>
      Promise.all([
        page.route('**/api/v1/projects/*/code', (route) =>
          route.request().method() === 'GET' ? json(route, PROJECT_CODE) : route.fallback(),
        ),
        page.route('**/api/v1/issues/*/environments', (route) => json(route, where(staged))),
        page.route('**/api/v1/projects/*/releases', (route) => {
          if (route.request().method() === 'POST') {
            state.cut = true;
            return json(route, release(), 201);
          }
          return json(route, releases());
        }),
        page.route('**/api/v1/projects/*/releases/2.4', (route) => {
          if (route.request().method() === 'PATCH') {
            const body = route.request().postDataJSON() as { description: string };
            state.patched.push(body);
            state.description = body.description;
            state.version++;
          }
          return json(route, release());
        }),
        page.route('**/api/v1/projects/*/releases/2.4/draft', (route) =>
          json(route, { description: draft }),
        ),
      ]),
  };
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`where an issue is, Releases, Cut release and the release's description, ${colorScheme} at ${viewport.width}`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ viewport, colorScheme });
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      const page = await context.newPage();
      let key = '';
      try {
        await signIn(page);
        const seeded = await seed(page, [
          'Print the handover sheet from the tablet',
          'Signature pad draws off-centre on small tablets',
        ]);
        key = seeded.key;
        const code = answer(page, [
          { key: seeded.issues[0]!, title: 'Print the handover sheet from the tablet', bug: false },
          {
            key: seeded.issues[1]!,
            title: 'Signature pad draws off-centre on small tablets',
            bug: true,
          },
        ]);
        await code.install();

        // 0. Settings › Code and environments: the three environments in the order code moves, each with its repository, branch or pattern and address, More for an Admin, and "Add an environment" under the card.
        await page.goto(`/projects/${key}/settings/code`);
        const environments = page.locator('app-code-environments');
        await expect(environments.locator('.env b')).toHaveText(['dev', 'staging', 'production']);
        await expect(environments.locator('.env .where').nth(1)).toHaveText(
          'dispatch-web · release/* · staging.dispatch.test',
        );
        await expect(environments.getByRole('button', { name: 'More for staging' })).toBeVisible();
        await expect(
          environments.getByRole('heading', { level: 3, name: 'Add an environment' }),
        ).toBeVisible();
        await checkAccessibility(page, `Settings' environments at ${viewport.width}`);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);
        await shot(page, '5-settings-environments', colorScheme);

        // 1. The issue's Details: "Environment staging · …" right after Sprint, its word opening the one hover card (focus, so the keyboard reaches it), "Release None yet".
        await page.goto(`/issues/${seeded.issues[1]}`);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(
          'Signature pad draws off-centre on small tablets',
        );
        if (viewport.width < 640) await page.getByRole('button', { name: 'Details' }).click();
        const where = page.locator('app-details-rail app-where-card button');
        // The word and its quiet part are held together by no-break spaces.
        await expect(where).toHaveText(/^staging\s·\s(just now|since \w+)$/);
        const terms = await page.locator('app-details-rail dt').allTextContents();
        const sprint = terms.findIndex((term) => term.trim() === 'Sprint');
        expect(terms.slice(sprint, sprint + 3).map((term) => term.trim())).toEqual([
          'Sprint',
          'Environment',
          'Release',
        ]);
        await where.focus();
        const card = page.getByRole('tooltip');
        await expect(card.locator('.head')).toHaveText(/^On staging since /);
        await expect(card.locator('li').nth(2)).toContainText('production');
        await expect(card.locator('li').nth(2)).toContainText('next');
        await expect(card.locator('.open')).toHaveText('#133 open, not merged, waiting for Tom R.');
        await checkAccessibility(page, `the Details rows and the hover card at ${viewport.width}`);
        await shot(page, '1-issue-details-card', colorScheme);
        await page.keyboard.press('Escape');
        await expect(card).toHaveCount(0);

        // 2. The sidebar's Releases row (a delivery project with two environments) opens Releases: Next release with Cut release in the accent, On dev, Every release; no counts.
        if (viewport.width < 640) await page.goto(`/projects/${key}/releases`);
        else await page.getByRole('link', { name: 'Releases', exact: true }).click();
        await expect(page.getByRole('heading', { level: 1, name: 'Releases' })).toBeVisible();
        await expect(page.getByRole('heading', { level: 2 })).toHaveText([
          'Next release',
          'On dev',
          'Every release',
        ]);
        await expect(page.getByText('On staging, not on production')).toBeVisible();
        await expect(page.getByText('Nothing waits. Staging has all of dev.')).toBeVisible();
        await expect(page.locator('.release')).toHaveText([
          /2\.3\.1\s*Proof-of-delivery photos wait for signal instead of failing\.\s*Shipped/,
        ]);
        const cut = page.getByRole('button', { name: 'Cut release' });
        await expect(cut).toHaveClass(/wl-btn--accent/);
        await checkAccessibility(page, `Releases at ${viewport.width}`);
        await shot(page, '3-releases', colorScheme);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);

        // 3. Cut release: the new release's page, and the toast names where it was cut from.
        await cut.click();
        await expect(page).toHaveURL(new RegExp(`/projects/${key}/releases/2\\.4$`));
        await expect(
          page.getByRole('status').filter({ hasText: 'Cut 2.4 from release/staging' }),
        ).toBeVisible();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('2.4');
        await expect(page.getByText('Open, ships to production')).toBeVisible();
        await shot(page, '4-release-just-cut', colorScheme);

        // 4. Draft from the issues: the description editor, the draft under the hinted first line, the caret in it; one line typed, saved with ⌘↵.
        await page.getByRole('button', { name: 'Draft from the issues' }).click();
        const text = page.getByRole('textbox', { name: 'Description' });
        await expect(text.locator('h3')).toHaveText(['New', 'Fixes']);
        await expect(text.locator('p').first()).toHaveAttribute(
          'data-placeholder',
          'One line on what it brings',
        );
        await expect(text).toBeFocused();
        await shot(page, '4-release-drafting', colorScheme);
        await page.keyboard.type('Depot tablets: the handover sheet prints.');
        await page.keyboard.press('ControlOrMeta+Enter');
        await expect(
          page.getByRole('status').filter({ hasText: 'Saved the description of 2.4' }),
        ).toBeVisible();
        expect(code.state.patched).toEqual([
          { version: 1, description: `Depot tablets: the handover sheet prints.\n\n${code.draft}` },
        ]);
        await expect(page.locator('app-description-card app-markdown')).toContainText(
          'Depot tablets: the handover sheet prints.',
        );

        // 5. Copy as Markdown: the heading, then the description.
        await page.getByRole('button', { name: 'Copy as Markdown' }).click();
        await expect(
          page.getByRole('status').filter({ hasText: 'Copied 2.4 as Markdown' }),
        ).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
          `## Dispatch 2.4\n\nDepot tablets: the handover sheet prints.\n\n${code.draft.trim()}\n`,
        );
        await checkAccessibility(page, `the release page at ${viewport.width}`);
        await shot(page, '4-release-saved', colorScheme);
        await page.goto(`/projects/${key}/releases`);
        await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(
          /^Next release\s2\.4\s·\sopen$/,
        );
        await shot(page, '3-releases-after-cut', colorScheme);
        if (viewport.width < 640) await noSideScroll(page, viewport.width);
      } finally {
        if (key) await archive(page, key);
        await context.close();
      }
    });

/* ===== Part 2: the real API (lane API's delivery 3 on the stack) ===== */

/** Posts one GitHub event to the stack's webhook, signed as GitHub signs it. */
async function deliver(page: Page, appId: number, event: string, body: object): Promise<void> {
  const raw = JSON.stringify(body);
  const answer = await page.request.post('/api/v1/code/github/webhook', {
    data: raw,
    headers: {
      'content-type': 'application/json',
      'x-github-event': event,
      'x-github-delivery': randomUUID(),
      'x-github-hook-installation-target-id': String(appId),
      'x-hub-signature-256': `sha256=${createHmac('sha256', SECRET).update(raw).digest('hex')}`,
    },
  });
  expect(answer.ok(), `${event} answered ${answer.status()}`).toBe(true);
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const)
  test(`environments in Settings, pushes that land, a cut and a shipped release, at ${viewport.width}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const page = await context.newPage();
    let key = '';
    try {
      await signIn(page);
      const seeded = await seed(page, ['Signature pad draws off-centre on small tablets']);
      key = seeded.key;
      const issue = seeded.issues[0]!;
      const probe = await page.request.get(`/api/v1/projects/${key}/releases`);
      // Only an absent route skips: any other refusal is a failure of delivery 3 to show.
      test.skip(probe.status() === 404, 'needs lane API’s delivery 3 on the stack');
      expect(probe.ok()).toBe(true);

      // 1. A connection through the dev route, dispatch-web ticked, three environments added in Settings.
      const appId = 500_000 + Math.floor(Math.random() * 100_000);
      const installation = appId + 1;
      await post(page, '/dev/code/connection', {
        appId,
        webhookSecret: SECRET,
        account: 'dispatch-team',
        installationId: installation,
        repositories: [{ id: WEB.id, fullName: WEB.full_name, defaultBranch: 'main' }],
      });
      await page.goto(`/projects/${key}/settings/code`);
      const tick = page.getByRole('checkbox', { name: /^dispatch-web / });
      const ticked = page.waitForResponse((r) => r.url().endsWith('/code/repositories'));
      await tick.check();
      expect((await ticked).ok()).toBe(true);
      const add = page.locator('app-code-environments form.add');
      for (const [name, branch] of [
        ['dev', 'main'],
        ['staging', 'release/*'],
        ['production', 'production'],
      ] as const) {
        await add.getByRole('textbox', { name: 'Name' }).fill(name);
        await add.getByRole('textbox', { name: 'Branch or pattern' }).fill(branch);
        const added = page.waitForResponse(
          (r) =>
            r.url().endsWith(`/projects/${key}/environments`) && r.request().method() === 'POST',
        );
        await add.getByRole('button', { name: 'Add', exact: true }).click();
        expect((await added).ok()).toBe(true);
      }
      await expect(page.locator('app-code-environments .env b')).toHaveText([
        'dev',
        'staging',
        'production',
      ]);
      await checkAccessibility(page, `Settings' environments at ${viewport.width}`);
      if (viewport.width < 640) await noSideScroll(page, viewport.width);

      // 2. Pushes: the issue's commit lands on main (dev), then release/staging is created at it (staging).
      const repository = {
        ...WEB,
        owner: { login: 'dispatch-team' },
        default_branch: 'main',
        html_url: `https://github.com/${WEB.full_name}`,
        pushed_at: Math.floor(Date.now() / 1000),
      };
      const one = sha('4e1a9c2');
      const push = (ref: string, created: boolean, commits: object[]) =>
        deliver(page, appId, 'push', {
          ref: `refs/heads/${ref}`,
          before: created ? '0'.repeat(40) : sha('1111111'),
          after: one,
          created,
          deleted: false,
          forced: false,
          repository,
          pusher: { name: 'jan-s' },
          installation: { id: installation },
          commits,
        });
      await push('main', false, [
        {
          id: one,
          message: `Measure the pad from its own box (${issue})`,
          timestamp: new Date().toISOString(),
          url: `https://github.com/${WEB.full_name}/commit/${one}`,
          author: { name: 'Jan S.', email: 'jan@example.com', username: 'jan-s' },
        },
      ]);
      await push('release/staging', true, []);

      // 3. The issue's Details row says staging; Releases offers the cut; the cut opens 2.4.
      await page.goto(`/issues/${issue}`);
      if (viewport.width < 640) await page.getByRole('button', { name: 'Details' }).click();
      await expect(page.locator('app-details-rail app-where-card button')).toHaveText(
        /^staging\s·\s/,
      );
      await page.goto(`/projects/${key}/releases`);
      await expect(page.locator('section').first()).toContainText(issue);
      await page.getByRole('button', { name: 'Cut release' }).click();
      await expect(page).toHaveURL(/\/releases\/1\.0$/);
      await expect(
        page.getByRole('status').filter({ hasText: 'Cut 1.0 from release/staging' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Draft from the issues' }).click();
      const text = page.getByRole('textbox', { name: 'Description' });
      await expect(text.locator('h3')).toHaveText(['New']);
      await expect(text).toBeFocused();
      await page.keyboard.type('The pad sits under the pen.');
      await page.keyboard.press('ControlOrMeta+Enter');
      await expect(
        page.getByRole('status').filter({ hasText: 'Saved the description of 1.0' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Copy as Markdown' }).click();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
        /^## Dispatch 1\.0\n\nThe pad sits under the pen\.\n/,
      );

      // 4. A push to production carrying the cut's commit ships it.
      await push('production', true, []);
      await page.reload();
      await expect(page.getByText(/^Shipped /)).toBeVisible();
      await checkAccessibility(page, `a shipped release at ${viewport.width}`);
    } finally {
      if (key) await archive(page, key);
      await context.close();
    }
  });
