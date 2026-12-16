import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { WEBHOOK_SECRET, postWebhook, pushEvent } from '../github.js';
import { stampNow } from '../stamp.js';

// Release planning, delivery 2 (plan, "Delivery 2", Flows), against the real API: by Done, plan a later release, set an issue through the Details picker and the command menu, and Ship with "Move to 1.1"; by environments, a signed push makes a code suggestion, Keep and Move each with Undo, and Cut with "Take out of any release". Each at 1440 (light) and 390 (dark), axe in both themes on each screen, no sideways scroll at 390, no counts. Each test makes its own project (a key new on every run) and archives it at the end. Invented data: Dispatch's GitHub organisation dispatch-team, Anna K., Jan S.

const WEB = { id: 910_001, name: 'dispatch-web', full_name: 'dispatch-team/dispatch-web' };
const sha = (short: string) => short.padEnd(40, '0');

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

async function put(page: Page, path: string, data: object): Promise<void> {
  const answer = await page.request.put(`/api/v1${path}`, { data, headers: origin(page) });
  expect(answer.ok(), `${path} answered ${answer.status()}`).toBe(true);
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
  const key = `R${stampNow().toString(36).toUpperCase().slice(-7)}`;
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

/** At 390: nothing scrolls sideways, and every button and link is a 24 px target. Everywhere: no count beside the share bar's percentages. */
async function measure(page: Page, width: number): Promise<void> {
  if (width < 640) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main button, main a')]
        .filter((one) => one.offsetParent !== null)
        .map((one) => [one.textContent?.trim(), one.getBoundingClientRect()] as const)
        .filter(([, box]) => Math.min(box.width, box.height) < 24 && box.width > 0)
        .map(([words]) => words),
    );
    expect(small).toEqual([]);
  }
  expect(await page.locator('main').innerText()).not.toMatch(/\b\d+ (issues?|done|planned|left)\b/);
}

const toast = (page: Page, words: string | RegExp) =>
  page.getByRole('status').filter({ hasText: words });

/** The issue's Done through the real transition (the software template moves anywhere, Done asks for no resolution). */
async function finish(page: Page, key: string, issue: string): Promise<void> {
  const project = (await (await page.request.get(`/api/v1/projects/${key}`)).json()) as {
    statuses: { id: string; name: string }[];
  };
  const done = project.statuses.find((status) => status.name === 'Done')!.id;
  const { version } = (await (await page.request.get(`/api/v1/issues/${issue}`)).json()) as {
    version: number;
  };
  await post(page, `/issues/${issue}/transition`, { version, toStatusId: done });
}

/* ===== By Done: plan, set, Ship with Move ===== */

