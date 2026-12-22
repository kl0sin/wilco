import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { seedConnection } from '../github.js';
import { stampNow } from '../stamp.js';

// Settings › Code and environments while a project has nothing set up (design 2026-12-19-wilco-code-settings-setup): the two steps and the example, no aside; Connect GitHub keeps the project and goes to Organisation › GitHub; back from GitHub (the connection seeded through the dev route), Organisation › GitHub's Next takes the focus and leads back to step 2's title; a tick, Save, and the page as built, its save bar saying what now happens, with the focus. At 1440 light and 390 dark, axe on each screen, no sideways scroll at 390. Its own project (a key new on every run), archived at the end. Invented data: Dispatch's GitHub organisation dispatch-team, Anna K.

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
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

/** GitHub as nobody connected it yet: answered here, so other flows' connection on the stack does not matter (the rules flow's way). */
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

for (const [viewport, colorScheme] of [
  [{ width: 1440, height: 900 }, 'light'],
  [{ width: 390, height: 844 }, 'dark'],
] as const)
  test(`a project with nothing set up: the steps, the way back from GitHub, the first Save, ${colorScheme} at ${viewport.width}`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport, colorScheme });
    const page = await context.newPage();
    const key = `S${stampNow().toString(36).toUpperCase().slice(-7)}`;
    try {
      await signIn(page);
      const made = await page.request.post('/api/v1/projects', {
        data: { key, name: 'Dispatch', template: 'software' },
        headers: origin(page),
      });
      expect(made.ok()).toBe(true);

      // 1. Not connected: two steps, Connect GitHub current, the example beside them, no aside.
      await notConnected(page);
      await page.goto(`/projects/${key}/settings/code`);
      await expect(
        page.getByText('Two steps. From then on, issues show the code that names them.'),
      ).toBeVisible();
      const steps = page.locator('app-code-settings .steps > li');
      await expect(steps.locator('.body > b')).toHaveText([
        'Connect GitHub',
        'Pick Dispatch’s repositories',
      ]);
      await expect(steps.first()).toHaveAttribute('aria-current', 'step');
      await expect(page.getByRole('heading', { name: 'On an issue' })).toBeVisible();
      await expect(
        page.getByRole('img', { name: /^An example of an issue’s code: pull request #128/ }),
      ).toBeVisible();
      await expect(page.getByRole('heading', { name: 'What this changes' })).toHaveCount(0);
      await expect(page.locator('app-code-environments, app-code-rules')).toHaveCount(0);
      // The example follows the prefix as it is typed.
      await page.getByRole('textbox', { name: 'Branch prefix' }).fill('fix/');
      await expect(page.locator('app-code-example .pr .mono').first()).toHaveText(
        `fix/${key.toLowerCase()}-221-signature-pad-draws-off-centre`,
      );
      await page.getByRole('textbox', { name: 'Branch prefix' }).fill('feature/');
      await axe(page, `Code and environments, the steps, not connected, at ${viewport.width}`);
      if (viewport.width < 640) await noSideScroll(page, viewport.width);

      // 2. Connect GitHub keeps the project for the way back and opens Organisation › GitHub.
      await page.getByRole('link', { name: 'Connect GitHub', exact: true }).click();
      await expect(page).toHaveURL(/\/settings\/github$/);
      expect(await page.evaluate(() => sessionStorage.getItem('wilco.code.back'))).toContain(
        `"${key}"`,
      );
      await page.unrouteAll({ behavior: 'ignoreErrors' });

      // 3. Back from GitHub, installed: Next takes the focus, once.
      await seedConnection(page.request, new URL(page.url()).origin);
      await page.goto('/settings/github');
      const next = page.getByRole('link', { name: 'Next: pick Dispatch’s repositories' });
      await expect(next).toBeFocused();
      expect(await page.evaluate(() => sessionStorage.getItem('wilco.code.back'))).toBeNull();
      await axe(page, `Organisation › GitHub with Next at ${viewport.width}`);
      if (viewport.width < 640) await noSideScroll(page, viewport.width);
      await next.click();

      // 4. Back on the tab: step 1 done, the focus on step 2's title, the ticks and the save bar in it.
      await expect(page).toHaveURL(new RegExp(`/projects/${key}/settings/code$`));
      await expect(page.locator('#settings-code-step-2')).toBeFocused();
      await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step');
      await expect(steps.first()).toContainText('Connected on dispatch-team.');
      const tick = page.getByRole('checkbox', { name: 'dispatch-web', exact: true });
      await tick.check();
      const bar = page.getByRole('region', { name: 'Unsaved changes' });
      await expect(bar).toBeVisible();
      await axe(page, `Code and environments, step 2 with a tick, at ${viewport.width}`);
      if (viewport.width < 640) await noSideScroll(page, viewport.width);
      const saved = page.waitForResponse(
        (r) =>
          r.url().endsWith(`/projects/${key}/code/repositories`) && r.request().method() === 'PUT',
      );
      await bar.getByRole('button', { name: 'Save' }).click();
      expect((await saved).ok()).toBe(true);

      // 5. The page as built: the GitHub card in the steps' place, Environments and Rules, What this changes; the bar says what now happens, with the focus.
      const words = page.getByText(
        'Saved. From now on, branches, pull requests and commits that name a Dispatch issue show on it.',
      );
      await expect(words).toBeFocused();
      await expect(page.locator('app-code-settings .steps')).toHaveCount(0);
      await expect(page.locator('app-code-settings .repos li')).toHaveText([
        /^dispatch-web\s+Branches and pull requests( · Also used by .+)?$/,
      ]);
      await expect(page.getByRole('heading', { name: 'Environments' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Rules', exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'What this changes' })).toBeVisible();
      await axe(page, `Code and environments after the first Save at ${viewport.width}`);
      if (viewport.width < 640) await noSideScroll(page, viewport.width);
    } finally {
      await archive(page, key);
      await context.close();
    }
  });
