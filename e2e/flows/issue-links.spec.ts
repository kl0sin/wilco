import { stampNow } from '../stamp.js';
import {
  expect,
  test,
  type APIResponse,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';

// Links between issues, delivery 1 (links plan, task 1.10): links made through the API and over MCP show in both issues' Activity, each from its own side, and the key opens the other issue. The flows share one database during a run: the projects are new on every run.
const run = stampNow().toString(36);
const DSP = `L${run.slice(-6).toUpperCase()}`;
const DPF = `M${run.slice(-6).toUpperCase()}`;

/** The JSON-RPC answer of a /mcp POST, whether the server sent it as JSON or as one server-sent event. */
async function rpc(response: APIResponse): Promise<{ result?: { isError?: boolean } }> {
  const text = await response.text();
  if (!(response.headers()['content-type'] ?? '').includes('text/event-stream'))
    return JSON.parse(text) as { result?: { isError?: boolean } };
  const event = text.split('\n').find((line) => line.startsWith('data: '));
  return JSON.parse(event?.slice('data: '.length) ?? '{}') as { result?: { isError?: boolean } };
}

/** Session writes through `page.request` carry the page's origin, as the API's origin check asks (board.spec.ts). */
const origin = (page: Page) => ({ origin: new URL(page.url()).origin });
const activity = (page: Page) => page.getByRole('list', { name: 'Activity' });

test('links made through the API and over MCP read in both issues’ Activity, each from its side, at 1440 and 390, in light and dark', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();

  const post = async (path: string, data: object, status = 201) => {
    const response = await page.request.post(`/api/v1${path}`, { data, headers: origin(page) });
    expect(response.status(), path).toBe(status);
    return (await response.json()) as { key: string };
  };
  await post('/projects', { key: DSP, name: `Dispatch ${run}`, template: 'simple' });
  await post('/projects', { key: DPF, name: `Depot floor ${run}`, template: 'simple' });
  const blocker = (
    await post(`/projects/${DSP}/issues`, {
      title: 'Keep the active route when the app goes to the background',
    })
  ).key;
  const blocked = (await post(`/projects/${DSP}/issues`, { title: 'Crew app shows stale stops' }))
    .key;
  const scanner = (await post(`/projects/${DPF}/issues`, { title: 'Scanner drops reads' })).key;
  await post(`/issues/${blocked}/links`, { as: 'blocked_by', other: blocker });

  // Over MCP as an assistant would call it: the bare request context, no session; the client is named by its User-Agent.
  let token: string | null = null;
  try {
    const created = await page.request.post('/api/v1/tokens', {
      data: { name: `Shift helper ${run}`, scope: 'issues:write', expiresInDays: 1 },
      headers: origin(page),
    });
    expect(created.status()).toBe(201);
    const made = (await created.json()) as { token: { id: string }; secret: string };
    token = made.token.id;
    const linked = await request.post('/mcp', {
      headers: {
        Authorization: `Bearer ${made.secret}`,
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
        'User-Agent': 'Shift helper',
      },
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'link_issues',
          arguments: { key: scanner, as: 'relates', other: blocked },
        },
      },
    });
    expect(linked.status()).toBe(200);
    expect((await rpc(linked)).result?.isError ?? false).toBe(false);
  } finally {
    if (token !== null)
      await page.request.post(`/api/v1/tokens/${token}/revoke`, { headers: origin(page) });
  }

  // The blocked issue: newest first, the link over MCP, then the one through the API.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/issues/${blocked}`);
  await expect(activity(page)).toBeVisible();
  const lines = activity(page).locator(':scope > li');
  await expect(lines.nth(0)).toContainText(
    `Anna K. linked this issue: relates to ${scanner} over MCP · Shift helper`,
  );
  await expect(lines.nth(1)).toContainText(`Anna K. linked this issue: blocked by ${blocker}`);
  await expect(lines.nth(1).getByRole('link', { name: blocker, exact: true })).toHaveAttribute(
    'title',
    'Keep the active route when the app goes to the background',
  );
  await checkAccessibility(page, 'Activity with links at 1440');
  await page.setViewportSize({ width: 390, height: 844 });
  await checkAccessibility(page, 'Activity with links at 390');

  // The key opens the other issue, which says the same link from its side.
  await lines.nth(1).getByRole('link', { name: blocker, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/issues/${blocker}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Keep the active route when the app goes to the background',
  );
  await expect(activity(page).locator(':scope > li').first()).toContainText(
    `Anna K. linked this issue: blocks ${blocked}`,
  );
  await page.goto(`/issues/${scanner}`);
  await expect(activity(page).locator(':scope > li').first()).toContainText(
    `Anna K. linked this issue: relates to ${blocked} over MCP · Shift helper`,
  );

  // The board of Dispatch still loads with a blocked card on it.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/projects/${DSP}/board`);
  await expect(page.locator(`li[data-key="${blocked}"]`)).toBeVisible();
});

