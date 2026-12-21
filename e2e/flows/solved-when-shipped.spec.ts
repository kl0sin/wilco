import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import {
  addCustomer,
  finishIssue,
  raiseRequest,
  serviceOn,
  signInCustomer,
  teamReply,
} from '../customers.js';
import { stampNow } from '../stamp.js';

// Solved when the fix ships (solved-when-shipped plan, Task 2.8): Jan moves a request to Done while the issue that blocks it waits in the next release; the portal says "Fixed, on its way" and the queue keeps it under "Fixed, not out yet" until Anna ships, and then the customer is told once. Each screen is read at 1440 and 390, in light and dark.
const run = stampNow().toString(36);
const KEY = `W${run.toUpperCase().slice(-7)}`;
const PRODUCT = `Route planner ${run}`;
const COMPANY = `Northwind ${run}`;
const LENA = { name: `Lena P. ${run}`, email: `lena.${run}@northwind.example` };
// A Member who moves the request (`jan` below): a stamped name never starts like a seeded person's.
const JAN = { name: `Mover ${run}`, email: `mover.${run}@example.com` };
const TITLE = 'Route export leaves out the last stop';
const BLOCKER = 'Route export drops the last row';
const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

async function call<T>(page: Page, method: 'get' | 'post' | 'put', path: string, data?: object) {
  const answer = await page.request[method](`/api/v1${path}`, {
    ...(data ? { data } : {}),
    headers: origin(page),
  });
  expect(answer.ok(), `${method} ${path}: ${answer.status()} ${await answer.text()}`).toBe(true);
  return (answer.status() === 204 ? null : await answer.json()) as T;
}

/** The page at each size in light and dark: nothing scrolls sideways, and `seen` still shows; axe in both themes at 1440. */
async function atEachSize(page: Page, name: string, seen: () => Promise<void>): Promise<void> {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await seen();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        `${name} at ${size.width} in ${colorScheme} scrolls sideways`,
      ).toBeLessThanOrEqual(0);
    }
  }
  await page.setViewportSize(SIZES[0]);
  await checkAccessibility(page, name);
}

