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

// A week to answer (solved-when-shipped plan, Task 4.5): a request solved at Done; Lena writes "Thank you"; the queue shows it under Waiting for the team with "Wrote after it was solved"; Anna presses Nothing to answer and Undo, then again; Lena writes again; Anna answers from the hear line's Reply. Each screen is read at 1440 and 390, in light and dark.
const run = stampNow().toString(36);
const KEY = `A${run.toUpperCase().slice(-7)}`;
const PRODUCT = `Route planner ${run}`;
const COMPANY = `Northwind ${run}`;
const LENA = { name: `Lena P. ${run}`, email: `lena.${run}@northwind.example` };
const TITLE = 'Driver app logs out every hour';
const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

// The team and Lena both read west of UTC, where the server's day at UTC midnight is still the day before: both screens still name the one last day the server sends (the owner's call of 2026-12-22), never that day read in their own zone (review cs1 I2).
test.use({ timezoneId: 'Etc/GMT+12' });
const LENA_ZONE = 'America/Los_Angeles';
/** "Tue 29 Dec" of a day "2026-12-29", as the screens say it. */
function dayOf(day: string): string {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(
      new Date(`${day}T00:00:00Z`),
    );
  return `${part({ weekday: 'short' })} ${part({ day: 'numeric' })} ${part({ month: 'short' })}`;
}

async function call<T>(page: Page, method: 'get' | 'post', path: string, data?: object) {
  const answer = await page.request[method](`/api/v1${path}`, {
    ...(data ? { data } : {}),
    headers: origin(page),
  });
  expect(answer.ok(), `${method} ${path}: ${answer.status()} ${await answer.text()}`).toBe(true);
  return (answer.status() === 204 ? null : await answer.json()) as T;
}

/** The page at each size in light and dark: nothing scrolls sideways, each of `targets` is at least 24 × 24, and `seen` still shows; axe in both themes at 1440. */
async function atEachSize(
  page: Page,
  name: string,
  seen: () => Promise<void>,
  targets: () => ReturnType<Page['locator']>,
): Promise<void> {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await seen();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        `${name} at ${size.width} in ${colorScheme} scrolls sideways`,
      ).toBeLessThanOrEqual(0);
      const boxes = await targets().evaluateAll((nodes) =>
        nodes.map((node) => node.getBoundingClientRect()).map((r) => [r.width, r.height]),
      );
      expect(boxes.length, `${name}: the targets are drawn`).toBeGreaterThan(0);
      for (const [width, height] of boxes) {
        expect(
          Math.min(width!, height!),
          `${name} at ${size.width}: a target under 24 px`,
        ).toBeGreaterThanOrEqual(24);
      }
    }
  }
  await page.setViewportSize(SIZES[0]);
  await checkAccessibility(page, name);
}