for (const [viewport, colorScheme] of [
  [{ width: 1440, height: 900 }, 'light'],
  [{ width: 390, height: 844 }, 'dark'],
] as const)
  test(`by Done: plan a later release, set issues by the picker and the command menu, Ship with Move, ${colorScheme} at ${viewport.width}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport, colorScheme });
    const page = await context.newPage();
    let key = '';
    try {
      await signIn(page);
      const seeded = await seed(page, [
        'Label printer queue',
        'Driver app drops the last stop after a call',
        'Print the day’s route sheet',
        'Odometer photo upload retries on a slow network',
      ]);
      key = seeded.key;
      const [done, planned, later, free] = seeded.issues as [string, string, string, string];
      await finish(page, key, done);

      // 1. Releases from the sidebar (the page at 390): the next release 1.0 as one card with Ship 1.0 in the accent and the share bar; nothing planned after it.
      await page.goto(`/projects/${key}/issues`);
      if (viewport.width < 640) await page.goto(`/projects/${key}/releases`);
      else await page.getByRole('link', { name: 'Releases', exact: true }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Releases' })).toBeVisible();
      const next = page.locator('.next');
      await expect(next.locator('.name')).toHaveText('1.0');
      await expect(next.getByRole('img')).toHaveAttribute(
        'aria-label',
        '100% done, 0% in progress',
      );
      await expect(next.getByRole('button', { name: 'Ship 1.0' })).toHaveClass(/wl-btn--accent/);
      await expect(page.getByText('Nothing planned after the next release.')).toBeVisible();

      // 2. Plan a later release: the name by the rule, "Planned 1.1." with no Undo.
      await page.getByRole('button', { name: 'Plan a later release' }).click();
      await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('1.1');
      await page.getByRole('button', { name: 'Plan 1.1' }).click();
      await expect(toast(page, 'Planned 1.1.')).toBeVisible();
      await expect(toast(page, 'Planned 1.1.').getByRole('button', { name: 'Undo' })).toHaveCount(
        0,
      );
      await expect(page.locator('.side .release .name')).toHaveText(['1.1']);
      await expect(page.locator('.side .release')).toContainText('No issues yet');
      await checkAccessibility(page, `Releases by Done at ${viewport.width}`);
      await shot(page, 'flow-releases-by-done', colorScheme);
      await measure(page, viewport.width);

      // 3. The issue's Release row: a picker of the planned releases; 1.0 chosen, said in a toast with Undo.
      await page.goto(`/issues/${planned}`);
      if (viewport.width < 640)
        await page.getByRole('button', { name: 'Details', exact: true }).click();
      await page.getByRole('button', { name: /^Release:/ }).click();
      await expect(page.getByRole('option')).toHaveText([
        /^1\.0\s+next/,
        /^1\.1/,
        /^None\s+joins the next release when Done/,
      ]);
      await page.getByRole('option', { name: /^1\.0/ }).click();
      await expect(toast(page, `${planned} is in 1.0 now.`)).toBeVisible();
      await checkAccessibility(page, `the Release picker at ${viewport.width}`);

      // 4. The command menu on another issue: "Add … to a release…", its step "Pick a release".
      await page.goto(`/issues/${later}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Print the day’s route sheet',
      );
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press('ControlOrMeta+k');
      const menu = page.getByRole('dialog', { name: 'Search or jump to' });
      await menu.getByRole('combobox').fill('to a release');
      await menu.getByRole('option', { name: new RegExp(`^Add ${later} to a release`) }).click();
      await expect(menu.getByRole('combobox', { name: /Pick a release/ })).toBeVisible();
      await menu.getByRole('option', { name: /^1\.1/ }).click();
      await expect(toast(page, `Added ${later} to 1.1.`)).toBeVisible();

      // 5. The release page: grouped Not started and Done, each row with how it came in; Ship 1.0 asks where the unfinished issue goes, Move to 1.1 chosen, Cancel focused.
      await page.goto(`/projects/${key}/releases/1.0`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('1.0');
      const issues = page.locator('app-release-issues');
      await expect(issues.locator('.sub')).toHaveText(['Not started', 'Done']);
      await expect(issues.locator('.how')).toHaveText(['planned', /^joined when Done/]);
      await checkAccessibility(page, `the release page by Done at ${viewport.width}`);
      await shot(page, 'flow-release-by-done', colorScheme);
      await measure(page, viewport.width);
      await page.getByRole('button', { name: 'Ship 1.0' }).click();
      const dialog = page.getByRole('dialog', { name: 'Ship 1.0?' });
      await expect(dialog).toContainText(
        '1.0 ships now, with every Done issue in it. These issues are not Done:',
      );
      await expect(dialog.locator('li app-issue-key')).toHaveText([planned]);
      await expect(dialog.getByRole('radio', { name: /^Move to 1\.1/ })).toBeChecked();
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
      await checkAccessibility(page, `the Ship dialog at ${viewport.width}`);
      await shot(page, 'flow-ship-dialog', colorScheme);
      await dialog.getByRole('button', { name: 'Ship 1.0' }).click();
      await expect(toast(page, 'Shipped 1.0. 1.1 is the next release now.')).toBeVisible();
      await expect(page.locator('.bar .state')).toHaveText(/^Shipped /);
      // Its button gone, focus is on the page's heading, not the body.
      await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

      // 6. 1.1 holds the moved issue ("moved from 1.0 at its ship") and the planned one; Releases says 1.1 is next and 1.0 shipped.
      await page.goto(`/projects/${key}/releases/1.1`);
      await expect(page.locator('app-release-issues .row')).toHaveText([
        new RegExp(`${planned}.*moved from 1\\.0 at its ship`),
        new RegExp(`${later}.*planned`),
      ]);
      // 7. The adder on 1.1: it takes focus, finds an issue by its title and says where it is; the row joins with a toast.
      await page.getByRole('button', { name: 'Add issues' }).click();
      const find = page.getByRole('combobox', { name: 'Find an issue by key or title' });
      await expect(find).toBeFocused();
      await find.fill('Odometer');
      const option = page.getByRole('option', { name: /Odometer photo upload/ });
      await expect(option).toContainText('in no release');
      await checkAccessibility(page, `the adder at ${viewport.width}`);
      await shot(page, 'flow-adder', colorScheme);
      await option.click();
      await expect(toast(page, `Added ${free} to 1.1.`)).toBeVisible();
      await expect(page.locator('app-release-issues .row').filter({ hasText: free })).toBeVisible();
      // Escape closes the adder, and focus is back on Add issues.
      await find.press('Escape');
      await expect(find).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Add issues' })).toBeFocused();

      // 8. Name in place: Enter keeps it, the page follows to the new address, focus back on the value.
      await page.locator('.rail .value-btn[data-field="name"]').click();
      const name = page.getByRole('textbox', { name: 'Name', exact: true });
      await expect(name).toBeFocused();
      await name.fill('1.5');
      await name.press('Enter');
      await expect(page).toHaveURL(new RegExp(`/projects/${key}/releases/1\\.5$`));
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('1.5');
      await expect(page.locator('.rail .value-btn[data-field="name"]')).toBeFocused();

      await page.goto(`/projects/${key}/releases`);
      await expect(page.locator('.next .name')).toHaveText('1.5');
      await expect(page.locator('.shipped')).toHaveText([/^1\.0\s*No description yet\s*Shipped/]);
      await measure(page, viewport.width);
    } finally {
      if (key) await archive(page, key);
      await context.close();
    }
  });

