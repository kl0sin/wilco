import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { moving } from '../motion.js';
import { stampNow } from '../stamp.js';

// For you in the shell and its page (For you plan, delivery 2a; the desk of the 2026-12-21 For you home plan, delivery 2): another person's acts light the mark on the sidebar's For you row, the page says in words what needs the person and what moved on what they follow, the mark goes once the page was shown, a return to the tab lights it again, a row goes to the issue's page (Enter; a click opens the pane) and Back keeps the row's place, a reload empties Moved on what you follow; a business reader sees only ideas, a person with nothing the calm page; no count anywhere. The desk: one table of the groups, each issue once, with its status, where it stands, its plan and the strip of what is coming. The pane (delivery 2b): a click opens it, J and K walk the drawn order with each row turning quiet in place, R answers in the pane and the row says so, Send to likewise, Escape closes it. Every person is new on each run and every title carries the run's stamp, so the flow never meets another flow's rows and is safe when retried.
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

/** The text a person reads, less every time (each in its own <time>): no digit and no number word may be left. The strip and the Plan stay out: their digits are days, times, sprint names and versions. */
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
    'aside a[href="/for-you"], .top-line a[href="/for-you"], h1, h2, .showing, .calm .wl-lead, .note, .show-all',
  ))
    expect(text).not.toMatch(NUMBER);
  expect(await page.title()).not.toMatch(NUMBER);
}

const sidebarRow = (page: Page) => page.locator('aside a[href="/for-you"]');
const mark = (page: Page) => sidebarRow(page).getByRole('img', { name: 'Something new for you' });
const part = (page: Page, name: string) => page.getByRole('rowgroup', { name });
const row = (page: Page, title: string) => page.locator('tr[data-for-you]', { hasText: title });
/** A row of the desk by its issue's key. */
const rowOf = (page: Page, key: string) => page.locator(`tr[data-for-you="${key}"]`);
/** The desk's keys, top to bottom. */
const deskKeys = (page: Page) =>
  page
    .locator('tr[data-for-you]')
    .evaluateAll((rows) => rows.map((each) => (each as HTMLElement).dataset['forYou'] ?? ''));

