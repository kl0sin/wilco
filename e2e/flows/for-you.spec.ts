import { expect, test, type Browser, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';

// For you in the shell and its page (For you plan, delivery 2a): another person's acts light the mark on the sidebar's For you row, the page says in words what needs the person and what moved on what they follow, the mark goes once the page was shown, a return to the tab lights it again, a row goes to the issue's page and Back keeps the row's place, a reload empties On what you follow; a business reader sees only ideas, a person with nothing the calm page; no count anywhere. Every person is new on each run and every title carries the run's stamp, so the flow never meets another flow's rows and is safe when retried.
const run = Date.now().toString(36);
const tail = run.slice(-6).toUpperCase();

type Person = { page: Page; id: string; name: string };

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

async function person(browser: Browser, slug: string, name: string, options = {}): Promise<Person> {
  const page = await (await browser.newContext(options)).newPage();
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
    'aside a[href="/for-you"], .top-line a[href="/for-you"], h1, h2, .showing, .calm, .note',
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

  // A row's click goes to the issue's page; Back returns to the visit, the row quiet and in its place.
  await row(you, RETRY).getByRole('link', { name: RETRY }).click();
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
  await row(you, PAD).getByRole('link', { name: PAD }).click();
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

  // Tom has nothing: the calm page, one sentence.
  const tom = await person(browser, 'tom', `Tom ${run}`);
  await openForYou(tom.page);
  await expect(tom.page.locator('.calm')).toHaveText('Nothing needs you.');
  await expect(tom.page.locator('.showing, h2, ul')).toHaveCount(0);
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