// Delivery 2 (links plan, task 2.9): the "Linked issues" section on the issue page, used as a person uses it. Projects of their own, new on every run and private, so each person's role is the one given here: Piotr a Member of Dispatch and Depot floor and a Viewer of Road tests, Jan S. a Viewer of Dispatch; Old routes archived.
const tail = run.slice(-6).toUpperCase();
const NDSP = `N${tail}`;
const NDPF = `P${tail}`;
const ROAD = `R${tail}`;
const OLD = `Q${tail}`;
const PIOTR = { email: `piotr.links.${run}@example.com`, name: `Piotr ${run}` };
const JAN = { email: `jan.links.${run}@example.com`, name: `Jan S. ${run}` };
const TITLES = [
  'Driver app drops the route after a phone call',
  'Keep the active route when the app goes to the background',
  'Read the phone call state from the OS',
  'Navigation resumes at the wrong leg after the app is killed',
  'Route disappears after answering a call over Bluetooth',
  'Log app lifecycle events with the route id',
  'Route map freezes when a call ends during a turn',
  'Stop list loses the active leg',
  'Arrival window jumps after a call',
  'Crew app shows stale stops',
];
const k = (n: number) => `${NDSP}-${n}`;

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

/** A person's own page, signed in, at a width; touch at 390, or at any width with `touch`. */
async function as(
  browser: Browser,
  who: { email: string; name: string },
  width = 1440,
  extra: { reducedMotion?: 'reduce'; touch?: boolean } = {},
): Promise<{ context: BrowserContext; page: Page }> {
  const { touch = width < 640, ...rest } = extra;
  const context = await browser.newContext({
    viewport: { width, height: width < 640 ? 844 : 900 },
    ...(touch ? { hasTouch: true, isMobile: true } : {}),
    ...rest,
  });
  const page = await context.newPage();
  await signIn(page, who.email, who.name);
  return { context, page };
}

const section = (page: Page) => page.locator('app-links-section');
const linkButton = (page: Page) => section(page).getByRole('button', { name: 'Link an issue' });
const find = (page: Page) => section(page).getByRole('combobox', { name: 'Find an issue to link' });
const options = (page: Page) =>
  section(page).getByRole('listbox', { name: 'Issues' }).getByRole('option');
const group = (page: Page, label: string) =>
  section(page).getByRole('list', { name: label, exact: true });
const rowLink = (page: Page, key: string) =>
  section(page).getByRole('link', { name: new RegExp(`^${key} `) });
const said = (page: Page) => page.locator('#wl-announcer');
const note = (page: Page) => section(page).locator('.note');

/** Types a key into the picker and waits until the search put it first. */
async function findKey(page: Page, key: string): Promise<void> {
  await find(page).fill(key);
  await expect(options(page).first()).toContainText(key);
}

