import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';
import { stampNow } from '../stamp.js';

// For you in the shell and its page (For you plan, delivery 2a): another person's acts light the mark on the sidebar's For you row, the page says in words what needs the person and what moved on what they follow, the mark goes once the page was shown, a return to the tab lights it again, a row goes to the issue's page (Enter; a click opens the pane) and Back keeps the row's place, a reload empties On what you follow; a business reader sees only ideas, a person with nothing the calm page; no count anywhere. The pane (delivery 2b): a click opens it, J and K walk the drawn order with each row turning quiet in place, R answers in the pane and the row says so, Send to likewise, Escape closes it. Every person is new on each run and every title carries the run's stamp, so the flow never meets another flow's rows and is safe when retried.
const run = stampNow().toString(36);
const tail = run.slice(-6).toUpperCase();

type Person = { page: Page; id: string; name: string };

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

/** The contexts this file's tests open, closed after each test: a worker's browser would otherwise carry and trace them through a night run (issue-delete hang, 2026-12-13). */
const opened: BrowserContext[] = [];
test.afterEach(async () => {
  for (const context of opened.splice(0)) await context.close();
});

async function person(browser: Browser, slug: string, name: string, options = {}): Promise<Person> {
  const context = await browser.newContext(options);
  opened.push(context);
  const page = await context.newPage();
  await signIn(page, `${slug}.${run}@example.com`, name);
  const me = (await (await page.request.get('/api/v1/me')).json()) as { user: { id: string } };
  return { page, id: me.user.id, name };
}

/** A write through the API as the page's person, waiting for its answer. */
async function send(page: Page, path: string, data: object, ok: readonly number[] = [200, 201]) {
  const answer = await page.request.post(`/api/v1${path}`, {
    data,
    headers: { origin: new URL(page.url()).origin },
  });
  expect(ok, `${path} answered ${answer.status()}`).toContain(answer.status());
  return (await answer.json().catch(() => ({}))) as Record<string, unknown>;
}

/** Archives a project at the end, as the other flows do. */
async function archive(page: Page, key: string): Promise<void> {
  const project = (await (await page.request.get(`/api/v1/projects/${key}`)).json()) as {
    configVersion: number;
  };
  await send(page, `/projects/${key}/archive`, { version: project.configVersion }, [200, 201, 204]);
}

/** The text a person reads, less every time (each in its own <time>): no digit and no number word may be left. */
const countless = async (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((nodes) =>
    nodes.map((node) => {
      const copy = node.cloneNode(true) as HTMLElement;
      for (const time of copy.querySelectorAll('time')) time.remove();
      return copy.textContent ?? '';
    }),
  );
const NUMBER =
  /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|hundred)\b/i;
async function expectNoCount(page: Page): Promise<void> {
  for (const text of await countless(
    page,
    'aside a[href="/for-you"], .top-line a[href="/for-you"], h1, h2, .showing, .calm .wl-lead, .note',
  ))
    expect(text).not.toMatch(NUMBER);
  expect(await page.title()).not.toMatch(NUMBER);
}

const sidebarRow = (page: Page) => page.locator('aside a[href="/for-you"]');
const mark = (page: Page) => sidebarRow(page).getByRole('img', { name: 'Something new for you' });
const part = (page: Page, name: string) => page.getByRole('list', { name });
const row = (page: Page, title: string) => page.locator('li.wl-row', { hasText: title });

