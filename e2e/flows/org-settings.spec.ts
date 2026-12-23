import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// The flows share one database during a run, and the organisation's zone counts every project's days: this flow puts the name and the zone back as it found them, in its finally too.
const run = stampNow().toString(36);
const PIOTR = { email: `piotr.org.${run}@example.com`, name: `Piotr ${run}` };

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

interface Organisation {
  name: string;
  timeZone: string;
  version: number;
}

test('organisation settings: an Owner renames it and moves its days to another zone after reading what changes, and sees the running wilco; a Member reads them and is told no version', async ({
  page,
  browser,
}) => {
  await signIn(page, 'anna@example.com', 'Anna K.');
  const origin = new URL(page.url()).origin;
  const before = (await (await page.request.get('/api/v1/organisation')).json()) as Organisation;
  // The organisation's day is every project's (sprints, "today", "a week ago"), and other flows run beside this one: so the days move to a zone whose day is the stack's (a new database has no zone: UTC). Reykjavik keeps UTC all year, so no other flow's day moves.
  expect(before.timeZone).toBe('UTC');
  const zone = 'Atlantic/Reykjavik';
  const city = 'Reykjavik';
  try {
    // From the sidebar's Workspace group: Organisation, General first.
    await page
      .getByRole('navigation', { name: 'Workspace' })
      .getByRole('link', { name: 'Organisation' })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Organisation settings' }),
    ).toBeVisible();
    const sections = page.getByRole('navigation', { name: 'Organisation settings' });
    await expect(sections.getByRole('link', { name: 'General' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('heading', { level: 2, name: 'General' })).toBeVisible();
    const name = page.getByLabel('Name', { exact: true });
    await expect(name).toHaveValue(before.name);
    // Under General, the running wilco (update notice design): the stack runs a development build, so no release is offered and the sidebar has no update line.
    await expect(page.getByRole('heading', { level: 2, name: 'wilco version' })).toBeVisible();
    await expect(page.getByText('This is a development build of wilco.')).toBeVisible();
    await expect(page.getByRole('link', { name: /^wilco .* is out$/ })).toHaveCount(0);
    await checkAccessibility(page, 'the organisation’s settings');

    // The zone, found by its city in the picker; what it does to the days is said before saving.
    const picker = page.getByRole('button', { name: /^Time zone/ });
    await picker.click();
    await expect(
      page.getByRole('searchbox', { name: 'Find a city, a region or an offset' }),
    ).toBeFocused();
    await page.keyboard.type(city.toLowerCase());
    await expect(page.getByRole('option').first()).toContainText(city);
    await checkAccessibility(page, 'the time zone picker');
    await page.keyboard.press('Enter');
    await expect(picker).toBeFocused();
    await expect(picker).toContainText(city);
    await expect(page.getByRole('heading', { level: 3, name: 'Before you save' })).toBeVisible();
    await expect(page.getByText(`Days will end at midnight in ${city}`)).toBeVisible();

    // Leaving with the change unsaved asks first; staying keeps it.
    await page.getByRole('link', { name: 'Custom fields' }).click();
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await leave.getByRole('button', { name: 'Stay' }).click();
    await expect(picker).toContainText(city);

    await name.fill(`Depot crew ${run}`);
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' && response.url().endsWith('/api/v1/organisation'),
    );
    await page
      .getByRole('region', { name: 'Unsaved changes' })
      .getByRole('button', { name: 'Save' })
      .click();
    expect((await saved).ok()).toBe(true);
    await expect(page.getByRole('region', { name: 'Changes saved' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Before you save' })).toHaveCount(0);

    // Custom fields is a section of the same page now.
    await sections.getByRole('link', { name: 'Custom fields' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Custom fields' })).toBeVisible();
    await expect(page).toHaveURL(/\/settings\/fields$/);

    // A Member reads the name and the zone, with no section links and nothing to change.
    const other = await browser.newContext();
    const piotr = await other.newPage();
    // A Member is never told about versions, and the web never asks for one.
    const versionAsks: string[] = [];
    piotr.on('request', (request) => {
      if (request.url().endsWith('/api/v1/organisation/version')) versionAsks.push(request.url());
    });
    await signIn(piotr, PIOTR.email, PIOTR.name);
    await piotr.goto('/settings');
    await expect(piotr.getByText('Only an Owner can change the name and time zone.')).toBeVisible();
    await expect(piotr.getByRole('navigation', { name: 'Organisation settings' })).toHaveCount(0);
    await expect(piotr.getByRole('definition').first()).toHaveText(`Depot crew ${run}`);
    await expect(piotr.getByRole('definition').nth(1)).toContainText(`${city}, `);
    await expect(piotr.getByRole('textbox')).toHaveCount(0);
    await expect(piotr.getByRole('heading', { name: 'wilco version' })).toHaveCount(0);
    expect(versionAsks).toEqual([]);
    await checkAccessibility(piotr, 'the organisation’s settings for a Member');

    // At 390 px: one column, no sideways scroll.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/settings');
    await expect(page.getByLabel('Name', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await checkAccessibility(page, 'the organisation’s settings at 390 px');
    await other.close();
  } finally {
    const now = (await (await page.request.get('/api/v1/organisation')).json()) as Organisation;
    await page.request.patch('/api/v1/organisation', {
      data: { name: before.name, timeZone: before.timeZone, version: now.version },
      headers: { origin },
    });
  }
});

// Organisation › GitHub's health (code rules design, "As built": the screen as option B of next-020, set 1). The stack cannot reach GitHub and the development seed stores no key GitHub would take, so the connection and its health are GitHub's answers as the API passes them on, routed per state. Times are counted back from now, so "Today, …" holds whenever the flow runs. Invented data: dispatch-team, its App wilco-dispatch.
type Delivery = {
  id: string;
  guid: string;
  deliveredAt: string;
  event: string;
  action: string | null;
  statusCode: number;
  status: string;
  redelivery: boolean;
  ok: boolean;
};
const REDELIVER =
  'https://github.com/organizations/dispatch-team/settings/apps/wilco-dispatch/advanced';
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const delivery = (n: number, minutes: number, more: Partial<Delivery> = {}): Delivery => ({
  id: String(93847560000 + n),
  guid: `0b6d2c10-d1a5-11ee-8000-${String(n).padStart(12, '0')}`,
  deliveredAt: ago(minutes),
  event: 'push',
  action: null,
  statusCode: 200,
  status: 'OK',
  redelivery: false,
  ok: true,
  ...more,
});
const failed = (n: number, minutes: number, more: Partial<Delivery> = {}) =>
  delivery(n, minutes, {
    event: 'pull_request',
    action: 'closed',
    statusCode: 502,
    status: 'Invalid HTTP Response: 502',
    ok: false,
    ...more,
  });
// Fourteen, newest first, one failed (with GitHub's longest kind of words, which must wrap at 390), one redelivered.
const fourteen = (withFailure: boolean): Delivery[] =>
  Array.from({ length: 14 }, (_, i) =>
    withFailure && i === 3
      ? failed(14 - i, 2 + i * 3, {
          status: 'We couldn’t deliver this payload: Couldn’t connect to server',
          statusCode: 0,
        })
      : delivery(14 - i, 2 + i * 3, {
          redelivery: i === 7,
          ...(i % 3 === 1 ? { event: 'pull_request', action: 'ready_for_review' } : {}),
        }),
  );
const HEALTH = {
  failed: () => {
    const deliveries = fourteen(true);
    return { state: 'ok', lastFailed: deliveries[3], deliveries };
  },
  ok: () => ({ state: 'ok', lastFailed: null, deliveries: fourteen(false) }),
  unreachable: () => ({ state: 'unreachable', lastFailed: null, deliveries: [] }),
  refused: () => ({ state: 'refused', lastFailed: null, deliveries: [] }),
  never: () => {
    const deliveries = [0, 1, 2].map((i) =>
      failed(3 - i, 30 + i * 60, {
        statusCode: 0,
        status: 'timed out',
        event: 'push',
        action: null,
      }),
    );
    return { state: 'ok', lastFailed: deliveries[0], deliveries };
  },
} as const;

async function routeGithub(page: Page, state: () => keyof typeof HEALTH): Promise<void> {
  const heard = () => (state() === 'never' ? null : ago(2));
  await page.route('**/api/v1/code/github', (route) =>
    route.fulfill({
      json: {
        connection: {
          state: 'installed',
          app: {
            slug: 'wilco-dispatch',
            installUrl: 'http://localhost/api/v1/code/github/install',
          },
          account: 'dispatch-team',
          accountType: 'Organization',
          startedBy: { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null },
          since: ago(60 * 24 * 3),
          lastHeardAt: heard(),
          manageUrl: 'https://github.com/organizations/dispatch-team/settings/installations/1',
        },
        repositories: [
          {
            id: '019aa0c0-0000-7000-8000-000000000001',
            fullName: 'dispatch-team/dispatch-api',
            url: 'https://github.com/dispatch-team/dispatch-api',
            usedBy: ['Dispatch'],
          },
          {
            id: '019aa0c0-0000-7000-8000-000000000002',
            fullName: 'dispatch-team/dispatch-web',
            url: 'https://github.com/dispatch-team/dispatch-web',
            usedBy: ['Dispatch', 'Depot floor'],
          },
        ],
      },
    }),
  );
  await page.route('**/api/v1/code/github/health', (route) =>
    route.fulfill({
      json: { ...HEALTH[state()](), lastHeardAt: heard(), redeliverUrl: REDELIVER },
    }),
  );
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const)
  test(`Organisation › GitHub: the connection's health and Recent deliveries in each state, light and dark, at ${viewport.width}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    try {
      await signIn(page, 'anna@example.com', 'Anna K.');
      let state: keyof typeof HEALTH = 'failed';
      await routeGithub(page, () => state);
      const open = async (next: keyof typeof HEALTH) => {
        state = next;
        await page.goto('/settings/github');
        await expect(
          page.getByRole('heading', { level: 3, name: 'Recent deliveries' }),
        ).toBeVisible();
      };
      const fact = (term: string) =>
        page.getByRole('term').filter({ hasText: term }).locator('xpath=following-sibling::dd');
      const table = page.getByRole('table', { name: 'Recent deliveries' });
      const rows = table.locator('tbody tr');

      // One failed: Last failed names it in words; the table shows the newest 10, then the rest on Show older deliveries.
      await open('failed');
      await expect(fact('Last heard')).toHaveText('2 minutes ago');
      await expect(fact('Last failed')).toContainText(
        'We couldn’t deliver this payload: Couldn’t connect to server',
      );
      await expect(rows).toHaveCount(10);
      await expect(rows.nth(3)).toContainText('pull_request closed');
      await expect(
        table.getByRole('link', { name: 'Find delivery 93847560014 on GitHub' }),
      ).toHaveAttribute('href', REDELIVER);
      // Redeliver is GitHub's: a link there, never a button here.
      await expect(page.getByRole('link', { name: 'Recent deliveries on GitHub' })).toHaveAttribute(
        'href',
        REDELIVER,
      );
      await expect(page.getByRole('button', { name: /redeliver/i })).toHaveCount(0);
      if (viewport.width < 640) {
        // Each row two lines: when and what GitHub got on the first, the event and the delivery under them.
        const box = async (text: string) => (await rows.nth(0).getByText(text).boundingBox())!;
        expect((await box('push')).y).toBeGreaterThan((await box('200 OK')).y + 8);
      }
      await noSideScroll(page, viewport.width);
      await checkAccessibility(
        page,
        `Organisation › GitHub, a delivery failed, at ${viewport.width}`,
      );
      await page.getByRole('button', { name: 'Show older deliveries' }).click();
      await expect(rows).toHaveCount(14);
      await expect(rows.nth(10).getByRole('link')).toBeFocused();
      await expect(page.getByRole('button', { name: 'Show older deliveries' })).toHaveCount(0);

      // Healthy.
      await open('ok');
      await expect(fact('Last failed')).toHaveText('None recently');
      await expect(rows).toHaveCount(10);
      await checkAccessibility(page, `Organisation › GitHub, healthy, at ${viewport.width}`);

      // GitHub did not answer: one sentence and Try again, which reads again.
      await open('unreachable');
      await expect(fact('Last failed')).toHaveText('Not known now');
      await expect(page.getByText('GitHub did not answer,')).toBeVisible();
      await expect(table).toHaveCount(0);
      await noSideScroll(page, viewport.width);
      await checkAccessibility(
        page,
        `Organisation › GitHub, GitHub did not answer, at ${viewport.width}`,
      );
      state = 'ok';
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(rows).toHaveCount(10);
      // The button went with the answer: focus is on the deliveries' heading, not lost to the page.
      await expect(
        page.getByRole('heading', { level: 3, name: 'Recent deliveries' }),
      ).toBeFocused();

      // GitHub refused the App.
      await open('refused');
      await expect(page.getByText('GitHub refused wilco’s app,')).toBeVisible();
      await checkAccessibility(page, `Organisation › GitHub, GitHub refused, at ${viewport.width}`);

      // Never heard: every try timed out.
      await open('never');
      await expect(fact('Last heard')).toHaveText('Never');
      await expect(fact('Last failed')).toContainText('Timed out');
      await expect(rows).toHaveCount(3);
      await noSideScroll(page, viewport.width);
      await checkAccessibility(page, `Organisation › GitHub, never heard, at ${viewport.width}`);
    } finally {
      await context.close();
    }
  });

// Where the App is created (github-setup prototype, option 1, owner 2026-12-15): a required choice whose button names the target; created, the account and its kind with another account offered; connected, "Move to another GitHub account…" asking first. The connection is answered here, never made on GitHub.
for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const)
  test(`Organisation › GitHub: where the app is created, created on your own account, and moving it, light and dark, at ${viewport.width}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    try {
      await signIn(page, 'anna@example.com', 'Anna K.');
      await routeGithub(page, () => 'ok');
      // Anna created it: the page says "by you" (review m1).
      const anna = (
        (await (await page.request.get('/api/v1/me')).json()) as { user: { id: string } }
      ).user.id;
      let shape: 'none' | 'created' | 'installed' = 'none';
      const app = {
        slug: 'wilco-anna-k',
        installUrl: 'http://localhost/api/v1/code/github/install',
      };
      await page.route('**/api/v1/code/github', (route) =>
        shape === 'installed'
          ? route.fallback()
          : route.fulfill({
              json: {
                connection: {
                  state: shape,
                  app: shape === 'created' ? app : null,
                  account: shape === 'created' ? 'anna-k' : null,
                  accountType: shape === 'created' ? 'User' : null,
                  startedBy:
                    shape === 'created' ? { id: anna, name: 'Anna K.', image: null } : null,
                  since: shape === 'created' ? ago(5) : null,
                  lastHeardAt: null,
                  manageUrl: null,
                },
                repositories: [],
              },
            }),
      );
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        const at = `${colorScheme} at ${viewport.width}`;

        // Not connected: the organisation is chosen first; the button names it, and asks for its login first.
        shape = 'none';
        await page.goto('/settings/github');
        await expect(page.getByRole('radio', { name: 'A GitHub organisation' })).toBeChecked();
        const create = page.getByRole('link', { name: 'Create the app on the organisation' });
        await create.click();
        const login = page.getByRole('textbox', { name: 'Organisation’s GitHub login' });
        await expect(page.getByText('Type the organisation’s GitHub login.')).toBeVisible();
        await expect(login).toBeFocused();
        expect(new URL(page.url()).pathname).toBe('/settings/github');
        await login.fill('dispatch-team');
        await expect(
          page.getByRole('link', { name: 'Create the app on dispatch-team' }),
        ).toHaveAttribute('href', '/api/v1/code/github/connect?account=dispatch-team');
        await checkAccessibility(page, `Organisation › GitHub, the choice, ${at}`);
        await noSideScroll(page, viewport.width);
        await page.getByRole('radio', { name: 'My own GitHub account' }).check();
        await expect(
          page.getByRole('link', { name: 'Create the app on your account' }),
        ).toHaveAttribute('href', '/api/v1/code/github/connect');

        // Created on a person's own account: says so, and another account brings the choice back with what it replaces.
        shape = 'created';
        await page.goto('/settings/github');
        await expect(
          page.getByText('Created on anna-k by you, your own account. It installs only there.'),
        ).toBeVisible();
        await expect(page.getByRole('link', { name: 'Install it on GitHub' })).toBeVisible();
        await checkAccessibility(page, `Organisation › GitHub, created on your own account, ${at}`);
        await page.getByRole('button', { name: 'Create it on another account' }).click();
        await expect(page.getByText('This replaces the app on anna-k.')).toBeVisible();
        await expect(page.getByRole('radio', { name: 'A GitHub organisation' })).toBeFocused();
        await expect(page.getByRole('link', { name: 'Install it on GitHub' })).toHaveCount(0);
        await checkAccessibility(page, `Organisation › GitHub, another account, ${at}`);
        await noSideScroll(page, viewport.width);
        await page.getByRole('button', { name: 'Keep the app on anna-k' }).click();
        await expect(
          page.getByRole('button', { name: 'Create it on another account' }),
        ).toBeFocused();

        // Connected: Move to another GitHub account asks first, Cancel focused; then the choice, wilco staying on the old app meanwhile.
        shape = 'installed';
        await page.goto('/settings/github');
        await page.getByRole('button', { name: 'Move to another GitHub account…' }).click();
        const dialog = page.getByRole('dialog', { name: 'Move to another GitHub account?' });
        await expect(dialog).toContainText('It replaces the app on dispatch-team.');
        await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
        await checkAccessibility(page, `Organisation › GitHub, the move asked, ${at}`);
        await dialog.getByRole('button', { name: 'Choose the account' }).click();
        await expect(
          page.getByText('wilco stays on dispatch-team until GitHub creates the new app.'),
        ).toBeVisible();
        await expect(page.getByRole('radio', { name: 'A GitHub organisation' })).toBeFocused();
        await checkAccessibility(page, `Organisation › GitHub, moving, ${at}`);
        await noSideScroll(page, viewport.width);
      }
    } finally {
      await context.close();
    }
  });

async function noSideScroll(page: Page, width: number): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
}