test.describe.serial('the Linked issues section', () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    const anna = await as(browser, { email: 'anna@example.com', name: 'Anna K.' });
    const piotr = await as(browser, PIOTR);
    const jan = await as(browser, JAN);
    const page = anna.page;
    const idOf = async (other: Page) =>
      ((await (await other.request.get('/api/v1/me')).json()) as { user: { id: string } }).user.id;
    const [piotrId, janId] = [await idOf(piotr.page), await idOf(jan.page)];
    const post = async (path: string, data: object) => {
      const response = await page.request.post(`/api/v1${path}`, { data, headers: origin(page) });
      expect(response.ok(), path).toBe(true);
      return (await response.json()) as { key: string };
    };
    for (const [key, name] of [
      [NDSP, `Dispatch ${run}`],
      [NDPF, `Depot floor ${run}`],
      [ROAD, `Road tests ${run}`],
      [OLD, `Old routes ${run}`],
    ] as const)
      await post('/projects', { key, name, template: 'simple', visibility: 'private' });
    for (const title of TITLES) await post(`/projects/${NDSP}/issues`, { title });
    // Up to DSP-219, so a whole key (DSP-21) has many that start alike (DSP-210 to DSP-219).
    for (let n = TITLES.length + 1; n <= 219; n += 10)
      await Promise.all(
        Array.from({ length: Math.min(10, 220 - n) }, (_, i) =>
          post(`/projects/${NDSP}/issues`, { title: `Depot stop ${n + i}` }),
        ),
      );
    await post(`/projects/${NDPF}/issues`, { title: 'Dock door scanner drops the route id' });
    await post(`/projects/${ROAD}/issues`, { title: 'Route test drive on the ring road' });
    await post(`/projects/${OLD}/issues`, { title: 'Old route export drops the active leg' });
    const member = async (key: string, user: string, role: string) => {
      const response = await page.request.put(`/api/v1/projects/${key}/members/${user}`, {
        data: { role },
        headers: origin(page),
      });
      expect(response.ok(), `${key} ${role}`).toBe(true);
    };
    await member(NDSP, piotrId, 'Member');
    await member(NDPF, piotrId, 'Member');
    await member(ROAD, piotrId, 'Viewer');
    await member(OLD, piotrId, 'Member');
    await member(NDSP, janId, 'Viewer');
    // A chain of blockers for the loop (DSP-6 blocks DSP-8 blocks DSP-9 blocks DSP-7), and a link to Old routes before it is archived.
    await post(`/issues/${k(8)}/links`, { as: 'blocked_by', other: k(6) });
    await post(`/issues/${k(9)}/links`, { as: 'blocked_by', other: k(8) });
    await post(`/issues/${k(7)}/links`, { as: 'blocked_by', other: k(9) });
    await post(`/issues/${k(4)}/links`, { as: 'relates', other: `${OLD}-1` });
    const old = (await (await page.request.get(`/api/v1/projects/${OLD}`)).json()) as {
      configVersion: number;
    };
    await post(`/projects/${OLD}/archive`, { version: old.configVersion });
    for (const each of [anna, piotr, jan]) await each.context.close();
  });

  test('links with L and the keyboard only, in each wording, and says each one', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, PIOTR);
    await page.goto(`/issues/${k(1)}`);
    await expect(
      section(page).getByRole('heading', { level: 2, name: 'Linked issues' }),
    ).toBeVisible();
    await expect(section(page)).toContainText('What this issue waits for, blocks or repeats.');
    await page.keyboard.press('l');
    await expect(find(page)).toBeFocused();
    await expect(section(page).getByRole('button', { name: 'Done linking' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const wordings = [
      [2, 'is blocked by', 'Blocked by', `Linked: this issue is blocked by ${k(2)}.`],
      [3, 'blocks', 'Blocks', `Linked: this issue blocks ${k(3)}.`],
      [4, 'relates to', 'Relates to', `Linked: this issue relates to ${k(4)}.`],
      [5, 'duplicates', 'Duplicates', `Linked: this issue duplicates ${k(5)}.`],
      [6, 'is duplicated by', 'Duplicated by', `Linked: this issue is duplicated by ${k(6)}.`],
    ] as const;
    for (const [n, pill, label, sentence] of wordings) {
      // Back to the radios (one stop), the arrow to the next wording, forward to the field.
      if (n > 2) {
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Tab');
      }
      await expect(section(page).getByRole('radio', { name: pill })).toBeChecked();
      await findKey(page, k(n));
      await page.keyboard.press('Enter');
      await expect(rowLink(page, k(n))).toBeVisible();
      await expect(group(page, label)).toContainText(TITLES[n - 1] ?? '');
      await expect(find(page)).toHaveValue('');
      await expect(find(page)).toBeFocused();
      await expect(said(page)).toHaveText(sentence);
    }
    // A wording clicked with the pointer leaves the caret in the field: the key typed next lands there (flow scan 2026-12-18).
    await section(page).locator('fieldset label', { hasText: 'relates to' }).click();
    await expect(section(page).getByRole('radio', { name: 'relates to' })).toBeChecked();
    await expect(find(page)).toBeFocused();
    await page.keyboard.type(k(21));
    await expect(find(page)).toHaveValue(k(21));
    await page.keyboard.press('Escape');
    await expect(find(page)).toHaveValue('');
    // An exact key comes first among the many that start alike.
    await find(page).fill(k(21));
    await expect(options(page).first()).toHaveText(new RegExp(`^\\s*${k(21)}(?!\\d)`));
    // Escape clears the text, then closes, focus back on the button.
    await page.keyboard.press('Escape');
    await expect(find(page)).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(find(page)).toHaveCount(0);
    await expect(linkButton(page)).toBeFocused();
    await checkAccessibility(page, 'the section with links at 1440');
    // The other end says it from its side.
    await page.goto(`/issues/${k(2)}`);
    await expect(group(page, 'Blocks')).toContainText(TITLES[0] ?? '');
    await context.close();
  });

  test('links another project’s issue with the pointer', async ({ browser }) => {
    const { context, page } = await as(browser, PIOTR);
    await page.goto(`/issues/${k(1)}`);
    await linkButton(page).click();
    await section(page).getByText('is blocked by', { exact: true }).click();
    await find(page).fill(`${NDPF}-1`);
    await options(page).filter({ hasText: 'Dock door scanner drops the route id' }).click();
    await expect(rowLink(page, `${NDPF}-1`)).toBeVisible();
    await expect(group(page, 'Blocked by')).toContainText('Dock door scanner drops the route id');
    await context.close();
  });

  test('refuses what cannot be linked and says why: already linked, a read-only project, an archived one, a loop', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, PIOTR);
    await page.goto(`/issues/${k(1)}`);
    await expect(linkButton(page)).toBeVisible();
    await page.keyboard.press('l');
    // A refused result comes after the linkable ones (DSP-20 to DSP-29 here), with its reason; a press on it says the reason and sends nothing.
    await find(page).fill(k(2));
    const linked = options(page).filter({ hasText: new RegExp(`^\\s*${k(2)}(?!\\d)`) });
    await expect(linked).toContainText('Already linked: blocked by');
    await expect(linked).toHaveAttribute('aria-disabled', 'true');
    // Forced: Playwright will not press an aria-disabled element, though a person's pointer can, and the reason is the answer to that press.
    await linked.click({ force: true });
    await expect(note(page)).toHaveText(`${k(2)}: already linked: blocked by.`);
    await findKey(page, `${ROAD}-1`);
    await expect(options(page).first()).toContainText('You can only read it');
    // The mark comes from GET /projects, which lists the archived projects a person reads, with their archivedAt (the MCP list leaves them out); the title search leaves them out, the exact key finds it.
    await findKey(page, `${OLD}-1`);
    await expect(options(page).first()).toContainText('Its project is archived');
    await checkAccessibility(page, 'the picker with refused results');
    // DSP-6 blocks DSP-8 blocks DSP-9 blocks DSP-7: "DSP-7 blocks DSP-6" would close the loop, which the server says, with its chain.
    await page.goto(`/issues/${k(7)}`);
    await expect(linkButton(page)).toBeVisible();
    await page.keyboard.press('l');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Tab');
    await findKey(page, k(6));
    await page.keyboard.press('Enter');
    await expect(note(page)).toContainText('Not linked: it would close a loop of blockers (');
    for (const n of [6, 7, 8, 9]) await expect(note(page)).toContainText(k(n));
    await expect(find(page)).toHaveValue(k(6));
    await context.close();
  });

  test('removes a link with focus moving on, puts it back with Undo, and both issues’ Activity say so', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, PIOTR);
    await page.goto(`/issues/${k(1)}`);
    const remove = section(page).getByRole('button', { name: `Remove the link to ${k(4)}` });
    // With a mouse, Remove is out of sight until its row is pointed at.
    await expect(remove).toHaveCSS('opacity', '0');
    await rowLink(page, k(4)).hover();
    await expect(remove).toHaveCSS('opacity', '1');
    await remove.click();
    await expect(rowLink(page, k(4))).toHaveCount(0);
    // It was the last row (Relates to): focus goes to the one before it, the last of Duplicated by.
    await expect(
      section(page).getByRole('button', { name: `Remove the link to ${k(6)}` }),
    ).toBeFocused();
    // The toast, as the board's flow finds it: the status that holds Dismiss.
    const toast = page
      .getByRole('status')
      .filter({ has: page.getByRole('button', { name: 'Dismiss' }) });
    await expect(toast).toContainText(`Removed the link to ${k(4)}.`);
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(rowLink(page, k(4))).toBeVisible();
    await expect(remove).toBeFocused();
    await expect(remove).not.toHaveAttribute('aria-disabled', 'true');
    // Said in the toast's status region as Undo is pressed, in the board's Undo pattern ("Moved DSP-6 back to To do."), not by the announcer.
    await expect(toast).toContainText(`The link to ${k(4)} is back.`);
    await expect(toast.getByRole('button', { name: 'Undo' })).toHaveCount(0);
    const lines = activity(page).locator(':scope > li');
    await expect(lines.nth(0)).toContainText(`${PIOTR.name} linked this issue: relates to ${k(4)}`);
    await expect(lines.nth(1)).toContainText(`${PIOTR.name} removed a link: relates to ${k(4)}`);
    await page.goto(`/issues/${k(4)}`);
    const other = activity(page).locator(':scope > li');
    await expect(other.nth(0)).toContainText(`${PIOTR.name} linked this issue: relates to ${k(1)}`);
    await expect(other.nth(1)).toContainText(`${PIOTR.name} removed a link: relates to ${k(1)}`);
    // The row whose other end is in the archived Old routes has no Remove.
    await expect(rowLink(page, `${OLD}-1`)).toBeVisible();
    await expect(
      section(page).getByRole('button', { name: `Remove the link to ${OLD}-1` }),
    ).toHaveCount(0);
    await context.close();
  });

  test('a Viewer reads the links with no button and no Remove, and sees no section on an issue without links', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, JAN);
    await page.goto(`/issues/${k(1)}`);
    await expect(rowLink(page, k(2))).toBeVisible();
    await expect(linkButton(page)).toHaveCount(0);
    await expect(section(page).getByRole('button', { name: /^Remove the link/ })).toHaveCount(0);
    await page.keyboard.press('l');
    await expect(find(page)).toHaveCount(0);
    await checkAccessibility(page, 'the section for a Viewer');
    await page.goto(`/issues/${k(10)}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(TITLES[9] ?? '');
    await expect(page.getByRole('heading', { level: 2, name: 'Linked issues' })).toHaveCount(0);
    await context.close();
  });

  test('an archived project’s issue shows its links read-only', async ({ browser }) => {
    const { context, page } = await as(browser, { email: 'anna@example.com', name: 'Anna K.' });
    await page.goto(`/issues/${OLD}-1`);
    await expect(rowLink(page, k(4))).toBeVisible();
    await expect(linkButton(page)).toHaveCount(0);
    await expect(section(page).getByRole('button', { name: /^Remove the link/ })).toHaveCount(0);
    await context.close();
  });

  test('the command menu’s verb opens the picker', async ({ browser }) => {
    const { context, page } = await as(browser, PIOTR);
    await page.goto(`/issues/${k(10)}`);
    await expect(linkButton(page)).toBeVisible();
    await page.keyboard.press('ControlOrMeta+k');
    const menu = page.getByRole('dialog', { name: 'Search or jump to' });
    await menu.getByRole('combobox').fill('link');
    await menu.getByRole('option', { name: new RegExp(`^Link ${k(10)} to an issue`) }).click();
    await expect(find(page)).toBeFocused();
    await context.close();
  });

  test('at 390 with touch: the picker from the button, Remove in sight, no sideways scroll; Remove in sight on a touch screen over 640 too', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, PIOTR, 390);
    await page.goto(`/issues/${k(1)}`);
    await expect(
      section(page).getByRole('button', { name: `Remove the link to ${k(2)}` }),
    ).toHaveCSS('opacity', '1');
    await linkButton(page).tap();
    await expect(find(page)).toBeFocused();
    // No key hints on a touch screen, (pointer: coarse).
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    await expect(section(page).locator('.hints')).toBeHidden();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await checkAccessibility(page, 'the section at 390');
    await context.close();
    // Over 640 the width rule no longer holds: Remove is in sight at rest by (hover: none) alone, as a tablet has it.
    const tablet = await as(browser, PIOTR, 900, { touch: true });
    await tablet.page.goto(`/issues/${k(1)}`);
    expect(await tablet.page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true);
    await expect(
      section(tablet.page).getByRole('button', { name: `Remove the link to ${k(2)}` }),
    ).toHaveCSS('opacity', '1');
    await tablet.context.close();
  });

  test('under reduced motion nothing moves when a link comes and goes', async ({ browser }) => {
    const { context, page } = await as(browser, PIOTR, 1440, { reducedMotion: 'reduce' });
    await page.goto(`/issues/${k(10)}`);
    await expect(linkButton(page)).toBeVisible();
    await page.keyboard.press('l');
    await findKey(page, k(3));
    await page.keyboard.press('Enter');
    await expect(rowLink(page, k(3))).toBeVisible();
    expect(await moving(page)).toEqual([]);
    await section(page)
      .getByRole('button', { name: `Remove the link to ${k(3)}` })
      .click();
    await expect(rowLink(page, k(3))).toHaveCount(0);
    expect(await moving(page)).toEqual([]);
    await context.close();
  });
});