async function openForYou(page: Page): Promise<void> {
  const looked = page.waitForResponse(
    (response) => response.url().endsWith('/me/for-you/look') && response.ok(),
  );
  await sidebarRow(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
  await looked;
}

test('For you: the mark, the page in words, the visit kept on a return, a reload, an Ideas reader and the calm page', async ({
  browser,
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 1440, height: 900 });
  // The organisation's Owner makes the project everyone reads, and the Ideas board (one per organisation, found when it exists).
  await signIn(page, 'anna@example.com', 'Anna K.');
  const KEY = `F${tail}`;
  await send(page, '/projects', {
    key: KEY,
    name: `Dispatch ${run}`,
    template: 'software',
    visibility: 'organisation',
  });
  const board = await send(
    page,
    '/projects',
    { key: 'IDEA', name: 'Ideas', template: 'ideas' },
    [201, 409],
  );
  if ('code' in board) expect(board.code).toBe('ideas_board_exists');
  const ideas = (await (await page.request.get('/api/v1/ideas')).json()) as {
    project: { key: string };
  };

  // Not another Anna: issue-details.spec.ts types "Anna" into the assignee's search on the same database and expects one person.
  const ewa = await person(browser, 'ewa', `Ewa ${run}`);
  const piotr = await person(browser, 'piotr', `Piotr ${run}`);
  const [RETRY, PAD, GATE] = [
    `Retry queue stalls after a restart ${run}`,
    `Signature pad draws offset ${run}`,
    `Gate camera reads plates at night ${run}`,
  ];
  // Ewa's own issue, assigned to her, and one she only reported.
  const retry = await send(ewa.page, `/projects/${KEY}/issues`, {
    title: RETRY,
    assigneeId: ewa.id,
  });
  const gate = await send(ewa.page, `/projects/${KEY}/issues`, { title: GATE });
  // Piotr comments on hers, gives her a new one and comments on the one she reported.
  await send(piotr.page, `/issues/${retry.key}/comments`, {
    body: `Can you check the lock on the tablets? ${run}`,
  });
  const pad = await send(piotr.page, `/projects/${KEY}/issues`, {
    title: PAD,
    assigneeId: ewa.id,
  });
  await send(piotr.page, `/issues/${gate.key}/comments`, {
    body: `Works under the new lamps ${run}`,
  });

  // Ewa comes back: the probe on load lights the mark; never a number.
  const you = ewa.page;
  await you.clock.install();
  await you.setViewportSize({ width: 1440, height: 900 });
  const probed = you.waitForResponse((response) => response.url().endsWith('/me/for-you/new'));
  await you.goto('/');
  await probed;
  await expect(mark(you)).toBeVisible();
  await expect(sidebarRow(you)).toHaveText('For you');
  await expectNoCount(you);

  // The page says in words why each row is there; the mark goes once it was shown.
  await openForYou(you);
  await expect(you).toHaveTitle('For you – wilco');
  await expect(you.locator('h1')).toBeFocused();
  const needs = part(you, 'Needs you');
  await expect(row(you, RETRY).locator('.why')).toHaveText(
    `${piotr.name} commented: “Can you check the lock on the tablets? ${run}”`,
  );
  await expect(row(you, PAD).locator('.why')).toHaveText(
    `${piotr.name} created it and assigned it to you`,
  );
  await expect(needs.locator('li', { hasText: RETRY })).toHaveCount(1);
  await expect(needs.locator('li', { hasText: PAD })).toHaveCount(1);
  await expect(
    part(you, 'On what you follow').locator('li', { hasText: GATE }).locator('.why'),
  ).toHaveText(`${piotr.name} commented: “Works under the new lamps ${run}”`);
  await expect(mark(you)).toHaveCount(0);
  await expectNoCount(you);
  await checkAccessibility(you, 'For you with both parts and the sidebar');
  const order = await you.locator('li.wl-row app-issue-key').allTextContents();

  // Piotr comments again; a return to the tab, more than a minute later, lights the mark again.
  await send(piotr.page, `/issues/${retry.key}/comments`, { body: `Any news? ${run}` });
  await you.clock.fastForward('01:05');
  const again = you.waitForResponse((response) => response.url().endsWith('/me/for-you/new'));
  await you.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await again;
  await expect(mark(you)).toBeVisible();

  // Enter on a row goes to the issue's page (a click opens the pane); Back returns to the visit, the row quiet and in its place.
  await row(you, RETRY).getByRole('link', { name: RETRY }).press('Enter');
  await expect(you.getByRole('heading', { level: 1 })).toHaveText(RETRY);
  await you.goBack();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeFocused();
  await expect(row(you, RETRY)).not.toHaveClass(/unread/);
  await expect(row(you, PAD)).toHaveClass(/unread/);
  await expect(you.locator('li.wl-row app-issue-key')).toHaveText(order);
  await expect(part(you, 'On what you follow').locator('li', { hasText: GATE })).toHaveCount(1);

  // A reload starts a new visit from the stamped look: what she follows was there for one look.
  await you.reload();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
  await expect(row(you, PAD)).toBeVisible();
  await expect(you.locator('li.wl-row', { hasText: GATE })).toHaveCount(0);

  // A row carried over from before the look, opened in this visit: Back finds it in its place, quiet.
  const seen = you.waitForResponse(
    (response) => response.url().endsWith(`/issues/${String(pad.key)}/seen`) && response.ok(),
  );
  await row(you, PAD).getByRole('link', { name: PAD }).press('Enter');
  await expect(you.getByRole('heading', { level: 1 })).toHaveText(PAD);
  await seen;
  await you.goBack();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeFocused();
  await expect(row(you, PAD)).toBeVisible();
  await expect(row(you, PAD)).not.toHaveClass(/unread/);

  // Olek reads the Ideas board only: an idea he owns, set At risk, and nothing else.
  const olek = await person(browser, 'olek', `Olek ${run}`);
  const IDEA = `Depot handover on a tablet ${run}`;
  const idea = await send(page, `/projects/${ideas.project.key}/issues`, {
    title: IDEA,
    assigneeId: olek.id,
  });
  await send(page, `/issues/${idea.key}/updates`, {
    health: 'at_risk',
    body: `The pad draws off-centre ${run}`,
  });
  await openForYou(olek.page);
  await expect(row(olek.page, IDEA).locator('.why')).toContainText(
    `set it to At risk: “The pad draws off-centre ${run}”`,
  );
  await expect(row(olek.page, IDEA).locator('a')).toHaveAttribute('href', `/issues/${idea.key}`);
  for (const href of await olek.page
    .locator('li.wl-row a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? '')))
    expect(href).toMatch(new RegExp(`^/issues/${ideas.project.key}-`));
  await expectNoCount(olek.page);

  // Tom has nothing: the calm stage (empty-states take A), its heading and lead, no since-line and no parts.
  const tom = await person(browser, 'tom', `Tom ${run}`);
  await openForYou(tom.page);
  await expect(tom.page.locator('.calm h2')).toHaveText('Nothing needs you');
  await expect(tom.page.locator('.calm .wl-lead')).toHaveText(
    'Mentions, reviews and issues given to you show here.',
  );
  await expect(tom.page.locator('.showing, .parts')).toHaveCount(0);
  await expectNoCount(tom.page);
  await checkAccessibility(tom.page, 'For you, calm');

  // The Owner's project is archived at the end, as the other flows do.
  await archive(page, KEY);
});

test('For you at 390 × 844 with touch: the slim top line’s button, no sideways scroll, a tap to the issue and Back, reduced motion', async ({
  browser,
  page,
}) => {
  await signIn(page, 'anna@example.com', 'Anna K.');
  const KEY = `G${tail}`;
  await send(page, '/projects', {
    key: KEY,
    name: `Depot floor ${run}`,
    template: 'software',
    visibility: 'organisation',
  });
  const maja = await person(browser, 'maja', `Maja ${run}`, {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  const jan = await person(browser, 'jan', `Jan ${run}`);
  const BAY = `Bay screen shows the previous van ${run}`;
  await send(jan.page, `/projects/${KEY}/issues`, { title: BAY, assigneeId: maja.id });

  const you = maja.page;
  const probed = you.waitForResponse((response) => response.url().endsWith('/me/for-you/new'));
  await you.goto('/');
  await probed;
  const slim = you.locator('.top-line a[href="/for-you"]');
  await expect(slim.getByRole('img', { name: 'Something new for you' })).toBeVisible();
  const looked = you.waitForResponse((response) => response.url().endsWith('/me/for-you/look'));
  await slim.tap();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
  await looked;
  await expect(slim.getByRole('img', { name: 'Something new for you' })).toHaveCount(0);
  await expect(row(you, BAY).locator('.why')).toHaveText(
    `${jan.name} created it and assigned it to you`,
  );
  // Reduced motion: the rows arrive without a fade.
  const fade = await you
    .locator('.parts')
    .evaluate((node) => parseFloat(getComputedStyle(node).animationDuration) * 1000);
  expect(fade).toBeLessThan(1);
  const sideways = () =>
    you.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await sideways()).toBeLessThanOrEqual(0);
  await expectNoCount(you);
  await checkAccessibility(you, 'For you at 390');

  await row(you, BAY).getByRole('link', { name: BAY }).tap();
  await expect(you.getByRole('heading', { level: 1 })).toHaveText(BAY);
  await you.goBack();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeFocused();
  await expect(row(you, BAY)).not.toHaveClass(/unread/);
  expect(await sideways()).toBeLessThanOrEqual(0);

  await archive(page, KEY);
});

const pane = (page: Page) => page.getByRole('region', { name: /^Preview of / });
const peekOf = (page: Page) => new URL(page.url()).searchParams.get('peek');
const opener = (page: Page, key: string) => page.locator(`li.wl-row a[data-peek="${key}"]`);
/** Each row's top and height: a row that moved, jumped or changed its height shows here. */
const boxes = (page: Page) =>
  page.locator('li.wl-row').evaluateAll((rows) =>
    rows.map((each) => {
      const box = each.getBoundingClientRect();
      return [Math.round(box.top), Math.round(box.height)];
    }),
  );

// For you plan, task 2b.4: the issue preview's pane on For you, at 1440 in light and 1100 in dark with reduced motion.
for (const [width, colorScheme] of [
  [1440, 'light'],
  [1100, 'dark'],
] as const)
  test(`For you with the pane at ${width}, ${colorScheme}: a click opens it, J and K walk in place, R answers, Send to, Escape`, async ({
    browser,
    page,
  }) => {
    test.slow();
    const reduced = colorScheme === 'dark';
    await signIn(page, 'anna@example.com', 'Anna K.');
    const KEY = `P${tail}${width === 1440 ? 'L' : 'D'}`;
    await send(page, '/projects', {
      key: KEY,
      name: `Dispatch pane ${run} ${width}`,
      template: 'software',
      visibility: 'organisation',
    });
    // Not another Anna: issue-details.spec.ts types "Anna" into the assignee's search on the same database and expects one person.
    const ewa = await person(browser, `ewa-pane-${width}`, `Ewa ${run}`, {
      viewport: { width, height: 900 },
      colorScheme,
      ...(reduced ? { reducedMotion: 'reduce' } : {}),
    });
    const piotr = await person(browser, `piotr-pane-${width}`, `Piotr ${run}`);
    // Piotr gives Ewa three issues, then asks on the first at length, so its reason wraps; she has not looked yet.
    const given: Record<string, unknown>[] = [];
    for (const title of ['Retry queue stalls', 'Signature pad offset', 'Bay screen lags'])
      given.push(
        await send(piotr.page, `/projects/${KEY}/issues`, {
          title: `${title} ${run}`,
          assigneeId: ewa.id,
        }),
      );
    await send(piotr.page, `/issues/${String(given[0]?.['key'])}/comments`, {
      body: `Seen again on the depot's older tablets this morning, after the night shift's restart: the queue holds the photos but never sends them until the driver signs out and in again. Can you check the lock? ${run}`,
    });

    const you = ewa.page;
    let reads = 0;
    you.on('request', (request) => {
      if (request.method() === 'GET' && /\/me\/for-you(\?|$)/.test(request.url())) reads += 1;
    });
    await openForYou(you);
    const links = you.locator('li.wl-row a[data-peek]');
    await expect(links).toHaveCount(3);
    const keys = await links.evaluateAll((each) =>
      each.map((link) => (link as HTMLElement).dataset['peek'] ?? ''),
    );
    const titles = await links.allTextContents();
    const [first = '', second = ''] = keys;
    const [firstTitle = '', secondTitle = ''] = titles.map((title) => title.trim());
    /** Nothing moves but the logo's own beacon, which rings at full motion on every page, and at full motion the Connect button's waves, which loop until the person connects an assistant; under reduced motion they stand still and count. */
    const still = async () =>
      (await moving(you)).filter((name) => name !== 'wl-beacon' && (reduced || name !== 'wl-send'));

    // With the pane open the list is narrower and each row takes the form its room gives it, words whole (the owner's choice, 2026-12-01); only the pane's own key hint shows, the page's fading out.
    const closed = await boxes(you);
    const hint = you.locator('.since .hint');
    await expect(hint).toHaveCSS('opacity', '1');

    // A click opens the pane on the first row, which turns quiet in place.
    await opener(you, first).click();
    await expect(pane(you).locator('h2.title')).toHaveText(firstTitle);
    expect(peekOf(you)).toBe(first);
    await expect(opener(you, first)).toHaveAttribute('aria-current', 'true');
    await expect(opener(you, first).locator('xpath=..')).not.toHaveClass(/unread/);
    await expect.poll(still).toEqual([]);
    await expect(hint).toHaveCSS('opacity', '0');
    await expect(pane(you).locator('.walk')).toBeVisible();
    // Beside the pane every title is whole: nothing is cut with an ellipsis.
    expect(
      await you
        .locator('li.wl-row .title')
        .evaluateAll(
          (titles) => titles.filter((title) => title.scrollWidth > title.clientWidth + 1).length,
        ),
    ).toBe(0);
    // The rows as they stand beside the pane: no act may move one from here.
    const drawn = await boxes(you);

    // J and K walk the drawn order, focus on the walked row, each turning quiet where it stands.
    await expect(opener(you, first)).toBeFocused();
    await you.keyboard.press('j');
    await expect.poll(() => peekOf(you)).toBe(second);
    await expect(pane(you).locator('h2.title')).toHaveText(secondTitle);
    await expect(opener(you, second)).toBeFocused();
    await expect(opener(you, second).locator('xpath=..')).not.toHaveClass(/unread/);
    await expect.poll(still).toEqual([]);
    expect(await boxes(you)).toEqual(drawn);
    await you.keyboard.press('k');
    await expect.poll(() => peekOf(you)).toBe(first);
    await expect(pane(you).locator('h2.title')).toHaveText(firstTitle);
    await expect(opener(you, first)).toBeFocused();
    await checkAccessibility(you, `For you with the pane at ${width}, ${colorScheme}`);

    // R puts the caret in the pane's comment; Escape in the empty composer leaves the pane open, focus in it.
    const composing = pane(you).locator('app-comment-composer :focus');
    await you.keyboard.press('r');
    await expect(composing).toHaveCount(1);
    await you.keyboard.press('Escape');
    // The composer closes back to its "Write a comment", in the pane, which stays open.
    await expect(pane(you).locator('app-comment-composer button.write')).toBeFocused();
    await expect(pane(you)).toBeVisible();
    expect(peekOf(you)).toBe(first);

    // From the row again, R and ⌘/Ctrl Enter post: the row says so in place, no toast, focus on the pane's title.
    await opener(you, first).focus();
    await you.keyboard.press('r');
    await expect(composing).toHaveCount(1);
    await you.keyboard.type(`On it ${run}`);
    const posted = you.waitForResponse(
      (response) =>
        response.url().endsWith(`/issues/${first}/comments`) &&
        response.request().method() === 'POST',
    );
    await you.keyboard.press('ControlOrMeta+Enter');
    expect((await posted).ok()).toBe(true);
    await expect(opener(you, first).locator('xpath=..').locator('.why .acted')).toHaveText(
      /^You commented at \d\d:\d\d$/,
    );
    await expect(pane(you).locator('h2.title')).toBeFocused();
    await expect(you.locator('app-toasts .toast')).toHaveCount(0);

    // J from the pane walks on; Send to in the pane: "You sent it to …".
    await you.keyboard.press('j');
    await expect.poll(() => peekOf(you)).toBe(second);
    await expect(pane(you).locator('h2.title')).toHaveText(secondTitle);
    const sendTo = pane(you).getByRole('button', { name: /^Send to / });
    const target = ((await sendTo.textContent()) ?? '').replace(/^\s*Send to\s*/, '').trim();
    const moved = you.waitForResponse(
      (response) =>
        response.url().endsWith(`/issues/${second}/transition`) &&
        response.request().method() === 'POST',
    );
    await sendTo.click();
    expect((await moved).ok()).toBe(true);
    await expect(opener(you, second).locator('xpath=..').locator('.why .acted')).toHaveText(
      new RegExp(`^You sent it to ${target} at \\d\\d:\\d\\d$`),
    );

    // Piotr moves the third row's issue after the page was drawn; Ewa changes only its priority in the pane: her row says she changed it, never his move as hers (review 1).
    const third = keys[2] ?? '';
    const { statuses } = (await (
      await piotr.page.request.get(`/api/v1/projects/${KEY}`)
    ).json()) as {
      statuses: { id: string; name: string }[];
    };
    const { version } = (await (
      await piotr.page.request.get(`/api/v1/issues/${third}`)
    ).json()) as {
      version: number;
    };
    await send(piotr.page, `/issues/${third}/transition`, {
      version,
      toStatusId: statuses.find((status) => status.name === 'In progress')?.id,
    });
    await opener(you, second).focus();
    await you.keyboard.press('j');
    await expect.poll(() => peekOf(you)).toBe(third);
    const details = pane(you).getByRole('complementary', { name: 'Details' });
    await details.getByRole('button', { name: /^Priority: / }).click();
    const prioritised = you.waitForResponse(
      (response) =>
        response.url().endsWith(`/issues/${third}`) && response.request().method() === 'PATCH',
    );
    await you
      .getByRole('option', { name: /^High$/ })
      .first()
      .click();
    expect((await prioritised).ok()).toBe(true);
    await expect(opener(you, third).locator('xpath=..').locator('.why .acted')).toHaveText(
      /^You changed it at \d\d:\d\d$/,
    );

    // Nothing moved, nothing left, nothing was read again.
    await expect.poll(still).toEqual([]);
    expect(await boxes(you)).toEqual(drawn);
    expect(
      await links.evaluateAll((each) => each.map((link) => (link as HTMLElement).dataset['peek'])),
    ).toEqual(keys);
    expect(reads).toBe(1);

    // Escape closes the pane by the preview's ladder; focus on the row.
    await you.keyboard.press('Escape');
    await expect.poll(() => peekOf(you)).toBeNull();
    await expect(opener(you, third)).toBeFocused();
    await expect(pane(you)).toBeHidden();
    // And when it closes, every row is where it was and as high as it was.
    expect(await boxes(you)).toEqual(closed);

    await archive(page, KEY);
  });

// For you plan, task 4c.4: a question in a comment waits through an open and the next look until it is answered, a second is released with X and comes back with Undo, "Nothing to answer" stands beside the comment that asked, a description mention clears when opened. At 1440 with reduced motion.
test('For you, a mention that waits: through an open and the next look, answered with R, released with X and Undo, a description mention cleared by opening', async ({
  browser,
  page,
}) => {
  test.slow();
  await signIn(page, 'anna@example.com', 'Anna K.');
  const KEY = `M${tail}`;
  await send(page, '/projects', {
    key: KEY,
    name: `Dispatch asks ${run}`,
    template: 'software',
    visibility: 'organisation',
  });
  // Not another Anna: issue-details.spec.ts types "Anna" into the assignee's search on the same database and expects one person.
  const ewa = await person(browser, 'ewa-asks', `Ewa ${run}`, {
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  const piotr = await person(browser, 'piotr-asks', `Piotr ${run}`);
  const named = `[@${ewa.name}](mention:user/${ewa.id})`;
  const [ASK, SECOND, DESC] = [
    `Tablet lock after a restart ${run}`,
    `Scanner battery report ${run}`,
    `Bay screen handover notes ${run}`,
  ];
  // Piotr asks Ewa on two issues (the second, older ask first) and names her in a third's description.
  const second = await send(piotr.page, `/projects/${KEY}/issues`, { title: SECOND });
  await send(piotr.page, `/issues/${String(second.key)}/comments`, {
    body: `${named} is the report right? ${run}`,
  });
  const desc = await send(piotr.page, `/projects/${KEY}/issues`, {
    title: DESC,
    description: `For ${named} to read before Friday.`,
  });
  const ask = await send(piotr.page, `/projects/${KEY}/issues`, { title: ASK });
  await send(piotr.page, `/issues/${String(ask.key)}/comments`, {
    body: `${named} can you check the lock on the tablets? ${run}`,
  });
  const [askKey, secondKey, descKey] = [String(ask.key), String(second.key), String(desc.key)];

  // Ewa looks: the asks first, newest first, each saying who mentioned her and what was asked.
  const you = ewa.page;
  await openForYou(you);
  const needs = part(you, 'Needs you');
  await expect(needs.locator('li app-issue-key')).toHaveText([askKey, secondKey, descKey]);
  await expect(row(you, ASK).locator('.why')).toHaveText(
    `${piotr.name} mentioned you: “can you check the lock on the tablets? ${run}”`,
  );
  await expect(row(you, DESC).locator('.why')).toHaveText(
    `${piotr.name} mentioned you in the description`,
  );
  await expectNoCount(you);
  await checkAccessibility(you, 'For you with mentions');

  // Opened in the pane, the ask waits: the row says since when, with Nothing to answer, as does the comment in the pane.
  await opener(you, askKey).click();
  await expect(pane(you).locator('h2.title')).toHaveText(ASK);
  await expect(row(you, ASK).locator('.why')).toContainText(
    new RegExp(`Waiting on your answer since \\d\\d:\\d\\d\\s*·\\s*${piotr.name}\\s+mentioned you`),
  );
  await expect(row(you, ASK).getByRole('button', { name: 'Nothing to answer' })).toBeVisible();
  await expect(row(you, ASK)).toHaveClass(/unread/);
  await expect(
    pane(you).locator('li[appCommentEntry]').getByRole('button', { name: 'Nothing to answer' }),
  ).toBeVisible();
  await checkAccessibility(you, 'For you with a waiting mention and the pane');
  // The description mention clears when opened.
  await opener(you, descKey).click();
  await expect(pane(you).locator('h2.title')).toHaveText(DESC);
  await expect(row(you, DESC)).not.toHaveClass(/unread/);
  await you.keyboard.press('Escape');
  await expect.poll(() => peekOf(you)).toBeNull();

  // The next look (a new app session): the opened ask still waits, the unopened one carries over, the description mention is gone.
  let looked = you.waitForResponse((response) => response.url().endsWith('/me/for-you/look'));
  await you.reload();
  await looked;
  await expect(row(you, ASK).locator('.why')).toContainText('Waiting on your answer since');
  await expect(row(you, SECOND).locator('.why')).toHaveText(
    `${piotr.name} mentioned you: “is the report right? ${run}”`,
  );
  await expect(you.locator('li.wl-row', { hasText: DESC })).toHaveCount(0);

  // X on the second row says there is nothing to answer, in place, with the toast; its Undo brings the ask back.
  const link = opener(you, secondKey);
  await link.focus();
  let released = you.waitForResponse(
    (response) => response.url().endsWith(`/issues/${secondKey}/release`) && response.ok(),
  );
  await you.keyboard.press('x');
  await released;
  await expect(row(you, SECOND).locator('.why .acted')).toHaveText(
    /^You said there was nothing to answer at \d\d:\d\d$/,
  );
  const toast = you.getByRole('status').filter({ hasText: `Nothing to answer on ${secondKey}.` });
  await expect(toast).toBeVisible();
  released = you.waitForResponse(
    (response) => response.url().endsWith(`/issues/${secondKey}/release/undo`) && response.ok(),
  );
  await toast.getByRole('button', { name: 'Undo' }).click();
  await released;
  await expect(row(you, SECOND).locator('.why .acted')).toHaveCount(0);
  await expect(row(you, SECOND).locator('.why')).toHaveText(
    `${piotr.name} mentioned you: “is the report right? ${run}”`,
  );
  await expect(link).toBeFocused();

  // On the issue's page, "Nothing to answer" stands beside the comment that asked.
  await link.press('Enter');
  await expect(you.getByRole('heading', { level: 1 })).toHaveText(SECOND);
  await expect(
    you.locator('li[appCommentEntry]', { hasText: 'is the report right?' }).getByRole('button', {
      name: 'Nothing to answer',
    }),
  ).toBeVisible();
  await checkAccessibility(you, 'the issue page with Nothing to answer beside a comment');
  await you.goBack();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeFocused();

  // R and ⌘/Ctrl Enter in the pane answer the ask: the row says so, and the next look drops it.
  // R pressed while the pane still reads the issue (its answer held here) waits for the comment row and puts the caret in it once it is drawn (for-you-page.ts, `pendingReply`).
  let release = () => undefined as void;
  const held = new Promise<void>((done) => (release = done));
  await you.route(`**/api/v1/issues/${askKey}`, async (route) => {
    await held;
    await route.continue();
  });
  await opener(you, askKey).click();
  await expect(pane(you)).toBeVisible();
  await opener(you, askKey).focus();
  await you.keyboard.press('r');
  await expect(pane(you).locator('app-comment-composer')).toHaveCount(0);
  release();
  await expect(pane(you).locator('h2.title')).toHaveText(ASK);
  await expect(pane(you).locator('app-comment-composer :focus')).toHaveCount(1);
  await you.unroute(`**/api/v1/issues/${askKey}`);
  await you.keyboard.type(`Checked, it holds ${run}`);
  const posted = you.waitForResponse(
    (response) =>
      response.url().endsWith(`/issues/${askKey}/comments`) &&
      response.request().method() === 'POST',
  );
  await you.keyboard.press('ControlOrMeta+Enter');
  expect((await posted).ok()).toBe(true);
  await expect(row(you, ASK).locator('.why .acted')).toHaveText(/^You commented at \d\d:\d\d$/);
  await expect(row(you, ASK)).not.toHaveClass(/unread/);
  await expect(
    pane(you).locator('li[appCommentEntry]').getByRole('button', { name: 'Nothing to answer' }),
  ).toHaveCount(0);
  // Reduced motion: nothing moves.
  expect((await moving(you)).filter((name) => name !== 'wl-beacon')).toEqual([]);
  looked = you.waitForResponse((response) => response.url().endsWith('/me/for-you/look'));
  await you.reload();
  await looked;
  await expect(you.locator('li.wl-row', { hasText: ASK })).toHaveCount(0);
  await expect(row(you, SECOND).locator('.why')).toContainText('Waiting on your answer since');

  await archive(page, KEY);
});