test('a customer writes after solved; the team says there is nothing to answer, takes it back, and replies', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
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
  const context = await browser.newContext({ timezoneId: LENA_ZONE });
  try {
    const lena = await context.newPage();
    await signInCustomer(lena, LENA.email, LENA.name);
    const number = await raiseRequest(lena, PRODUCT, TITLE, 'Since Monday the app signs out.');
    const list = await call<{ items: { key: string; title: string }[] }>(
      page,
      'get',
      `/projects/${KEY}/issues?customer=1`,
    );
    const key = list.items.find((item) => item.title === TITLE)!.key;
    await teamReply(page, key, 'Fixed: the session now lasts the whole shift.');
    // Nothing holds it: Lena is told at Done, and keeps the box for a week.
    await finishIssue(page, key);
    await lena.goto(`/support/requests/${number}`);
    await expect(lena.getByText('Solved today.')).toBeVisible();
    await lena.getByLabel('Add a message').fill('Thank you, we will tell the drivers.');
    await lena.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(lena.getByText('With the team', { exact: true })).toBeVisible();

    // The queue: under Waiting for the team, with what she wrote and Nothing to answer.
    await page.goto(`/projects/${KEY}/requests`);
    const waiting = page.getByRole('region', { name: 'Waiting for the team' });
    const row = waiting.locator('tbody tr', { hasText: TITLE });
    await expect(row).toContainText(
      'Wrote after it was solved: “Thank you, we will tell the drivers.”',
    );
    const settle = row.getByRole('button', { name: 'Nothing to answer' });
    await atEachSize(
      page,
      'the queue with a message after solved',
      () => expect(settle).toBeVisible(),
      () => settle,
    );
    await expect(page.locator('app-requests-page .hint')).toContainText(
      'A message after “solved” brings a request back here for a week after it was solved.',
    );
    await settle.click();
    const toast = page.getByRole('status').filter({ hasText: `Nothing to answer on ${key}.` });
    await expect(toast).toBeVisible();
    await expect(row).toHaveCount(0);
    await expect(waiting.getByText('Nothing waits for the team.')).toBeVisible();
    // It was the group's last row: focus on its heading, never the body.
    await expect(
      page.getByRole('heading', { level: 2, name: 'Waiting for the team' }),
    ).toBeFocused();
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Nothing to answer' }).click();
    await expect(row).toHaveCount(0);

    // Lena writes again within the week: back in the queue, and the request page offers the three answers.
    await lena.reload();
    await expect(lena.getByText(/^Still something wrong\? Tell us here until /)).toBeVisible();
    await lena.getByLabel('Add a message').fill('One van still logs out: WX 4411.');
    await lena.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(
      lena.getByText(/^The team has your message\. You can write here until /),
    ).toBeVisible();
    await page.goto(`/issues/${key}`);
    const hear = page.locator('app-request-line .hear');
    // One last day on both screens, the one the server sends.
    const { request } = await call<{ request: { writeUntil: string } }>(
      page,
      'get',
      `/issues/${key}`,
    );
    const day = dayOf(request.writeUntil);
    await expect(
      lena.getByText(`The team has your message. You can write here until ${day}.`),
    ).toBeVisible();
    await expect(hear).toHaveText(
      `${LENA.name} wrote after it was solved and can write until ${day}.`,
    );
    const acts = page.locator('app-request-line .acts');
    await expect(acts.getByRole('button')).toHaveText([
      `Reply to ${LENA.name}`,
      'Reopen',
      'Nothing to answer',
    ]);
    await atEachSize(
      page,
      'the request page with a message after solved',
      () => expect(acts).toBeVisible(),
      () => acts.getByRole('button'),
    );
    // The Activity says both marks.
    await expect(page.getByText('marked it: nothing to answer').first()).toBeVisible();
    await expect(page.getByText('took back “nothing to answer”')).toBeVisible();
    // Reopen opens the status menu on the moves the workflow allows; Escape closes it.
    await acts.getByRole('button', { name: 'Reopen' }).click();
    await expect(page.getByRole('menuitem').first()).toBeFocused();
    await page.keyboard.press('Escape');
    // Nothing to answer from the request page: the toast with Undo, the buttons gone, focus on the status.
    await acts.getByRole('button', { name: 'Nothing to answer' }).click();
    const settled = page.getByRole('status').filter({ hasText: `Nothing to answer on ${key}.` });
    await expect(settled).toBeVisible();
    await expect(acts).toHaveCount(0);
    await expect(page.locator('app-status-control button.pill:focus')).toHaveCount(1);
    // Its Undo puts the wait back, and the three buttons with it.
    await settled.getByRole('button', { name: 'Undo' }).click();
    await expect(acts.getByRole('button')).toHaveCount(3);
    await expect(page.locator('app-status-control button.pill:focus')).toHaveCount(1);
    // Reply: the composer in Reply mode, focused.
    await acts.getByRole('button', { name: `Reply to ${LENA.name}` }).click();
    const reply = page.getByRole('textbox', { name: 'Reply to customer' });
    await expect(reply).toBeFocused();
    await page.keyboard.type(
      'WX 4411 needs the app update from today. It is on its way to the van.',
    );
    await page.getByRole('button', { name: `Send to ${LENA.name}` }).click();
    await expect(page.locator('li', { hasText: 'WX 4411 needs the app update' })).toContainText(
      'Customer sees this',
    );
    // Answered: no buttons, and Lena reads the reply with her box still open for the week.
    await expect(acts).toHaveCount(0);
    await lena.reload();
    await expect(lena.getByText('WX 4411 needs the app update from today.')).toBeVisible();
    await expect(lena.getByText(/^Still something wrong\? Tell us here until /)).toBeVisible();
  } finally {
    await context.close();
  }
});