/** The organisation's day (as the project's sprints answer it) and a day some days after it, as ISO dates. */
async function dayOf(page: Page, key: string, after = 0): Promise<{ today: string; day: string }> {
  const { today } = (await (await page.request.get(`/api/v1/projects/${key}/sprints`)).json()) as {
    today: string;
  };
  const at = new Date(`${today}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + after);
  return { today, day: at.toISOString().slice(0, 10) };
}

/** Sends an issue to its project's status of that name, with the issue's version. */
async function moveTo(page: Page, project: string, key: string, name: string): Promise<void> {
  const { statuses } = (await (await page.request.get(`/api/v1/projects/${project}`)).json()) as {
    statuses: { id: string; name: string }[];
  };
  const { version } = (await (await page.request.get(`/api/v1/issues/${key}`)).json()) as {
    version: number;
  };
  await send(page, `/issues/${key}/transition`, {
    version,
    toStatusId: statuses.find((status) => status.name === name)?.id,
  });
}

/** Words cut anywhere in the desk's rows: an ellipsis, or text wider than its box. */
const cutWords = (page: Page) =>
  page
    .locator('tr[data-for-you]')
    .evaluateAll(
      (rows) =>
        rows.flatMap((each) =>
          [
            ...each.querySelectorAll<HTMLElement>('td, .title, .reason, .fact, .place, .company'),
          ].filter(
            (part) =>
              getComputedStyle(part).textOverflow === 'ellipsis' ||
              (part.checkVisibility({ visibilityProperty: true }) &&
                part.scrollWidth > part.clientWidth + 1),
          ),
        ).length,
    );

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
  await expect(needs.locator('tr[data-for-you]', { hasText: RETRY })).toHaveCount(1);
  await expect(needs.locator('tr[data-for-you]', { hasText: PAD })).toHaveCount(1);
  await expect(
    part(you, 'Moved on what you follow')
      .locator('tr[data-for-you]', { hasText: GATE })
      .locator('.why'),
  ).toHaveText(`${piotr.name} commented: “Works under the new lamps ${run}”`);
  await expect(mark(you)).toHaveCount(0);
  await expectNoCount(you);
  await checkAccessibility(you, 'For you with both parts and the sidebar');
  const order = await deskKeys(you);

  // Piotr comments again; a return to the tab, more than a minute later, lights the mark again.
  await send(piotr.page, `/issues/${retry.key}/comments`, { body: `Any news? ${run}` });
  await you.clock.fastForward('01:05');
  const again = you.waitForResponse((response) => response.url().endsWith('/me/for-you/new'));
  await you.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await again;
  await expect(mark(you)).toBeVisible();

  // Enter on a row goes to the issue's page (a click opens the pane); Back returns to the visit, the row quiet, in its place and focused.
  await row(you, RETRY).getByRole('link', { name: RETRY }).press('Enter');
  await expect(you.getByRole('heading', { level: 1 })).toHaveText(RETRY);
  await you.goBack();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
  await expect(row(you, RETRY).getByRole('link', { name: RETRY })).toBeFocused();
  await expect(row(you, RETRY)).not.toHaveClass(/unread/);
  await expect(row(you, PAD)).toHaveClass(/unread/);
  expect(await deskKeys(you)).toEqual(order);
  await expect(
    part(you, 'Moved on what you follow').locator('tr[data-for-you]', { hasText: GATE }),
  ).toHaveCount(1);

  // A reload starts a new visit from the stamped look: what she follows was there for one look.
  await you.reload();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
  await expect(row(you, PAD)).toBeVisible();
  await expect(row(you, GATE)).toHaveCount(0);

  // A row carried over from before the look, opened in this visit: Back finds it in its place, quiet.
  const seen = you.waitForResponse(
    (response) => response.url().endsWith(`/issues/${String(pad.key)}/seen`) && response.ok(),
  );
  await row(you, PAD).getByRole('link', { name: PAD }).press('Enter');
  await expect(you.getByRole('heading', { level: 1 })).toHaveText(PAD);
  await seen;
  await you.goBack();
  await expect(row(you, PAD).getByRole('link', { name: PAD })).toBeFocused();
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
  await expect(row(olek.page, IDEA).locator('a[data-peek]')).toHaveAttribute(
    'href',
    `/issues/${idea.key}`,
  );
  for (const href of await olek.page
    .locator('tr[data-for-you] a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? '')))
    expect(href).toMatch(new RegExp(`^/issues/${ideas.project.key}-`));
  await expectNoCount(olek.page);

  // Tom has nothing: the calm stage (empty-states take A), its heading and lead, no since-line, no desk and no strip.
  const tom = await person(browser, 'tom', `Tom ${run}`);
  await openForYou(tom.page);
  await expect(tom.page.locator('.calm h2')).toHaveText('Nothing needs you');
  await expect(tom.page.locator('.calm .wl-lead')).toHaveText(
    'Mentions, reviews and issues given to you show here.',
  );
  await expect(tom.page.locator('.since, .desk, app-coming-strip')).toHaveCount(0);
  await expectNoCount(tom.page);
  await checkAccessibility(tom.page, 'For you, calm');

  // The Owner's project is archived at the end, as the other flows do.
  await archive(page, KEY);
});

test('For you, the desk: the groups, the columns and the strip from my own work, Show all, at 1440 and 1920', async ({
  browser,
  page,
}) => {
  test.slow();
  await signIn(page, 'anna@example.com', 'Anna K.');
  const KEY = `Y${tail}`;
  await send(page, '/projects', {
    key: KEY,
    name: `Yard check ${run}`,
    template: 'software',
    visibility: 'organisation',
  });
  // Not another Anna: issue-details.spec.ts types "Anna" into the assignee's search on the same database and expects one person.
  const ewa = await person(browser, 'ewa-desk', `Ewa ${run}`, {
    viewport: { width: 1440, height: 900 },
  });
  const piotr = await person(browser, 'piotr-desk', `Piotr ${run}`);
  const jan = await person(browser, 'jan-desk', `Jan ${run}`);
  const mine = async (title: string) =>
    String((await send(ewa.page, `/projects/${KEY}/issues`, { title, assigneeId: ewa.id }))['key']);
  // Ewa's work: six to do (Piotr asks about one, so five stay in Next and Show all has a fifth row), one in progress, one blocked by Jan's open issue, one done today; and one she only reported.
  const TODO = [
    'Yard map',
    'Gate log',
    'Trailer list',
    'Dock plan',
    'Seal check',
    'Key cabinet',
  ].map((title) => `${title} for the yard ${run}`);
  const todo: string[] = [];
  for (const title of TODO) todo.push(await mine(title));
  const [PROGRESS, BLOCKED, DONE, FOLLOWED, BLOCKER] = [
    `Night lights on the yard ${run}`,
    `Trailer seals photo ${run}`,
    `Yard radio channel ${run}`,
    `Gate barrier sticks ${run}`,
    `Gate scanner firmware ${run}`,
  ];
  const progress = await mine(PROGRESS);
  await moveTo(ewa.page, KEY, progress, 'In progress');
  const blocked = await mine(BLOCKED);
  const blocker = await send(jan.page, `/projects/${KEY}/issues`, {
    title: BLOCKER,
    assigneeId: jan.id,
  });
  await send(ewa.page, `/issues/${blocked}/links`, { as: 'blocked_by', other: blocker['key'] });
  const done = await mine(DONE);
  await moveTo(ewa.page, KEY, done, 'Done');
  const followed = String(
    (await send(ewa.page, `/projects/${KEY}/issues`, { title: FOLLOWED }))['key'],
  );
  // The running sprint from today holds the first to-do issue, as does a release due in three days.
  const { today, day } = await dayOf(page, KEY, 3);
  const made = (await send(page, `/projects/${KEY}/sprints`, { startDate: today })) as {
    sprints: { number: number; name: string }[];
  };
  const sprint = made.sprints[0]!;
  await send(page, `/projects/${KEY}/order`, { keys: [todo[0]], sprint: sprint.number });
  const release = String((await send(page, `/projects/${KEY}/releases`, { target: day }))['name']);
  const put = await page.request.put(`/api/v1/projects/${KEY}/release-issues`, {
    data: { release, keys: [todo[0]] },
    headers: { origin: new URL(page.url()).origin },
  });
  expect(put.ok()).toBe(true);
  // Piotr asks about the second to-do issue and moves the one Ewa only reported.
  await send(piotr.page, `/issues/${todo[1]}/comments`, { body: `Which gate first? ${run}` });
  await moveTo(piotr.page, KEY, followed, 'In progress');

  const you = ewa.page;
  await openForYou(you);
  // The groups in order, each title once.
  await expect(you.locator('.desk tbody h2')).toHaveText([
    'Needs you',
    'In progress',
    'Next',
    'Blocked',
    'Done lately',
    'Moved on what you follow',
  ]);
  for (const title of [TODO[0]!, TODO[1]!, PROGRESS, BLOCKED, DONE, FOLLOWED])
    await expect(row(you, title)).toHaveCount(1);
  await expect(part(you, 'Needs you').locator('tr[data-for-you]')).toHaveText([
    new RegExp(TODO[1]!),
  ]);
  await expect(rowOf(you, todo[1]!).locator('.why')).toHaveText(
    `${piotr.name} commented: “Which gate first? ${run}”`,
  );
  // The Status column says each status in words; the blocked row names its blocker; the plan holds the sprint and the release.
  await expect(rowOf(you, progress).locator('.status .name')).toHaveText('In progress');
  await expect(rowOf(you, todo[0]!).locator('.status .name')).toHaveText('To do');
  await expect(rowOf(you, done).locator('.status .name')).toHaveText('Done');
  await expect(rowOf(you, followed).locator('.status .name')).toHaveText('In progress');
  await expect(rowOf(you, blocked).locator('.fact')).toHaveText(
    `Blocked by ${String(blocker['key'])}, To do with ${jan.name}`,
  );
  await expect(rowOf(you, todo[0]!).locator('td.plan')).toHaveText(`${sprint.name} · ${release}`);
  await expect(part(you, 'Done lately').locator('tr[data-for-you]')).toHaveCount(1);
  await expect(rowOf(you, followed).locator('.why')).toContainText(`${piotr.name} moved it to`);
  // Next: the issue held to a date first, four rows, then Show all.
  const nextRows = part(you, 'Next').locator('tr[data-for-you]');
  await expect(nextRows).toHaveCount(4);
  await expect(nextRows.first()).toHaveAttribute('data-for-you', todo[0]!);
  // The strip: the sprint that began today, the release due in three days with Ewa's key.
  const strip = you.getByRole('region', { name: 'Coming' });
  await expect(strip.locator('.fact.sprint .head')).toContainText(sprint.name);
  await expect(strip.locator('.fact.sprint .big')).toHaveText('Began today');
  await expect(strip.locator('.fact.release .big')).toHaveText(/^Due /);
  await expect(strip.locator('.fact.release')).toContainText(`Yours not done: ${todo[0]}`);
  await expectNoCount(you);
  await checkAccessibility(you, 'For you, the desk, light');
  await you.emulateMedia({ colorScheme: 'dark' });
  await checkAccessibility(you, 'For you, the desk, dark');
  await you.emulateMedia({ colorScheme: 'light' });

  // Show all draws the rest of Next in place, focus on the fifth row.
  await you.getByRole('button', { name: 'Show all your next work' }).click();
  await expect(nextRows).toHaveCount(5);
  await expect(nextRows.nth(4).locator('a[data-peek]')).toBeFocused();
  await expect(you.locator('.show-all')).toHaveCount(0);
  for (const title of TODO) await expect(row(you, title)).toHaveCount(1);

  // At 1920 the table fills the sheet to its padding.
  await you.setViewportSize({ width: 1920, height: 1080 });
  const edge = await you.evaluate(() => {
    const card = document.querySelector('.desk .wl-card')!;
    // The sheet: the card's first holder with a padding of its own.
    let sheet = card.parentElement!;
    while (parseFloat(getComputedStyle(sheet).paddingRight) === 0) sheet = sheet.parentElement!;
    return Math.abs(
      sheet.getBoundingClientRect().right -
        parseFloat(getComputedStyle(sheet).paddingRight) -
        card.getBoundingClientRect().right,
    );
  });
  expect(edge).toBeLessThanOrEqual(1);
  await expect(you.locator('.desk thead th')).toHaveCount(5);
  await expect(you.locator('.desk thead th.plan')).toBeVisible();
  expect(await cutWords(you)).toBe(0);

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
  const bay = await send(jan.page, `/projects/${KEY}/issues`, { title: BAY, assigneeId: maja.id });
  // A release due in three days holds it: the strip has a fact to show.
  const { day } = await dayOf(page, KEY, 3);
  const release = await send(page, `/projects/${KEY}/releases`, { target: day });
  const answer = await page.request.put(`/api/v1/projects/${KEY}/release-issues`, {
    data: { release: release['name'], keys: [bay['key']] },
    headers: { origin: new URL(page.url()).origin },
  });
  expect(answer.ok()).toBe(true);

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
  await expect(row(you, BAY).locator('.why')).toContainText(
    `${jan.name} created it and assigned it to you`,
  );
  // Under 900 px the strip is drawn once, under Needs you, inside the desk.
  await expect(you.locator('app-coming-strip')).toHaveCount(1);
  expect(
    await you
      .locator('.desk tbody')
      .evaluateAll((bodies) =>
        bodies.map((body) =>
          body.classList.contains('strip')
            ? 'strip'
            : (body.querySelector('h2')?.textContent ?? '').trim(),
        ),
      ),
  ).toEqual(['Needs you', 'strip']);
  await expect(you.locator('tbody.strip .fact.release .big')).toHaveText(/^Due /);
  // Reduced motion: the rows arrive without a fade.
  const fade = await you
    .locator('.desk')
    .evaluate((node) => parseFloat(getComputedStyle(node).animationDuration) * 1000);
  expect(fade).toBeLessThan(1);
  const sideways = () =>
    you.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await sideways()).toBeLessThanOrEqual(0);
  expect(await cutWords(you)).toBe(0);
  await expectNoCount(you);
  await checkAccessibility(you, 'For you at 390');

  await row(you, BAY).getByRole('link', { name: BAY }).tap();
  await expect(you.getByRole('heading', { level: 1 })).toHaveText(BAY);
  await you.goBack();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
  await expect(row(you, BAY).getByRole('link', { name: BAY })).toBeFocused();
  await expect(row(you, BAY)).not.toHaveClass(/unread/);
  expect(await sideways()).toBeLessThanOrEqual(0);

  await archive(page, KEY);
});

const pane = (page: Page) => page.getByRole('region', { name: /^Preview of / });
const peekOf = (page: Page) => new URL(page.url()).searchParams.get('peek');
const opener = (page: Page, key: string) =>
  page.locator(`tr[data-for-you="${key}"] a[data-peek="${key}"]`);
/** Each row's top in the page and its height: a row that moved, jumped or changed its height shows here (the page's own scroll does not). */
const boxes = (page: Page) =>
  page.locator('tr[data-for-you]').evaluateAll((rows) =>
    rows.map((each) => {
      const box = each.getBoundingClientRect();
      return [Math.round(box.top + window.scrollY), Math.round(box.height)];
    }),
  );

// For you plan, task 2b.4: the issue preview's pane on For you, at 1440 in light, 1100 in dark with reduced motion and 1920 in light; the desk (2026-12-21 For you home plan, Review Focus 3) stacks beside the pane at 1100 and 1440 and keeps its columns at 1920, and a row low on the page stays under the hand when the pane opens and closes.
for (const [width, colorScheme] of [
  [1440, 'light'],
  [1100, 'dark'],
  [1920, 'light'],
] as const)
  test(`For you with the pane at ${width}, ${colorScheme}: a click opens it, J and K walk in place, R answers, Send to, Escape`, async ({
    browser,
    page,
  }) => {
    test.slow();
    const reduced = colorScheme === 'dark';
    await signIn(page, 'anna@example.com', 'Anna K.');
    const KEY = `P${tail}${{ 1440: 'L', 1100: 'D', 1920: 'W' }[width]}`;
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
    // Ewa's own work under it, enough for the page to scroll once Next is shown whole.
    for (const title of [
      'Yard map',
      'Gate log',
      'Trailer list',
      'Dock plan',
      'Seal check',
      'Key cabinet',
      'Fuel card log',
      'Tyre check sheet',
      'Wash bay rota',
      'Radio handsets',
      'Cone count',
      'Barrier remote',
    ])
      await send(ewa.page, `/projects/${KEY}/issues`, {
        title: `${title} ${run}`,
        assigneeId: ewa.id,
      });

    const you = ewa.page;
    let reads = 0;
    you.on('request', (request) => {
      if (request.method() === 'GET' && /\/me\/for-you(\?|$)/.test(request.url())) reads += 1;
    });
    await openForYou(you);
    const links = you.locator('tr[data-for-you] a[data-peek]');
    // Piotr's three in Needs you, then the first four of Next.
    await expect(links).toHaveCount(7);
    await expect(part(you, 'Needs you').locator('tr[data-for-you]')).toHaveCount(3);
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
    await expect(rowOf(you, first)).not.toHaveClass(/unread/);
    await expect.poll(still).toEqual([]);
    await expect(hint).toHaveCSS('opacity', '0');
    await expect(pane(you).locator('.walk')).toBeVisible();
    // Beside the pane the desk stacks at 1100 and 1440 and keeps its columns at 1920.
    if (width === 1920) await expect(you.locator('.desk thead')).toBeVisible();
    else await expect(you.locator('.desk thead')).toBeHidden();
    // Beside the pane every title is whole: nothing is cut with an ellipsis.
    expect(
      await you
        .locator('tr[data-for-you] .title')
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
    await expect(rowOf(you, second)).not.toHaveClass(/unread/);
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
    await expect(rowOf(you, first).locator('.why .acted')).toHaveText(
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
    await expect(rowOf(you, second).locator('.why .acted')).toHaveText(
      new RegExp(`^You sent it to ${target} at \\d\\d:\\d\\d$`),
    );
    // The row stays in its group and its place; its Status cell says the new status.
    await expect(rowOf(you, second).locator('.status .name')).toHaveText(target);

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
    await expect(rowOf(you, third).locator('.why .acted')).toHaveText(
      /^You changed it at \d\d:\d\d$/,
    );
    // J walks on from Needs you into Ewa's own work, in the desk's order, and K comes back.
    const fourth = keys[3] ?? '';
    await opener(you, third).focus();
    await you.keyboard.press('j');
    await expect.poll(() => peekOf(you)).toBe(fourth);
    await expect(opener(you, fourth)).toBeFocused();
    await you.keyboard.press('k');
    await expect.poll(() => peekOf(you)).toBe(third);
    await expect(opener(you, third)).toBeFocused();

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

    // A row low on the page stays under the hand within 3 px when the pane opens on it and when it closes (Review Focus 3): on a window low enough for the page to scroll, at the page's very end, and on a window the whole page fits in, where the page has room at its end while the pane is open and none after.
    const settled = () =>
      you.evaluate(
        () =>
          new Promise<void>((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => done())),
          ),
      );
    const holds = async (row: Locator, where: string) => {
      const top = () => row.evaluate((link) => link.getBoundingClientRect().top);
      const tall = () => you.evaluate(() => document.documentElement.scrollHeight);
      const [before, height] = [await top(), await tall()];
      expect(before).toBeLessThan(await you.evaluate(() => window.innerHeight));
      await row.click();
      await expect(pane(you).locator('h2.title')).toBeVisible();
      await expect(you.locator('.desk.reserve')).toHaveCount(1);
      await settled();
      expect(Math.abs((await top()) - before), `${where}, opened`).toBeLessThanOrEqual(3);
      await you.keyboard.press('Escape');
      await expect.poll(() => peekOf(you)).toBeNull();
      await expect(you.locator('.desk.reserve')).toHaveCount(0);
      await settled();
      expect(Math.abs((await top()) - before), `${where}, closed`).toBeLessThanOrEqual(3);
      expect(await tall(), `${where}: no room left at the end`).toBe(height);
      await expect(row).toBeFocused();
    };
    await you.setViewportSize({ width, height: 600 });
    await you.getByRole('button', { name: 'Show all your next work' }).click();
    // Show all puts focus on Next's fifth row (scrolling to it) once drawn; the row low on the page is taken after that.
    await expect(links.nth(7)).toBeFocused();
    const low = links.last();
    await low.evaluate((link) => link.scrollIntoView({ block: 'center' }));
    expect(await you.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await holds(low, 'low on a page that scrolls');
    await you.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await settled();
    await holds(low, 'at the end of the page');
    const whole = await you.evaluate(() => document.documentElement.scrollHeight);
    await you.setViewportSize({ width, height: whole + 200 });
    await settled();
    expect(await you.evaluate(() => window.scrollY)).toBe(0);
    await holds(low, 'on a page the window holds whole');

    await archive(page, KEY);
  });

// For you plan, task 4c.4: a question in a comment waits through an open and the next look until it is answered, a second is released with X and comes back with Undo, "Nothing to answer" stands beside the comment that asked, a description mention clears when opened. At 1440 with reduced motion.
// Back after leaving For you with the pane open (minors round 3; review-foryou minor 6): the row that was open stands where it stood in the window when the person left, focused, the pane on it; Escape closes the pane and the row stays under the hand.
test('For you with the pane: Back after leaving it open puts the row where it stood', async ({
  browser,
  page,
}) => {
  await signIn(page, 'anna@example.com', 'Anna K.');
  const KEY = `P${tail}K`;
  await send(page, '/projects', {
    key: KEY,
    name: `Dispatch back ${run}`,
    template: 'software',
    visibility: 'organisation',
  });
  const maja = await person(browser, 'maja-back', `Maja ${run}`, {
    viewport: { width: 1440, height: 900 },
  });
  // Anna gives Maja enough issues for the page to scroll.
  for (let at = 1; at <= 18; at++)
    await send(page, `/projects/${KEY}/issues`, {
      title: `Bay ${at} screen lags at the gate ${run}`,
      assigneeId: maja.id,
    });
  const you = maja.page;
  await openForYou(you);
  await expect(you.locator('tr[data-for-you]')).not.toHaveCount(0);
  await you.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  // A row low in the window.
  const key = await you.evaluate(
    () =>
      [...document.querySelectorAll<HTMLElement>('tr[data-for-you]')].filter(
        (row) =>
          row.getBoundingClientRect().top > 400 &&
          row.getBoundingClientRect().bottom < innerHeight - 40,
      )[0]!.dataset['forYou']!,
  );
  const top = () =>
    opener(you, key).evaluate((link) => Math.round(link.getBoundingClientRect().top));
  await opener(you, key).click();
  await expect(pane(you).locator('h2.title')).toBeVisible();
  await expect.poll(() => peekOf(you)).toBe(key);
  const left = await top();
  // Away by the sidebar, then Back with For you's read held: the app gives the page's heading the focus meanwhile (app.ts); once the rows are drawn, the open row takes it and stands where it stood.
  await you.getByRole('link', { name: 'Projects', exact: true }).click();
  await expect(you.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  let release = () => undefined as void;
  const held = new Promise<void>((done) => (release = done));
  const read = (url: URL) => url.pathname === '/api/v1/me/for-you';
  await you.route(read, async (route) => {
    await held;
    await route.continue().catch(() => undefined);
  });
  await you.goBack();
  await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeFocused();
  release();
  await expect(pane(you).locator('h2.title')).toBeVisible();
  await expect(opener(you, key)).toBeFocused();
  await expect.poll(top).toBe(left);
  await archive(page, KEY);
});

// Back from an issue opened from its row by Enter, or by a tap on a phone (minors round 3, review-phone "Older than this branch"): the row stands where it stood in the window when the person left, focused, at 1440 and at 390 with touch.
for (const width of [1440, 390] as const)
  test(`For you: Back from an issue opened from its row puts the row where it stood, focused, at ${width}`, async ({
    browser,
    page,
  }) => {
    await signIn(page, 'anna@example.com', 'Anna K.');
    const KEY = `R${tail}${width === 390 ? 'N' : 'W'}`;
    await send(page, '/projects', {
      key: KEY,
      name: `Dispatch rows ${run} ${width}`,
      template: 'software',
      visibility: 'organisation',
    });
    const phone = width === 390;
    const maja = await person(browser, `maja-row-${width}`, `Maja ${run}`, {
      viewport: phone ? { width, height: 844 } : { width, height: 900 },
      ...(phone ? { hasTouch: true, isMobile: true } : {}),
    });
    // Anna gives Maja enough issues for the page to scroll.
    for (let at = 1; at <= 18; at++)
      await send(page, `/projects/${KEY}/issues`, {
        title: `Bay ${at} screen lags at the gate ${run}`,
        assigneeId: maja.id,
      });
    const you = maja.page;
    if (phone) {
      // The phone has no sidebar: For you by its address.
      const looked = you.waitForResponse(
        (response) => response.url().endsWith('/me/for-you/look') && response.ok(),
      );
      await you.goto('/for-you');
      await looked;
    } else await openForYou(you);
    await expect(you.locator('tr[data-for-you]')).not.toHaveCount(0);
    await you.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    // A row low in the window.
    const key = await you.evaluate(
      () =>
        [...document.querySelectorAll<HTMLElement>('tr[data-for-you]')].filter(
          (row) =>
            row.getBoundingClientRect().top > 400 &&
            row.getBoundingClientRect().bottom < innerHeight - 40,
        )[0]!.dataset['forYou']!,
    );
    const top = () =>
      opener(you, key).evaluate((link) => Math.round(link.getBoundingClientRect().top));
    const left = await top();
    if (phone) await opener(you, key).tap();
    else await opener(you, key).press('Enter');
    await expect(you.getByRole('heading', { level: 1 })).toHaveText(/Bay \d+ screen lags/);
    expect(peekOf(you)).toBeNull();
    await you.goBack();
    await expect(you.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
    await expect(opener(you, key)).toBeFocused();
    await expect.poll(top).toBe(left);
    await expect(pane(you)).toHaveCount(0);
    await archive(page, KEY);
  });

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
  await expect(needs.locator('tr[data-for-you]')).toHaveCount(3);
  expect(
    await needs
      .locator('tr[data-for-you]')
      .evaluateAll((rows) => rows.map((each) => (each as HTMLElement).dataset['forYou'])),
  ).toEqual([askKey, secondKey, descKey]);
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
  await expect(row(you, DESC)).toHaveCount(0);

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
  await expect(link).toBeFocused();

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
  await expect(row(you, ASK)).toHaveCount(0);
  await expect(row(you, SECOND).locator('.why')).toContainText('Waiting on your answer since');

  await archive(page, KEY);
});
