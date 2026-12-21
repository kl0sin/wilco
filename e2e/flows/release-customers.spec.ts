import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { addCustomer, finishIssue, raiseRequest, serviceOn, signInCustomer } from '../customers.js';
import { stampNow } from '../stamp.js';

// The release knows its customers (solved-when-shipped plan, Task 3.3): two of Lena's requests are fixed by issues of the next release, the second also by one of a later release. The release page lists both with what each waits for; the Ship dialog names only the first; after Ship the page reads "Customers it reached". Each screen is read at 1440 and 390, in light and dark.
const run = stampNow().toString(36);
const KEY = `R${run.toUpperCase().slice(-7)}`;
const PRODUCT = `Route planner ${run}`;
const COMPANY = `Northwind ${run}`;
const MARK = `NW ${run}`;
const LENA = { name: `Lena P. ${run}`, email: `lena.${run}@northwind.example` };
const FIRST = 'Route export leaves out the last stop';
const SECOND = 'Van list sorts by plate';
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

test('the release knows its customers: who waits, who Ship tells, who it reached', async ({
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
    shortName: MARK,
    name: LENA.name,
    email: LENA.email,
    projects: [KEY],
  });
  const context = await browser.newContext();
  try {
    const lena = await context.newPage();
    await signInCustomer(lena, LENA.email, LENA.name);
    const first = await raiseRequest(lena, PRODUCT, FIRST, 'The last stop of each van is missing.');
    const second = await raiseRequest(lena, PRODUCT, SECOND, 'Vans sort by plate, not by route.');
    const list = await call<{ items: { key: string; title: string }[] }>(
      page,
      'get',
      `/projects/${KEY}/issues?customer=1`,
    );
    const keyOf = (title: string) => list.items.find((item) => item.title === title)!.key;
    const [firstKey, secondKey] = [keyOf(FIRST), keyOf(SECOND)];

    // Each request is blocked by an issue of the next release; the second also by one of a later release. All of them Done: held until their releases ship.
    const issue = async (title: string, blocks: string) => {
      const { key } = await call<{ key: string }>(page, 'post', `/projects/${KEY}/issues`, {
        title,
      });
      await call(page, 'post', `/issues/${key}/links`, { as: 'blocks', other: blocks });
      return key;
    };
    const exportFix = await issue('Route export drops the last row', firstKey);
    const sortFix = await issue('Van list ignores the route order', secondKey);
    const tabletFix = await issue('Van list keeps the old order on tablets', secondKey);
    const next = (await call<{ next: { name: string } }>(page, 'get', `/projects/${KEY}/releases`))
      .next.name;
    const later = (await call<{ name: string }>(page, 'post', `/projects/${KEY}/releases`, {}))
      .name;
    await call(page, 'put', `/projects/${KEY}/release-issues`, {
      release: next,
      keys: [exportFix, sortFix],
    });
    await call(page, 'put', `/projects/${KEY}/release-issues`, {
      release: later,
      keys: [tabletFix],
    });
    for (const key of [exportFix, sortFix, tabletFix, firstKey, secondKey])
      await finishIssue(page, key);

    // The next release lists both, between Description and Issues, with what each waits for.
    await page.goto(`/projects/${KEY}/releases/${next}`);
    const card = page.locator('app-release-customers');
    const rows = card.locator('li');
    await atEachSize(page, 'the release with its customers', async () => {
      await expect(card.getByRole('heading', { name: 'Customers waiting for it' })).toBeVisible();
      await expect(rows).toHaveCount(2);
    });
    await expect(card.locator('.lead')).toHaveText(
      `Requests whose fix is in ${next}. Each customer hears it is solved when ${next} ships.`,
    );
    await expect(rows.nth(0)).toContainText(MARK);
    await expect(rows.nth(0)).toContainText(`Request ${first} · fixed by ${exportFix}`);
    await expect(rows.nth(0).locator('.at')).toHaveText(
      `${LENA.name} hears it is solved at the ship`,
    );
    await expect(rows.nth(0).getByRole('link', { name: FIRST })).toHaveAttribute(
      'href',
      `/issues/${firstKey}`,
    );
    await expect(rows.nth(1)).toContainText(`Request ${second} · fixed by ${sortFix}`);
    await expect(rows.nth(1).locator('.at')).toHaveText(`Also waits for ${later}`);

    // The Ship dialog names only the first: the second hears when the later release ships.
    await page.getByRole('button', { name: `Ship ${next}`, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: `Ship ${next}?` });
    const told = dialog.locator('.customers li');
    await atEachSize(page, 'the Ship dialog with its customers', async () => {
      await expect(
        dialog.getByRole('heading', { name: 'They hear their request is solved' }),
      ).toBeVisible();
      await expect(told).toHaveCount(1);
    });
    await expect(told).toContainText(LENA.name);
    await expect(told).toContainText(`Request ${first}, ${FIRST}`);
    await expect(dialog.locator('.customers p')).toHaveText([
      'One email each, with a link to their request.',
      'Customers whose fix is also in a later release hear it when that one ships.',
    ]);
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await dialog.getByRole('button', { name: `Ship ${next}`, exact: true }).click();
    await expect(dialog).toBeHidden();

    // Shipped: the page says who it reached, and when.
    await atEachSize(page, 'the shipped release with who it reached', async () => {
      await expect(card.getByRole('heading', { name: 'Customers it reached' })).toBeVisible();
      await expect(rows).toHaveCount(1);
    });
    await expect(card.locator('.lead')).toHaveText(`Requests whose fix went out with ${next}.`);
    await expect(rows.nth(0).locator('.at')).toHaveText(
      new RegExp(`^${LENA.name} heard it is solved \\w{3} \\d\\d:\\d\\d$`),
    );

    // The later release now waits for the second, at its own ship.
    await page.goto(`/projects/${KEY}/releases/${later}`);
    await expect(card.locator('li')).toHaveCount(1);
    await expect(card.locator('li .at')).toHaveText(`${LENA.name} hears it is solved at the ship`);
  } finally {
    await context.close();
  }
});
