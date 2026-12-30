import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import {
  companyWithPerson,
  customerSession,
  keyOf,
  projectWithService,
  raiseRequest,
} from '../customer-service.js';
import { stampNow } from '../stamp.js';

// The Customer requests queue (Customer Service plan, Task 9): the sidebar's row, waiting requests soonest due first, the company filter in the address, a reply moving a request to "The team replied", and "Notify me about requests".
const run = stampNow().toString(36);
const KEY = `R${run.toUpperCase().slice(-7)}`;
const NORTHWIND = `Northwind ${run}`;
const OAKLINE = `Oakline ${run}`;
const LENA = { name: `Lena P. ${run}`, email: `lena.${run}@northwind.example` };
const KAI = { name: `Kai M. ${run}`, email: `kai.${run}@oakline.example` };
const LENA_LATE = (late: string) => ({
  name: `Lena P. ${late}`,
  email: `lena.${late}@northwind.example`,
});
const FIRST = 'Holiday routes do not open';
const SECOND = 'Proof of delivery photos stop uploading';
const THIRD = 'Holiday routes still do not open';

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const rowsOf = (page: Page, group: string) =>
  page.locator(`section[aria-labelledby="${group}"] tbody tr .row-link`);

test('customer requests: the queue a team opens in the morning', async ({ page }) => {
  await signIn(page);
  // A solve target, so a request the team replied to still shows its due time beside how long the customer waits again.
  const project = await projectWithService(page, KEY, `Dispatch ${run}`, {
    firstReplyMinutes: 240,
    solveMinutes: 2880,
  });
  await companyWithPerson(page, { name: NORTHWIND, shortName: `NW ${run}` }, LENA, [KEY]);
  await companyWithPerson(page, { name: OAKLINE }, KAI, [KEY]);
  const lena = await customerSession(page, LENA);
  const kai = await customerSession(page, KAI);
  try {
    const first = await raiseRequest(lena, project, FIRST, 'Mon 21 Dec shows no routes.');
    await raiseRequest(kai, project, SECOND, 'On 3G the upload never ends.');

    await page.goto(`/projects/${KEY}/issues`);
    await page.getByRole('link', { name: 'Customer requests' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Customer requests' })).toBeVisible();
    await expect(page.getByText('Not enough requests yet to show the pace.')).toBeVisible();
    // Soonest due first: the one raised first.
    await expect(rowsOf(page, 'requests-waiting')).toHaveText([FIRST, SECOND]);
    await expect(page.getByText('No reply waits for the customer.')).toBeVisible();
    await checkAccessibility(page, 'Customer requests');

    // On a small laptop, with the sidebar open, a title still has room for its words.
    await page.setViewportSize({ width: 1100, height: 800 });
    for (const title of await page.locator('td.title').all())
      expect((await title.boundingBox())!.width).toBeGreaterThan(200);
    await page.setViewportSize({ width: 1440, height: 900 });

    // The company filter, kept in the address.
    await page.getByRole('button', { name: 'Company' }).click();
    await page.getByRole('menuitemradio', { name: OAKLINE }).click();
    await expect(page).toHaveURL(/company=/);
    await expect(rowsOf(page, 'requests-waiting')).toHaveText([SECOND]);
    await page.reload();
    await expect(rowsOf(page, 'requests-waiting')).toHaveText([SECOND]);
    await page.getByRole('button', { name: 'Clear the company filter' }).click();
    await expect(rowsOf(page, 'requests-waiting')).toHaveText([FIRST, SECOND]);

    // Notify me about requests toggles.
    const notify = page.getByRole('switch', { name: 'Notify me about requests' });
    const before = await notify.getAttribute('aria-checked');
    await notify.click();
    await expect(notify).not.toHaveAttribute('aria-checked', before ?? '');

    // A reply moves the request to "The team replied".
    await rowsOf(page, 'requests-waiting').first().click();
    await expect(page).toHaveURL(new RegExp(`/issues/${await keyOf(page, KEY, FIRST)}`));
    // Choosing Reply to customer opens its editor with the caret in it (team review I4).
    await page.getByRole('button', { name: 'Reply to customer' }).click();
    await page
      .getByRole('textbox', { name: 'Reply to customer' })
      .fill('Fixed in tonight’s release.');
    await page.getByRole('button', { name: `Send to ${LENA.name}` }).click();
    await expect(page.locator('li', { hasText: 'Fixed in tonight’s release.' })).toContainText(
      'Customer sees this',
    );
    await page.goBack();
    await expect(rowsOf(page, 'requests-waiting')).toHaveText([SECOND]);
    await expect(rowsOf(page, 'requests-replied')).toHaveText([FIRST]);

    // Nothing scrolls sideways at 390.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(rowsOf(page, 'requests-replied')).toHaveText([FIRST]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    // The customer writes again and raises a follow-up (solved-when-shipped design, "The queue"): the request waits again, "Waiting 1 min" beside its due time with whose message in its name, and the follow-up notes the request it follows.
    await page.setViewportSize({ width: 1440, height: 900 });
    const again = await lena.post(`/api/v1/portal/requests/${first}/replies`, {
      data: { text: 'Mon 21 Dec still shows no routes.' },
    });
    expect(again.ok()).toBe(true);
    const followed = await lena.post('/api/v1/portal/requests', {
      data: {
        project: project.id,
        kind: project.kinds[0]!.id,
        title: THIRD,
        message: 'Tue 22 Dec is empty too.',
        follows: first,
      },
    });
    expect(followed.ok(), `follow-up: ${followed.status()}`).toBe(true);
    await page.reload();
    // Today's order: the soonest due first, so the request with two days to solve comes last.
    await expect(rowsOf(page, 'requests-waiting')).toHaveText([SECOND, THIRD, FIRST]);
    const waiting = (title: string) =>
      page.locator('section[aria-labelledby="requests-waiting"] tbody tr').filter({
        has: page.getByRole('link', { name: title, exact: true }),
      });
    const wait = waiting(FIRST).locator('td.due app-request-time.wait');
    // The chip draws its short form too, hidden: its words are the full form.
    await expect(wait.locator('.full')).toHaveText(/^Waiting \d+ min$/);
    await expect(wait).toBeVisible();
    const sentence = new RegExp(
      `^Waiting \\d+ min, since ${LENA.name}’s message at \\d{2}:\\d{2}$`,
    );
    await expect(wait).toHaveAttribute('aria-label', sentence);
    await expect(wait).toHaveAttribute('title', sentence);
    await expect(waiting(FIRST).locator('td.due')).toContainText('Solve by');
    await expect(waiting(THIRD).locator('.note')).toHaveText(
      `Follows ${await keyOf(page, KEY, FIRST)}`,
    );
    await expect(waiting(THIRD).locator('td.due app-request-time.wait')).toHaveCount(0);
    await checkAccessibility(page, 'Customer requests, waiting again, and a follow-up');
    // A click on the chip opens the request, as the rest of the row does; its targets line says the whole sentence, which a touch screen never shows as a tip (review I2).
    const firstKey = await keyOf(page, KEY, FIRST);
    const opensTheRequest = async () => {
      await wait.click();
      await expect(page).toHaveURL(new RegExp(`/issues/${firstKey}$`));
      await expect(page.locator('app-request-line .targets')).toContainText(
        new RegExp(`Waiting \\d+ min, since ${LENA.name}’s message at \\d{2}:\\d{2}`),
      );
      await page.goBack();
      await expect(wait).toBeVisible();
    };
    await opensTheRequest();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(waiting(THIRD).locator('.note')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await opensTheRequest();
  } finally {
    await lena.dispose();
    await kai.dispose();
  }
});

// A late request (Customer Service design, "Late"; review I8): a request past its first reply target leads the queue in the late tone, and the late pass (every minute) puts it in For you for a person who hears about the project's requests.
test('customer requests: a late request leads the queue and reaches For you', async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const late = `${run}l`;
  const key = `L${run.toUpperCase().slice(-7)}`;
  const project = await projectWithService(page, key, `Depot floor ${late}`, {
    firstReplyMinutes: 240,
    solveMinutes: null,
  });
  const mark = `NW ${late}`;
  await companyWithPerson(page, { name: `Northwind ${late}`, shortName: mark }, LENA_LATE(late), [
    key,
  ]);
  const lena = await customerSession(page, LENA_LATE(late));
  try {
    // The older request has four hours to its first reply; the newer one one minute.
    await raiseRequest(lena, project, SECOND, 'On 3G the upload never ends.');
    const origin = new URL(page.url()).origin;
    const service = (await (await page.request.get(`/api/v1/projects/${key}/service`)).json()) as {
      version: number;
    };
    expect(
      (
        await page.request.patch(`/api/v1/projects/${key}/service`, {
          data: {
            version: service.version,
            targets: {
              firstReplyMinutes: 1,
              solveMinutes: null,
              workingHours: null,
              timeZone: null,
            },
          },
          headers: { origin },
        })
      ).ok(),
    ).toBe(true);
    await raiseRequest(lena, project, FIRST, 'Mon 21 Dec shows no routes.');

    await page.goto(`/projects/${key}/requests`);
    await expect(page.getByRole('heading', { level: 1, name: 'Customer requests' })).toBeVisible();
    const notify = page.getByRole('switch', { name: 'Notify me about requests' });
    if ((await notify.getAttribute('aria-checked')) !== 'true') await notify.click();
    await expect(notify).toHaveAttribute('aria-checked', 'true');

    // Past its minute the newer request is late, in the late tone, and leads the queue.
    const leading = page.locator('section[aria-labelledby="requests-waiting"] tbody tr').first();
    await expect
      .poll(
        async () => {
          await page.reload();
          await expect(rowsOf(page, 'requests-waiting')).toHaveCount(2);
          return [
            ...(await rowsOf(page, 'requests-waiting').allTextContents()),
            await leading.locator('app-request-time').getAttribute('data-tone'),
          ];
        },
        { timeout: 120_000, intervals: [10_000] },
      )
      .toEqual([FIRST, SECOND, 'late']);
    const lateRow = () =>
      page
        .locator('tr[data-for-you]')
        .filter({ hasText: FIRST })
        .filter({ hasText: `${key}-` });

    // The late pass writes it once; For you says whose request it is.
    await expect
      .poll(
        async () => {
          await page.goto('/for-you');
          await expect(page.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
          await lateRow()
            .waitFor({ timeout: 5_000 })
            .catch(() => undefined);
          return (await lateRow().locator('.reason').allTextContents()).map((text) => text.trim());
        },
        { timeout: 150_000, intervals: [10_000] },
      )
      .toEqual([
        expect.stringMatching(new RegExp(`${mark}’s request, is late for its first reply\\.$`)),
      ]);
    await expect(lateRow().locator('.reason b', { hasText: `${mark}’s request` })).toBeVisible();
  } finally {
    await lena.dispose();
  }
});