/* ===== By environments: a suggestion from a signed push, Keep and Move with Undo, Cut with Take out ===== */

for (const [viewport, colorScheme] of [
  [{ width: 1440, height: 900 }, 'light'],
  [{ width: 390, height: 844 }, 'dark'],
] as const)
  test(`by environments: the code suggests, Keep and Move with Undo, Cut with Take out, ${colorScheme} at ${viewport.width}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport, colorScheme });
    const page = await context.newPage();
    let key = '';
    try {
      await signIn(page);
      const seeded = await seed(page, [
        'Show a driver’s breaks on the route',
        'Pin a note for the driver to a stop',
        'Print the day’s route sheet from the console',
      ]);
      key = seeded.key;
      const [moved, left, printed] = seeded.issues as [string, string, string];
      // Done while the project releases by Done: the next release takes it by fact.
      await finish(page, key, printed);

      // 1. A connection through the dev route, dispatch-web ticked, three environments added in Settings. The second asks first, naming the Done issue whose code is not on dev; Cancel adds nothing.
      const appId = 500_000 + Math.floor(Math.random() * 100_000);
      const installation = appId + 1;
      await post(page, '/dev/code/connection', {
        appId,
        webhookSecret: WEBHOOK_SECRET,
        account: 'dispatch-team',
        installationId: installation,
        repositories: [{ id: WEB.id, fullName: WEB.full_name }],
      });
      await page.goto(`/projects/${key}/settings/code`);
      const ticked = page.waitForResponse((r) => r.url().endsWith('/code/repositories'));
      await page.getByRole('checkbox', { name: 'dispatch-web', exact: true }).check();
      await page
        .getByRole('region', { name: 'Unsaved changes' })
        .getByRole('button', { name: 'Save' })
        .click();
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
        if (name === 'staging') {
          const ask = page.getByRole('dialog', { name: 'Add staging?' });
          await expect(ask).toContainText(
            'Dispatch then releases by environments. A release is cut from dev and ships when staging gets it.',
          );
          await expect(ask.locator('li app-issue-key')).toHaveText([printed]);
          await expect(ask.getByRole('link', { name: 'Open 1.0' })).toBeVisible();
          await expect(ask.getByRole('button', { name: 'Cancel' })).toBeFocused();
          await checkAccessibility(page, `Add staging? at ${viewport.width}`);
          await shot(page, 'flow-second-environment', colorScheme);
          await ask.getByRole('button', { name: 'Cancel' }).click();
          await expect(ask).toHaveCount(0);
          await expect(page.locator('app-code-environments .env')).toHaveCount(1);
          await add.getByRole('button', { name: 'Add', exact: true }).click();
          await ask.getByRole('button', { name: 'Add staging' }).click();
          await expect(
            toast(page, 'Added staging. Dispatch releases by environments now.'),
          ).toBeVisible();
        }
        expect((await added).ok()).toBe(true);
      }
      await expect(page.locator('app-code-environments .env')).toHaveCount(3);

      // 2. The plan: 1.1 planned after 1.0; one issue in 1.1, the other in 1.0.
      await post(page, `/projects/${key}/releases`, { name: '1.1' });
      await put(page, `/projects/${key}/release-issues`, { release: '1.1', keys: [moved] });
      await put(page, `/projects/${key}/release-issues`, { release: 'next', keys: [left] });

      // 3. Signed pushes: a branch naming the issue, its commit on main and a later one, then release/staging created at main's head. Each run its own commits: a sha is one commit, whatever project hears it.
      const repo = { id: WEB.id, fullName: WEB.full_name };
      const hex = stampNow().toString(16).slice(-7);
      const one = sha(hex);
      const push = (ref: string, created: boolean, message: string | null, at = one) =>
        postWebhook(
          page.request,
          'push',
          {
            ...(pushEvent(
              repo,
              ref,
              message === null
                ? []
                : [{ sha: at, message, author: { name: 'Jan S.', username: 'jan-s' } }],
              installation,
              { created, after: at },
            ) as Record<string, unknown>),
          },
          appId,
        );
      await push(
        `feature/${moved.toLowerCase()}-driver-breaks`,
        true,
        `Show the breaks (${moved})`,
      );
      await push('main', false, `Show the breaks (${moved})`);
      await push('main', false, 'Tidy the stop list', sha(`${hex}1`));
      await push('release/staging', true, null, sha(`${hex}1`));

      // 4. 1.0's page: "Suggested by the code", the plan standing; the sentence and how wilco matched it.
      await page.goto(`/projects/${key}/releases/1.0`);
      const suggestions = page.locator('section[aria-labelledby="release-suggestions"]');
      await expect(
        suggestions.getByRole('heading', { name: 'Suggested by the code' }),
      ).toBeVisible();
      const entry = suggestions.locator('app-release-suggestion').filter({ hasText: moved });
      await expect(entry.locator('.say')).toHaveText(/^Planned for 1\.1/);
      // Staging got the code by a cut from main's later head: the commit that matched on dev, not the head "promoted".
      await expect(entry.getByRole('list', { name: 'How wilco matched it' })).toContainText(
        `${hex} commit on dev, now on staging: a commit of that branch`,
      );
      await checkAccessibility(page, `a suggestion at ${viewport.width}`);
      await shot(page, 'flow-suggestion', colorScheme);
      await measure(page, viewport.width);

      // 5. Keep, then its Undo: the suggestion asks again.
      await entry.getByRole('button', { name: 'Keep in 1.1' }).click();
      const kept = toast(page, `${moved} stays in 1.1. This code will not ask again.`);
      await expect(kept).toBeVisible();
      await expect(entry).toHaveCount(0);
      await kept.getByRole('button', { name: 'Undo' }).click();
      await expect(toast(page, 'Put back as it was.')).toBeVisible();
      await expect(entry.getByRole('button', { name: 'Move to 1.0' })).toBeVisible();

      // 6. Move, then its Undo (back in 1.1, the suggestion waiting), then Move for good.
      await entry.getByRole('button', { name: 'Move to 1.0' }).click();
      const movedToast = toast(page, `Moved ${moved} to 1.0.`);
      await expect(movedToast).toBeVisible();
      await expect(
        page.locator('app-release-issues .row').filter({ hasText: moved }),
      ).toContainText('moved from 1.1 by you');
      await movedToast.getByRole('button', { name: 'Undo' }).click();
      await expect(toast(page, 'Put back as it was.')).toBeVisible();
      await expect(entry.getByRole('button', { name: 'Move to 1.0' })).toBeVisible();
      await entry.getByRole('button', { name: 'Move to 1.0' }).click();
      await expect(toast(page, `Moved ${moved} to 1.0.`)).toBeVisible();
      await expect(suggestions).toHaveCount(0);

      // 7. Cut 1.0: the planned issue not on staging is listed; "Take out of any release"; the release is open.
      // Escape gives focus back to Cut 1.0, which never went busy, so Enter at once opens it again.
      const cut = page.getByRole('button', { name: 'Cut 1.0' });
      await cut.click();
      const dialog = page.getByRole('dialog', { name: 'Cut 1.0?' });
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
      await expect(cut).not.toHaveAttribute('aria-busy', 'true');
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(cut).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(dialog.locator('li app-issue-key')).toHaveText([left]);
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
      await dialog.getByRole('radio', { name: /^Take out of any release/ }).check();
      await checkAccessibility(page, `the Cut dialog at ${viewport.width}`);
      await shot(page, 'flow-cut-dialog', colorScheme);
      await dialog.getByRole('button', { name: 'Cut 1.0' }).click();
      await expect(toast(page, 'Cut 1.0. It ships when it reaches production.')).toBeVisible();
      await expect(page.locator('.bar .state.open')).toHaveText('Open, ships to production');
      await expect(page.locator('app-release-issues .row')).toHaveText([new RegExp(moved)]);
      await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
      await shot(page, 'flow-release-open', colorScheme);

      // A commit on main naming the issue taken out: it waits On dev, its time a hover card's word.
      await push('main', false, `Pin the note (${left})`, sha(`${hex}2`));

      // 8. Releases: 1.1 next, "Cut 1.1 once 1.0 has shipped" in place of the button; On dev.
      await page.goto(`/projects/${key}/releases`);
      await expect(page.locator('.next .name')).toHaveText('1.1');
      await expect(page.locator('.next .wait')).toHaveText('Cut 1.1 once 1.0 has shipped');
      await expect(page.locator('.note.every')).toContainText(
        'Dispatch releases by environments: cut from staging, shipped when production gets it.',
      );
      await expect(
        page
          .locator('section')
          .filter({ has: page.getByRole('heading', { name: 'On dev' }) })
          .locator('.row')
          .filter({ hasText: left }),
      ).toBeVisible();
      await checkAccessibility(page, `Releases by environments at ${viewport.width}`);
      await shot(page, 'flow-releases-open', colorScheme);
      await measure(page, viewport.width);
    } finally {
      if (key) await archive(page, key);
      await context.close();
    }
  });