test('solved when the fix ships: held at Done, told once at the ship', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await signIn(page, 'anna@example.com', 'Anna K.');
  await call(page, 'post', '/projects', {
    key: KEY,
    name: `Dispatch ${run}`,
    template: 'software',
  });
  await serviceOn(page, KEY, { publicName: PRODUCT });
  await addCustomer(page, {
    company: COMPANY,
    shortName: `NW ${run}`,
    name: LENA.name,
    email: LENA.email,
    projects: [KEY],
  });
  const contexts = [await browser.newContext(), await browser.newContext()];
  try {
    const [lena, jan] = [await contexts[0]!.newPage(), await contexts[1]!.newPage()];
    await signInCustomer(lena, LENA.email, LENA.name);
    await signIn(jan, JAN.email, JAN.name);
    const janId = (await call<{ user: { id: string } }>(jan, 'get', '/me')).user.id;
    await call(page, 'put', `/projects/${KEY}/members/${janId}`, { role: 'Member' });

    // Lena raises a request; the team answers it; Jan links the issue that blocks it and plans that one into the next release.
    const number = await raiseRequest(
      lena,
      PRODUCT,
      TITLE,
      'When I export Tuesday’s routes to CSV, the last stop of each van is missing.',
    );
    const list = await call<{ items: { key: string; title: string }[] }>(
      page,
      'get',
      `/projects/${KEY}/issues?customer=1`,
    );
    const request = list.items.find((item) => item.title === TITLE)!.key;
    await teamReply(page, request, 'Thanks. We see it: the export drops the last row.');
    const blocker = (
      await call<{ key: string }>(jan, 'post', `/projects/${KEY}/issues`, { title: BLOCKER })
    ).key;
    await call(jan, 'post', `/issues/${blocker}/links`, { as: 'blocks', other: request });
    const next = (await call<{ next: { name: string } }>(page, 'get', `/projects/${KEY}/releases`))
      .next.name;
    await call(page, 'put', `/projects/${KEY}/release-issues`, { release: next, keys: [blocker] });
    await finishIssue(jan, blocker);

    // The request page says when Lena hears; the Move panel to Done says it of this move, with the project's setting.
    await jan.goto(`/issues/${request}`);
    const hear = jan.locator('app-request-line .hear');
    await expect(hear).toHaveText(
      `${LENA.name} hears it is solved when its fix ships. ${blocker} is in ${next}.`,
    );
    const status = (await call<{ status: { name: string } }>(jan, 'get', `/issues/${request}`))
      .status.name;
    await jan.getByRole('button', { name: status, exact: true }).click();
    await jan.getByRole('menuitem', { name: 'Done', exact: true }).click();
    const panel = jan.locator('app-move-panel');
    await expect(panel.locator('.hear')).toHaveText(
      `${LENA.name} hears request ${number} is solved when ${next} ships, the release with its fix ${blocker}. Until then the portal says “Fixed, on its way”. Dispatch ${run}’s setting`,
    );
    await expect(panel.getByRole('link', { name: `Dispatch ${run}’s setting` })).toHaveAttribute(
      'href',
      `/projects/${KEY}/settings/service`,
    );
    await atEachSize(jan, 'the Move panel on a request', () => expect(panel).toBeVisible());
    await panel.getByRole('button', { name: 'Move', exact: true }).click();
    await expect(jan.getByRole('button', { name: 'Done', exact: true })).toBeVisible();
    await expect(hear).toHaveText(
      `${LENA.name} hears it is solved when ${next} ships. Until then the portal says “Fixed, on its way”.`,
    );

    // Lena reads "Fixed, on its way"; nothing was mailed yet.
    await lena.goto(`/support/requests/${number}`);
    await atEachSize(lena, 'the held request in the portal', () =>
      expect(lena.locator('app-state-words').first()).toHaveText('Fixed, on its way'),
    );
    await expect(lena.locator('.on-way')).toContainText('It reaches you with the next update.');

    // The queue keeps it under "Fixed, not out yet", with when it goes out.
    await page.goto(`/projects/${KEY}/requests`);
    const fixed = page.locator('section[aria-labelledby="requests-fixed"]');
    await atEachSize(page, 'the queue with a held request', () =>
      expect(fixed.locator('tbody tr .row-link')).toHaveText([TITLE]),
    );
    await expect(fixed.locator('.lead')).toHaveText(
      'Done, with a fix not shipped yet. The customer hears it is solved when the fix ships.',
    );
    await expect(fixed.locator('td.title .note')).toHaveText(
      new RegExp(`^\\s*Fixed by ${blocker}, Done \\w{3}\\s*$`),
    );
    await expect(fixed.locator('td.due .full')).toHaveText(`Goes out with ${next}`);
    await expect(page.locator('section[aria-labelledby="requests-waiting"] tbody tr')).toHaveCount(
      0,
    );

    // Anna ships: Lena reads Solved, and the request's Activity says she got the email.
    await call(page, 'post', `/projects/${KEY}/releases/${next}/ship`, { unfinished: 'move' });
    await lena.goto(`/support/requests/${number}`);
    await atEachSize(lena, 'the shipped request in the portal', () =>
      expect(lena.locator('app-state-words').first()).toHaveText('Solved'),
    );
    await page.goto(`/issues/${request}`);
    await expect(
      page.getByRole('list', { name: 'Activity' }).getByRole('listitem').first(),
    ).toContainText(`Anna K. shipped ${next}. ${LENA.name} got the email that it is solved.`);
    await expect(page.locator('app-request-line .hear')).toHaveText(
      new RegExp(`^${LENA.name} heard it is solved \\w{3} \\d\\d:\\d\\d, when ${next} shipped\\.$`),
    );
    await page.goto(`/projects/${KEY}/requests`);
    await expect(page.locator('section[aria-labelledby="requests-fixed"]')).toHaveCount(0);
  } finally {
    for (const context of contexts) await context.close();
  }
});
