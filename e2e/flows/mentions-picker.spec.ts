import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// The @ picker (For you plan, Task 4b.3): in a private project's comment, @ offers the people who can read it (the assignee first), names a person of the organisation who cannot and never offers them, Enter inserts one mention that Backspace takes whole, Escape closes the picker only and keeps the typed text, ⌘/Ctrl Enter posts and the stored body holds the form with the person's id; the same in the description by E, and in the issue list's pane. At 1440 and at 390 with touch, light and dark. Every person and the project are new on each run, so the flow is safe when retried; it asserts on the named option, never on how many people match a few letters (other flows' people are on the same database).
const run = stampNow().toString(36);
const tail = run.slice(-6).toUpperCase();
const KEY = `MP${tail}`;
const ISSUE = `${KEY}-1`;
const PROJECT = `Dispatch ${run}`;
const TITLE = `Arrival window is off ${run}`;

type Person = { page: Page; id: string; name: string };

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  const answered = page.waitForResponse((response) => response.url().includes('/sign-in'));
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  expect((await answered).ok()).toBe(true);
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

async function person(browser: Browser, slug: string, name: string, options = {}): Promise<Person> {
  const page = await (await browser.newContext(options)).newPage();
  await signIn(page, `${slug}.${run}@example.com`, name);
  const me = (await (await page.request.get('/api/v1/me')).json()) as { user: { id: string } };
  return { page, id: me.user.id, name };
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function write(page: Page, method: 'post' | 'put', path: string, data: object) {
  const answer = await page.request[method](`/api/v1${path}`, { data, headers: origin(page) });
  expect(answer.ok(), `${path} answered ${answer.status()}`).toBe(true);
  return (await answer.json().catch(() => ({}))) as Record<string, unknown>;
}

const picker = (page: Page) => page.locator('app-mention-picker');
const option = (page: Page, name: string) =>
  picker(page).getByRole('option', { name, exact: true });

/** The picker is in the window with room to spare, and the page has no sideways scroll. */
async function expectFits(page: Page): Promise<void> {
  const box = (await picker(page).boundingBox())!;
  const width = page.viewportSize()!.width;
  expect(box.x).toBeGreaterThanOrEqual(8);
  expect(box.x + box.width).toBeLessThanOrEqual(width - 8);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
}

/** At rest (the composer's glide, a pane's rise and the panel's drop all ended, and the frame after them drawn; a line the glide carried out of the window is brought back a few frames later), the caret's line is in the window and the panel stands its 6 px under it or over it: never on the line, and never left where the line was. */
async function expectByLine(page: Page): Promise<void> {
  await expect(async () => {
    const { caret, panel, height } = await page.evaluate(async () => {
      // Every motion with an end (a spinner or a shimmer loops forever).
      const ending = document
        .getAnimations()
        .filter((each) => each.effect?.getComputedTiming().iterations !== Infinity);
      await Promise.all(ending.map((each) => each.finished.catch(() => undefined)));
      for (let frame = 0; frame < 2; frame++) await new Promise(requestAnimationFrame);
      const { top, bottom } = getSelection()!.getRangeAt(0).getBoundingClientRect();
      const box = document.querySelector('app-mention-picker')!.getBoundingClientRect();
      return {
        caret: { top, bottom },
        panel: { top: box.top, bottom: box.bottom },
        height: innerHeight,
      };
    });
    const under = panel.top - caret.bottom;
    const over = caret.top - panel.bottom;
    expect(
      caret.top >= 0 &&
        caret.bottom <= height &&
        (Math.abs(under - 6) <= 1 || Math.abs(over - 6) <= 1),
      `the panel ${JSON.stringify(panel)} against the caret's line ${JSON.stringify(caret)} in a window ${height} px high`,
    ).toBe(true);
  }).toPass({ timeout: 5_000 });
}

/** Opens the comment composer on the issue page and answers its text; `atFoot`, with the closed field at the window's foot, so the opening glide carries the typed line below the window. */
async function composer(page: Page, atFoot = false): Promise<Locator> {
  await page.goto(`/issues/${ISSUE}`);
  await expect(page.getByRole('list', { name: 'Activity' })).toBeVisible();
  const button = page
    .locator('app-comment-composer')
    .getByRole('button', { name: /^Write (a|the first) comment/ });
  if (atFoot) await button.evaluate((el) => el.scrollIntoView({ block: 'end' }));
  // By the keyboard: a tap or a click would leave the pointer over the toolbar that takes the button's place, and its tooltip over a picker that opens above the caret.
  await button.focus();
  await page.keyboard.press('Enter');
  const text = page.locator('app-comment-composer .ProseMirror');
  await expect(text).toBeFocused();
  return text;
}

test('@ offers the readers, names the others, and inserts one mention in a comment, the description and the pane', async ({
  browser,
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  const ewa = await person(browser, 'ewa', `Ewa ${run}`);
  const piotr = await person(browser, 'piotr', `Piotr ${run}`, {
    viewport: { width: 1440, height: 900 },
  });
  const olek = await person(browser, 'olek', `Olek ${run}`);
  // A private project: Ewa and Piotr read it, Olek is in the organisation and does not.
  await write(page, 'post', '/projects', {
    key: KEY,
    name: PROJECT,
    template: 'software',
    visibility: 'private',
  });
  for (const member of [ewa, piotr])
    await write(page, 'put', `/projects/${KEY}/members/${member.id}`, { role: 'Member' });
  await write(page, 'post', `/projects/${KEY}/issues`, {
    title: TITLE,
    description: 'Steps.',
    assigneeId: ewa.id,
  });

  const me = piotr.page;
  const text = await composer(me);
  await me.keyboard.type('Can you check this, @ew');
  await expect(option(me, ewa.name)).toHaveAttribute('aria-selected', 'true');
  await expect(picker(me).locator('.head')).toHaveText(`People who can read ${PROJECT}`);
  await expect(text).toBeFocused();
  await expectByLine(me);
  // Enter inserts her as one mention and a space; Backspace twice takes the space, then the whole mention.
  await me.keyboard.press('Enter');
  await expect(picker(me)).toHaveCount(0);
  await expect(text.locator('.wl-mention')).toHaveText(`@${ewa.name}`);
  await me.keyboard.press('Backspace');
  await me.keyboard.press('Backspace');
  await expect(text.locator('.wl-mention')).toHaveCount(0);
  // The space typed before the @ is still there.
  await expect(text).toHaveText('Can you check this,');
  await me.keyboard.type('@ew');
  await me.keyboard.press('Tab');
  await expect(text.locator('.wl-mention')).toHaveText(`@${ewa.name}`);

  // The run's stamp starts a word of each of this run's names: Ewa and Piotr are offered, Olek named and not offered.
  await me.keyboard.type(`and @${run}`);
  await expect(option(me, piotr.name)).toBeVisible();
  await expect(option(me, ewa.name)).toBeVisible();
  await expect(option(me, olek.name)).toHaveCount(0);
  await expect(
    picker(me).getByText(`${olek.name} cannot open ${PROJECT} and is not offered.`),
  ).toBeVisible();
  // A press on its heading or a quiet line keeps the caret in the text and the picker open.
  for (const line of [
    picker(me).locator('.head'),
    picker(me).getByText(`${olek.name} cannot open ${PROJECT} and is not offered.`),
  ]) {
    await line.click();
    await expect(text).toBeFocused();
    await expect(picker(me)).toBeVisible();
  }
  await expectFits(me);
  await checkAccessibility(me, 'the @ picker in a comment');
  await me.emulateMedia({ colorScheme: 'light' });
  // Escape closes the picker only: the typed text stays, the composer stays open with the caret.
  await me.keyboard.press('Escape');
  await expect(picker(me)).toHaveCount(0);
  await expect(text).toBeFocused();
  await expect(text).toContainText(`and @${run}`);
  for (let left = `@${run}`.length; left > 0; left--) await me.keyboard.press('Backspace');
  await me.keyboard.type('today.');
  const posted = me.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().includes(`/issues/${ISSUE}/comments`),
  );
  await me.keyboard.press('ControlOrMeta+Enter');
  expect((await posted).ok()).toBe(true);
  const activity = (await (await me.request.get(`/api/v1/issues/${ISSUE}/activity`)).json()) as {
    items: { type: string; body?: string }[];
  };
  expect(activity.items.find((item) => item.type === 'comment')?.body).toBe(
    `Can you check this, [@${ewa.name}](mention:user/${ewa.id}) and today.`,
  );

  // The description by E: the pointer chooses Ewa; the save stores the form.
  await me.getByRole('heading', { level: 2, name: 'Description' }).click();
  await me.keyboard.press('e');
  const description = me.locator('app-description-card .ProseMirror');
  await expect(description).toBeFocused();
  await me.keyboard.press('ControlOrMeta+End');
  await me.keyboard.type(' Ask @ew');
  await expect(option(me, ewa.name)).toBeVisible();
  await expectByLine(me);
  await option(me, ewa.name).click();
  await expect(description).toBeFocused();
  await expect(description.locator('.wl-mention')).toHaveText(`@${ewa.name}`);
  const saved = me.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' && response.url().endsWith(`/issues/${ISSUE}`),
  );
  await me.keyboard.press('ControlOrMeta+Enter');
  expect((await saved).ok()).toBe(true);
  const issue = (await (await me.request.get(`/api/v1/issues/${ISSUE}`)).json()) as {
    description: string;
  };
  expect(issue.description).toBe(`Steps. Ask [@${ewa.name}](mention:user/${ewa.id})`);

  // The issue list's pane: the same picker in its composer, Escape closing the picker only, the pane staying open.
  await me.goto(`/projects/${KEY}/issues`);
  await me.locator(`a[data-peek="${ISSUE}"]`).click();
  const pane = me.getByRole('region', { name: /^Preview of / });
  await expect(pane.locator('h2.title')).toHaveText(TITLE);
  await pane
    .locator('app-comment-composer')
    .getByRole('button', { name: /^Write (a|the first) comment/ })
    .click();
  const inPane = pane.locator('app-comment-composer .ProseMirror');
  await expect(inPane).toBeFocused();
  await me.keyboard.type('@ol');
  await expect(picker(me)).toBeVisible();
  await expectByLine(me);
  // The pane's body scrolls inside itself, a scroll the overlay does not hear: the panel goes with the line.
  const scrolled = await pane
    .locator('.body')
    .first()
    .evaluate((body) => {
      body.scrollBy(0, 40);
      return body.scrollTop;
    });
  expect(scrolled).toBeGreaterThan(0);
  await expectByLine(me);
  await me.keyboard.press('Escape');
  await expect(picker(me)).toHaveCount(0);
  await expect(pane).toBeVisible();
  await expect(inPane).toBeFocused();
  await expect(inPane).toHaveText('@ol');

  // At 390 with touch, light and dark: the picker by the caret, in the window, no sideways scroll, a row chosen by a tap.
  for (const colorScheme of ['light', 'dark'] as const) {
    const narrow = await person(browser, 'piotr', piotr.name, {
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      colorScheme,
    });
    const small = await composer(narrow.page, true);
    await narrow.page.keyboard.type('@ew');
    await expect(option(narrow.page, ewa.name)).toBeVisible();
    await expectFits(narrow.page);
    // Typed as the composer glides open from the window's foot: the line is brought back into the window, and the panel ends by it.
    await expectByLine(narrow.page);
    // The page scrolled a little under the open picker (the night run's case): the panel goes with the line.
    const moved = await narrow.page.evaluate(() => {
      const before = scrollY;
      scrollBy(0, 5);
      if (scrollY === before) scrollBy(0, -5);
      return scrollY - before;
    });
    expect(moved).not.toBe(0);
    await expectByLine(narrow.page);
    // A tap on a row chooses it, the caret staying in the text.
    await option(narrow.page, ewa.name).tap();
    await expect(picker(narrow.page)).toHaveCount(0);
    await expect(small.locator('.wl-mention')).toHaveText(`@${ewa.name}`);
    await expect(small).toBeFocused();
    await narrow.page.context().close();
  }
  for (const each of [ewa, piotr, olek]) await each.page.context().close();
});
