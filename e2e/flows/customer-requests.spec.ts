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
  const project = await projectWithService(page, KEY, `Dispatch ${run}`, {
    firstReplyMinutes: 240,
    solveMinutes: null,
  });
  await companyWithPerson(page, { name: NORTHWIND, shortName: `NW ${run}` }, LENA, [KEY]);
  await companyWithPerson(page, { name: OAKLINE }, KAI, [KEY]);
  const lena = await customerSession(page, LENA);
  const kai = await customerSession(page, KAI);
  try {
    await raiseRequest(lena, project, FIRST, 'Mon 21 Dec shows no routes.');
    await raiseRequest(kai, project, SECOND, 'On 3G the upload never ends.');

    await page.goto(`/projects/${KEY}/issues`);
    await page.getByRole('link', { name: 'Customer requests' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Customer requests' })).toBeVisible();
    await expect(page.getByText('Not enough requests yet to show the pace.')).toBeVisible();
    // Soonest due first: the one raised first.
    await expect(rowsOf(page, 'requests-waiting')).toHaveText([FIRST, SECOND]);
    await expect(page.getByText('No reply waits for the customer.')).toBeVisible();
    await checkAccessibility(page, 'Customer requests');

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
        .locator('li[appForYouRow]')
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
