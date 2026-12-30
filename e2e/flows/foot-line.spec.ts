import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { facesOffLine } from '../face-line.js';
import { stampNow } from '../stamp.js';

// The foot line on the work (For you plan, delivery 5): what needs the person stands on the board's card in place of its last change (the changed mark still at its corner), under the title of the issue list's and the backlog's rows and under an idea's owner, in the same words; what merely moved says nothing there. N goes to the next one in the view's order, in the view's frame when one is open, and past the last says "Nothing else needs you here." with Open to For you. Every person is new on each run and every title and key carries the run's stamp, so the flow never meets another flow's rows and is safe when retried.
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
async function send(
  page: Page,
  path: string,
  data: object,
  ok: readonly number[] = [200, 201],
  method: 'post' | 'patch' = 'post',
) {
  const answer = await page.request[method](`/api/v1${path}`, {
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

/** The view's own read of what needs the person, as it goes out with the view's read. */
const linesRead = (page: Page, key: string) =>
  page.waitForResponse(
    (response) => response.url().endsWith(`/me/for-you?project=${key}`) && response.ok(),
  );
const press = (page: Page, key: string) => page.keyboard.press(key);
const focusedKey = (page: Page) =>
  page.evaluate(
    () =>
      document.activeElement?.closest<HTMLElement>('li[data-key]')?.dataset['key'] ??
      document.activeElement?.closest<HTMLElement>('a[data-peek]')?.dataset['peek'] ??
      null,
  );
const peekOf = (page: Page) => new URL(page.url()).searchParams.get('peek');
const words = (text: string | null) => text?.replace(/\s+/g, ' ').trim() ?? '';
const nothingElse = (page: Page) => page.getByText('Nothing else needs you here.').first();

test('The foot line on the board, the issue list, the backlog and Ideas, and N with its toast', async ({
  browser,
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 1440, height: 900 });
  // The organisation's Owner makes the project everyone reads, and finds or makes the Ideas board.
  await signIn(page, 'anna@example.com', 'Anna K.');
  const KEY = `L${tail}`;
  await send(page, '/projects', {
    key: KEY,
    name: `Dispatch feet ${run}`,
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
  const ewa = await person(browser, 'ewa-feet', `Ewa ${run}`, {
    viewport: { width: 1440, height: 900 },
  });
  const piotr = await person(browser, 'piotr-feet', `Piotr ${run}`);
  const jan = await person(browser, 'jan-feet', `Jan ${run}`);
  const [ASKED, GIVEN, MOVED] = [
    `Route sheet prints the old depot ${run}`,
    `Bay screen shows the previous van ${run}`,
    `Gate camera reads plates at night ${run}`,
  ];
  const asked = await send(piotr.page, `/projects/${KEY}/issues`, { title: ASKED });
  const moved = await send(ewa.page, `/projects/${KEY}/issues`, { title: MOVED });
  const you = ewa.page;

  // Ewa's first visit of the board, so a change after it is marked.
  const visit = you.waitForResponse(
    (response) => response.url().endsWith(`/projects/${KEY}/board/visit`) && response.ok(),
  );
  await you.goto(`/projects/${KEY}/board?scope=open`);
  await visit;

  // Piotr raises the asked issue's priority (a change the board marks), then asks Ewa in a comment; Jan gives her a new one; Piotr comments on the one she reported, which only moves on what she follows.
  const current = (await (
    await piotr.page.request.get(`/api/v1/issues/${String(asked.key)}`)
  ).json()) as {
    version: number;
  };
  await send(
    piotr.page,
    `/issues/${String(asked.key)}`,
    { version: current.version, priority: 'high' },
    [200],
    'patch',
  );
  await send(piotr.page, `/issues/${String(asked.key)}/comments`, {
    body: `[@${ewa.name}](mention:user/${ewa.id}) can you check the depot name? ${run}`,
  });
  const given = await send(jan.page, `/projects/${KEY}/issues`, {
    title: GIVEN,
    assigneeId: ewa.id,
  });
  await send(piotr.page, `/issues/${String(moved.key)}/comments`, {
    body: `Works under the new lamps ${run}`,
  });
  const [A, B, C] = [String(asked.key), String(given.key), String(moved.key)];

  // The board: the line in place of the last change, the face first, the changed mark still at its corner; nothing on what merely moved.
  const boardLines = linesRead(you, KEY);
  await you.reload();
  await boardLines;
  const card = (key: string) => you.locator(`li[data-key="${key}"]`);
  await expect(card(A).locator('app-foot-line.last')).toHaveText(
    new RegExp(`^\\s*Mentioned you\\s+·\\s+${piotr.name}\\s+·\\s+`),
  );
  await expect(card(A).locator('app-foot-line.last b')).toHaveText('Mentioned you');
  await expect(card(A).locator('app-foot-line.last app-face')).toBeVisible();
  await expect(card(A).getByRole('img', { name: 'Changed since your last visit' })).toBeVisible();
  await expect(card(B).locator('app-foot-line.last')).toHaveText(
    new RegExp(`^\\s*Created it and assigned it to you\\s+·\\s+${jan.name}\\s+·\\s+`),
  );
  await expect(card(C).locator('.last')).toBeVisible();
  await expect(card(C).locator('app-foot-line')).toHaveCount(0);
  // Every card's face stands on the middle of its first line, clear of the hairline over it, whether the line says what needs her or what changed last.
  const off = await you.locator('li[data-key] .last').evaluateAll(facesOffLine);
  expect(off).toHaveLength(3);
  expect(Math.max(...off), `faces off their lines by ${off.join(', ')} px`).toBeLessThanOrEqual(1);
  await checkAccessibility(you, 'The board with foot lines');

  // N on the board, in the board's order, focus on each card; past the last the toast with Open.
  const boardOrder = (
    await you
      .locator('li[data-key]')
      .evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset['key'] ?? ''))
  ).filter((key) => key === A || key === B);
  await you.locator('h1').click();
  await press(you, 'n');
  await expect.poll(() => focusedKey(you)).toBe(boardOrder[0]);
  await press(you, 'n');
  await expect.poll(() => focusedKey(you)).toBe(boardOrder[1]);
  await press(you, 'n');
  await expect(nothingElse(you)).toBeVisible();
  await expect.poll(() => focusedKey(you)).toBe(boardOrder[1]);

  // The backlog: the same line under the title.
  const backlogLines = linesRead(you, KEY);
  await you.goto(`/projects/${KEY}/backlog`);
  await backlogLines;
  const row = (key: string) =>
    you.locator('li').filter({ has: you.locator(`a[data-peek="${key}"]`) });
  await expect(row(A).locator('app-foot-line')).toHaveText(
    new RegExp(`^\\s*Mentioned you\\s+·\\s+${piotr.name}\\s+·\\s+`),
  );
  await expect(row(B).locator('app-foot-line')).toHaveText(
    new RegExp(`^\\s*Created it and assigned it to you\\s+·\\s+${jan.name}\\s+·\\s+`),
  );
  await expect(row(C).locator('app-foot-line')).toHaveCount(0);

  // The issue list: the same line; N focuses the rows in the list's order, then opens the next in the pane once the pane is open.
  const listLines = linesRead(you, KEY);
  await you.goto(`/projects/${KEY}/issues`);
  await listLines;
  await expect(row(A).locator('app-foot-line')).toHaveText(
    new RegExp(`^\\s*Mentioned you\\s+·\\s+${piotr.name}\\s+·\\s+`),
  );
  await expect(row(C).locator('app-foot-line')).toHaveCount(0);
  await checkAccessibility(you, 'The issue list with foot lines');
  const listOrder = (
    await you
      .locator('ul[aria-label="Issues"] a[data-peek]')
      .evaluateAll((links) => links.map((link) => (link as HTMLElement).dataset['peek'] ?? ''))
  ).filter((key) => key === A || key === B);
  await you.locator('h1').click();
  await press(you, 'n');
  await expect.poll(() => focusedKey(you)).toBe(listOrder[0]);
  // The pane narrows the list: every foot line stays whole, wrapping in whole words rather than ending in an ellipsis (the owner's whole words over a kept height), inside its row.
  const whole = () =>
    you.locator('ul[aria-label="Issues"] app-foot-line').evaluateAll((lines) =>
      lines.map((line) => {
        const words = line.querySelector('span')!;
        const row = line.closest('li')!.getBoundingClientRect();
        return {
          cut:
            getComputedStyle(words).textOverflow === 'ellipsis' ||
            words.scrollWidth > words.clientWidth + 1,
          inside: words.getBoundingClientRect().right <= row.right + 1,
        };
      }),
    );
  // The pane stamps an issue opened once it has drawn it, not when it shows the row's seed (design, "Opened"): the walk waits for each stamp, or under load N passes the issue before it was ever opened (flaky :238, 2026-12-13).
  const stamped = (key: string) =>
    you.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith(`/issues/${key}/seen`) &&
        response.ok(),
    );
  let opened = stamped(listOrder[0]!);
  await you.locator(`a[data-peek="${listOrder[0]}"]`).click();
  await expect(you.getByRole('region', { name: `Preview of ${listOrder[0]}` })).toBeVisible();
  await opened;
  // Its opening motion ended (loops such as a skeleton's shimmer are left alone).
  await you.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const lines = await whole();
  expect(lines.length).toBeGreaterThan(0);
  expect(lines).toEqual(lines.map(() => ({ cut: false, inside: true })));
  await you.locator(`a[data-peek="${listOrder[0]}"]`).focus();
  opened = stamped(listOrder[1]!);
  await press(you, 'n');
  await expect.poll(() => peekOf(you)).toBe(listOrder[1]);
  await opened;
  await press(you, 'n');
  await expect(nothingElse(you)).toBeVisible();
  // Opened in the pane, each row's line changes in place, with no new read: the mention still waits on her, the assignment says nothing more.
  await expect(row(A).locator('app-foot-line')).toHaveText(/^\s*Waiting on your answer since /);
  await expect(row(B).locator('app-foot-line')).toHaveCount(0);

  // The project's own Ideas too, so For you names each idea's place.
  await send(page, `/projects/${KEY}/ideas`, {}, [200, 201]);

  // Ideas: an idea Anna gives Ewa and sets At risk says so under its owner; N, then the toast's Open to For you.
  const IDEA = `Depot handover on a tablet ${run}`;
  const idea = await send(page, `/projects/${ideas.project.key}/issues`, {
    title: IDEA,
    assigneeId: ewa.id,
  });
  await send(page, `/issues/${String(idea.key)}/updates`, {
    health: 'at_risk',
    body: `The pad draws off-centre ${run}`,
  });
  const ideaLines = linesRead(you, ideas.project.key);
  await you.goto(`/ideas?text=${encodeURIComponent(run)}`);
  await ideaLines;
  const ideaRow = you.locator(`li[data-key="${String(idea.key)}"]`);
  // Anna's acts of one run, said as one phrase: she gave it to Ewa, then set it At risk.
  await expect(ideaRow.locator('.foot')).toHaveText(
    /^\s*Created it and assigned it to you and set it to At risk\s+·\s+/,
  );
  await expect(ideaRow.locator('.foot b')).toHaveText(
    'Created it and assigned it to you and set it to At risk',
  );
  await checkAccessibility(you, 'Ideas with a foot line');
  await you.locator('h1').click();
  await press(you, 'n');
  await expect.poll(() => focusedKey(you)).toBe(String(idea.key));
  await press(you, 'n');
  await expect(nothingElse(you)).toBeVisible();
  await you.getByRole('link', { name: 'Open', exact: true }).click();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();

  // The words are the same on every view: For you's own page says the asked row's mention, the views its verb phrase.
  expect(
    words(await you.locator('tr[data-for-you]', { hasText: ASKED }).locator('.why').textContent()),
  ).toContain(`${piotr.name} mentioned you`);

  // The idea's place stands before its time; at 1100 beside the pane the row takes its narrow form (the owner chose whole words over a kept height, 2026-12-01): the place whole, nothing past the row's edge, nothing over the title.
  await you.setViewportSize({ width: 1100, height: 900 });
  const ideaFor = you.locator('tr[data-for-you]', { hasText: IDEA });
  await expect(ideaFor.locator('.place')).toHaveText("in the organisation's ideas");
  const box = () =>
    ideaFor.evaluate((tr) => {
      const when = tr.querySelector('.when')!.getBoundingClientRect();
      const title = tr.querySelector('a[data-peek]')!.getBoundingClientRect();
      const own = tr.getBoundingClientRect();
      return {
        height: own.height,
        past: Math.round(when.right - own.right),
        // How far the title's box and the time cell's box overlap (0 when they do not meet, on one line or on two).
        over: Math.round(
          Math.max(0, Math.min(title.right, when.right) - Math.max(title.left, when.left)) *
            Math.max(0, Math.min(title.bottom, when.bottom) - Math.max(title.top, when.top)),
        ),
        cut:
          tr.querySelector<HTMLElement>('.place')!.scrollWidth >
          tr.querySelector<HTMLElement>('.place')!.clientWidth + 1,
        title: Math.round(title.width),
      };
    });
  const rest = await box();
  await ideaFor.locator('a[data-peek]').click();
  await expect(you.getByRole('region', { name: 'Preview of the idea' })).toBeVisible();
  await you.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const beside = await box();
  // Beside the pane the place is whole, nothing passes the row's edge and nothing lies over the title.
  expect([rest.past <= 0, beside.past <= 0, beside.over, beside.cut]).toEqual([
    true,
    true,
    0,
    false,
  ]);
  expect(beside.title).toBeGreaterThan(100);

  await archive(page, KEY);
});

test('The foot line at 390 × 844 with touch: the board’s card and the list’s row, no sideways scroll', async ({
  browser,
  page,
}) => {
  await signIn(page, 'anna@example.com', 'Anna K.');
  const KEY = `M${tail}`;
  await send(page, '/projects', {
    key: KEY,
    name: `Depot feet ${run}`,
    template: 'software',
    visibility: 'organisation',
  });
  const maja = await person(browser, 'maja-feet', `Maja ${run}`, {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const jan = await person(browser, 'jan-feet-390', `Jan ${run}`);
  const BAY = `Bay screen shows the previous van at the gate ${run}`;
  const bay = await send(jan.page, `/projects/${KEY}/issues`, { title: BAY, assigneeId: maja.id });
  // Two Ideas Maja reads, so For you names an idea's place: the organisation's and the project's own.
  await send(page, '/projects', { key: 'IDEA', name: 'Ideas', template: 'ideas' }, [201, 409]);
  const own = await send(page, `/projects/${KEY}/ideas`, {}, [200, 201]);
  const TABLET = `Depot handover on a tablet ${run}`;
  await send(page, `/projects/${String(own.key)}/issues`, { title: TABLET, assigneeId: maja.id });
  const you = maja.page;
  const sideways = () =>
    you.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  const boardLines = linesRead(you, KEY);
  await you.goto(`/projects/${KEY}/board?scope=open`);
  await boardLines;
  await expect(you.locator(`li[data-key="${String(bay.key)}"] app-foot-line.last`)).toHaveText(
    new RegExp(`^\\s*Created it and assigned it to you\\s+·\\s+${jan.name}\\s+·\\s+`),
  );
  expect(await sideways()).toBeLessThanOrEqual(0);
  await checkAccessibility(you, 'The board with a foot line at 390');

  const listLines = linesRead(you, KEY);
  await you.goto(`/projects/${KEY}/issues`);
  await listLines;
  const line = you
    .locator('li')
    .filter({ has: you.locator(`a[data-peek="${String(bay.key)}"]`) })
    .locator('app-foot-line');
  await expect(line).toHaveText(
    new RegExp(`^\\s*Created it and assigned it to you\\s+·\\s+${jan.name}\\s+·\\s+`),
  );
  expect(await sideways()).toBeLessThanOrEqual(0);
  await checkAccessibility(you, 'The issue list with a foot line at 390');
  // Under the title, once the rows' fade has ended (the check above waits for it).
  const [title, foot] = await Promise.all([
    you.locator(`a[data-peek="${String(bay.key)}"] .title`).boundingBox(),
    line.boundingBox(),
  ]);
  expect(foot!.y).toBeGreaterThanOrEqual(title!.y + title!.height - 1);

  // For you: a long place breaks under the title rather than run past the row's edge.
  await you.goto('/for-you');
  const tablet = you.locator('tr[data-for-you]', { hasText: TABLET });
  await expect(tablet.locator('.place')).toHaveText(`in Depot feet ${run}'s ideas`);
  await checkAccessibility(you, 'For you with a place at 390');
  expect(
    await tablet.evaluate((tr) =>
      Math.round(
        tr.querySelector('.when')!.getBoundingClientRect().right - tr.getBoundingClientRect().right,
      ),
    ),
  ).toBeLessThanOrEqual(0);
  expect(await sideways()).toBeLessThanOrEqual(0);

  await archive(page, KEY);
});
