import { expect, test, type Browser, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// A project's own Ideas (Ideas per project design; plan task 2.7), on a project the flow makes with the run's stamp, so a second run starts clean and no other flow meets it: Anna K. starts its Ideas from Settings (the caret in the adder), puts an idea in, takes the start back with Undo and starts again; Kuba L., its bound Member, opens them from the sidebar and drives the list, Briefing, the idea's page and the preview; Lena P., a bound Viewer, reads them on a phone with nothing to put in; the project made private, Nina E. pastes its Ideas' address and an idea's and meets what a missing project shows, nothing naming it. Workspace › Ideas (plan task 3.3): Anna meets the organisation's and the project's places and opens each, a pasted `/ideas` with filters and Briefing lands on the organisation's list with them, the old Board address too, and a start line starts a second stamped project's Ideas, whose place then appears; Kuba and Lena see the places at 1440 and 390; Nina, once the project is private and the second archived, gets what her places say: the list straight away with one. At 1440 and 390 × 844 with touch, light and dark; axe on each; no digit in the sidebar outside the stamped names and keys. Every step waits for the server's answer (and for each sign-in's). The project is archived at the end, as the other flows do.
const run = stampNow().toString(36);
const KEY = `Y${run.slice(-6).toUpperCase()}`;
const NAME = `Yard ${run}`;
const IDEA = `Gate staff see the next van before it arrives ${run}`;
const KEY2 = `W${run.slice(-6).toUpperCase()}`;
const NAME2 = `Weighbridge ${run}`;

interface Person {
  page: Page;
  id: string;
  close: () => Promise<void>;
}

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  const answered = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().includes('/auth/'),
  );
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await answered;
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

async function api<T>(page: Page, method: string, path: string, data?: object): Promise<T> {
  const response = await page.request.fetch(`/api/v1${path}`, {
    method,
    ...(data ? { data } : {}),
    headers: { origin: new URL(page.url()).origin },
  });
  expect(response.ok(), `${method} ${path} answered ${response.status()}`).toBe(true);
  return (response.status() === 204 ? null : await response.json()) as T;
}

async function person(
  browser: Browser,
  email: string,
  name: string,
  width: number,
  colorScheme: 'light' | 'dark',
): Promise<Person> {
  const context = await browser.newContext({
    viewport: { width, height: width < 640 ? 844 : 900 },
    hasTouch: width < 640,
    colorScheme,
  });
  const page = await context.newPage();
  await signIn(page, email, name);
  const me = await api<{ user: { id: string } }>(page, 'GET', '/me');
  return { page, id: me.user.id, close: () => context.close() };
}

const answerTo = (page: Page, method: string, path: RegExp) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === method && path.test(new URL(response.url()).pathname),
  );

const configVersion = async (page: Page, key: string) =>
  (await api<{ project: { configVersion: number } }>(page, 'GET', `/projects/${key}/settings`))
    .project.configVersion;

/** A picture of the page for the delivery's report, kept with the run's results. */
const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) });

/** The sidebar's words with the stamped names and keys taken out: no digit may be left (no counts). */
async function expectNoDigitInSidebar(page: Page): Promise<void> {
  const words = (await page.locator('#wl-sidebar').innerText())
    .replaceAll(run, '')
    .replace(new RegExp(`${KEY}I?(-[0-9]+)?`, 'g'), '')
    .replace(/⌘K|Ctrl K/g, '');
  expect(words).not.toMatch(/[0-9]/);
}

test('a project’s own Ideas: started from Settings with Undo, read and driven by its people, not found by anyone else', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });
  await signIn(page, 'anna@example.com', 'Anna K.');
  // Stamped people whose names start with no seeded person's: other flows pick "Jan S.", "Ewa N." … by name on the same database.
  const jan = await person(browser, `kuba.${run}@example.com`, `Kuba L. ${run}`, 1440, 'dark');
  const olek = await person(browser, `lena.${run}@example.com`, `Lena P. ${run}`, 390, 'dark');
  const ewa = await person(browser, `nina.${run}@example.com`, `Nina E. ${run}`, 390, 'light');
  try {
    // The organisation's Ideas first, as on every real database: a project's Ideas started before it would make its fields, and the organisation's would later make a second set.
    const board = await page.request.post('/api/v1/projects', {
      data: { key: 'IDEA', name: 'Ideas', template: 'ideas' },
      headers: { origin: new URL(page.url()).origin },
    });
    if (board.status() !== 201) {
      expect(board.status()).toBe(409);
      expect(((await board.json()) as { code: string }).code).toBe('ideas_board_exists');
    }
    await api(page, 'POST', '/projects', {
      key: KEY,
      name: NAME,
      template: 'software',
      visibility: 'organisation_read',
    });
    await api(page, 'PUT', `/projects/${KEY}/members/${jan.id}`, { role: 'Member' });
    await api(page, 'PUT', `/projects/${KEY}/members/${olek.id}`, { role: 'Viewer' });

    // Anna, the Owner, starts them from Settings › General: the Ideas page opens with the caret in the adder and the toast with Undo.
    await page.goto(`/projects/${KEY}/settings`);
    const part = page.locator('app-ideas-part');
    await expect(part).toContainText(`${NAME} has no Ideas yet.`);
    await checkAccessibility(page, 'Settings with the Ideas part');
    await part.scrollIntoViewIfNeeded();
    await shot(page, '01-settings-start-1440');
    const started = answerTo(page, 'POST', new RegExp(`^/api/v1/projects/${KEY}/ideas$`));
    await part.getByRole('button', { name: `Start Ideas for ${NAME}` }).click();
    const ideas = (await (await started).json()) as { key: string };
    expect(ideas.key).toBe(`${KEY}I`);
    await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/ideas$`));
    await expect(
      page.getByRole('status').filter({ hasText: `Ideas started for ${NAME}.` }),
    ).toBeVisible();
    const field = page.getByRole('textbox', { name: 'Put in an idea' });
    await expect(field).toBeFocused();
    await expect(page.locator('app-page-header')).toContainText(
      `What ${NAME} is weighing, before it becomes work.`,
    );
    // Its row in the project's pages, after Board (and the delivery project's Releases), current.
    const nav = page.getByRole('navigation', { name: 'Project' });
    await expect(nav.getByRole('link')).toHaveText([
      'Issues',
      'Backlog',
      'Board',
      'Releases',
      'Ideas',
      'Members',
      'Settings',
    ]);
    await expect(nav.getByRole('link', { name: 'Ideas' })).toHaveAttribute('aria-current', 'page');

    // An idea in, then Undo: the Ideas archived, back on Settings with focus on Start.
    await field.fill(IDEA);
    const put = answerTo(page, 'POST', new RegExp(`^/api/v1/projects/${KEY}I/issues$`));
    await field.press('Enter');
    expect((await put).ok()).toBe(true);
    await expect(page.locator('app-idea-adder .just')).toContainText(IDEA);
    await checkAccessibility(page, 'a project’s own Ideas');
    await shot(page, '02-ideas-started-1440');
    const undone = answerTo(page, 'POST', new RegExp(`^/api/v1/projects/${KEY}I/archive$`));
    await page.getByRole('button', { name: 'Undo' }).click();
    expect((await undone).ok()).toBe(true);
    await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/settings$`));
    await expect(
      page.getByRole('status').filter({ hasText: `Ideas for ${NAME} archived.` }),
    ).toBeVisible();
    await expect(part.getByRole('button', { name: `Start Ideas for ${NAME}` })).toBeFocused();
    await expect(nav.getByRole('link', { name: 'Ideas' })).toHaveCount(0);
    await shot(page, '03-undone-settings-1440');

    // Started again, its idea is still there.
    const again = answerTo(page, 'POST', new RegExp(`^/api/v1/projects/${KEY}/ideas$`));
    await part.getByRole('button', { name: `Start Ideas for ${NAME}` }).click();
    expect((await again).status()).toBe(200);
    await expect(page.locator('li[data-key] a.title', { hasText: IDEA })).toBeVisible();
    await expectNoDigitInSidebar(page);

    // Workspace › Ideas as places: the organisation's and the project's, each opening its list; nothing else on the page is asserted, other runs' places may be there.
    const workspace = page.getByRole('navigation', { name: 'Workspace' });
    const workspaceIdeas = workspace.getByRole('link', { name: 'All ideas', exact: true });
    const places = async (who: Page) => {
      const read = answerTo(who, 'GET', /^\/api\/v1\/ideas\/places$/);
      await who.goto('/ideas');
      expect((await read).ok()).toBe(true);
      await expect(
        who.locator('app-ideas-places-page .start, app-ideas-places-page li.place').first(),
      ).toBeVisible();
    };
    await places(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Ideas' })).toBeVisible();
    await expect(page.locator('app-page-header')).toContainText(
      'Every place where ideas are weighed that you can read.',
    );
    const ours = page.locator('li.place').filter({ hasText: `${NAME}'s ideas` });
    const theirs = page.locator('li.place').filter({ hasText: "The organisation's ideas" });
    await expect(ours).toContainText(`Everyone who reads ${NAME} reads them.`);
    await expect(ours).toContainText('No updates yet.');
    await expect(theirs).toContainText('Everyone in the organisation reads them.');
    await expect(workspaceIdeas).toHaveAttribute('aria-current', 'page');
    // No count: the header and this project's row hold no digit but the stamp (another run's people and times may stand in the organisation's row).
    const words = [await page.locator('app-page-header').innerText(), await ours.innerText()].join(
      ' ',
    );
    expect(words.replaceAll(run, '')).not.toMatch(/[0-9]/);
    await checkAccessibility(page, 'Workspace › Ideas as places');
    await shot(page, '03b-places-1440');
    await ours.getByRole('link', { name: `${NAME}'s ideas` }).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${KEY}/ideas$`));
    await expect(page.locator('li[data-key] a.title', { hasText: IDEA })).toBeVisible();
    await expect(workspaceIdeas).not.toHaveAttribute('aria-current', /.+/);
    await places(page);
    await theirs.getByRole('link', { name: "The organisation's ideas" }).click();
    await expect(page).toHaveURL(/\/projects\/IDEA\/ideas$/);
    await expect(page.locator('app-page-header')).toContainText(
      'What the business asked for, and how far each thing has come.',
    );
    await expect(workspaceIdeas).toHaveAttribute('aria-current', 'page');

    // The old addresses land where they did: /ideas with filters and Briefing on the organisation's list with them, its Board on its list.
    const stage = (await api<{ statuses: { name: string }[] }>(page, 'GET', '/ideas')).statuses[1]!
      .name;
    const pasted = `stage=${encodeURIComponent(stage)}&tab=brief`;
    await page.goto(`/ideas?${pasted}`);
    await page.waitForURL(
      (url) =>
        url.pathname === '/projects/IDEA/ideas' &&
        url.searchParams.getAll('stage').join() === stage &&
        url.searchParams.get('tab') === 'brief',
    );
    await expect(page.getByRole('tab', { name: 'Briefing' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.locator('app-ideas-filter-bar')).toContainText(stage);
    await page.goto('/projects/IDEA/board');
    await expect(page).toHaveURL(/\/projects\/IDEA\/ideas$/);

    // A start line at the foot: a second stamped project's Ideas started there, its place then among the others.
    await api(page, 'POST', '/projects', {
      key: KEY2,
      name: NAME2,
      template: 'software',
      visibility: 'organisation_read',
    });
    await places(page);
    const line = page.locator('app-ideas-places-page .start p').filter({ hasText: NAME2 });
    await expect(line).toHaveText(`${NAME2} has no Ideas. Start them`);
    await checkAccessibility(page, 'Workspace › Ideas with a start line');
    await shot(page, '03c-places-start-line-1440');
    const second = answerTo(page, 'POST', new RegExp(`^/api/v1/projects/${KEY2}/ideas$`));
    await line.getByRole('button', { name: 'Start them' }).click();
    expect((await second).status()).toBe(201);
    await expect(page).toHaveURL(new RegExp(`/projects/${KEY2}/ideas$`));
    await expect(page.getByRole('textbox', { name: 'Put in an idea' })).toBeFocused();
    await places(page);
    await expect(page.locator('li.place').filter({ hasText: `${NAME2}'s ideas` })).toBeVisible();
    await expect(
      page.locator('app-ideas-places-page .start p').filter({ hasText: NAME2 }),
    ).toHaveCount(0);

    // Kuba, its Member, at 1440 in dark: from the sidebar to the list, Briefing, the preview and the idea's page.
    await jan.page.goto(`/projects/${KEY}/issues`);
    const read = answerTo(jan.page, 'GET', new RegExp(`^/api/v1/projects/${KEY}I/ideas$`));
    await jan.page
      .getByRole('navigation', { name: 'Project' })
      .getByRole('link', { name: 'Ideas' })
      .click();
    expect((await read).ok()).toBe(true);
    const title = jan.page.locator('li[data-key] a.title', { hasText: IDEA });
    await expect(title).toBeVisible();
    await expect(jan.page.getByRole('textbox', { name: 'Put in an idea' })).toBeVisible();
    await jan.page.getByRole('tab', { name: 'Briefing' }).click();
    await expect(jan.page).toHaveURL(/tab=brief/);
    await expect(jan.page.locator('app-briefing')).toContainText(IDEA);
    await checkAccessibility(jan.page, 'Briefing of a project’s own Ideas');
    await shot(jan.page, '04-briefing-1440');
    await jan.page.getByRole('tab', { name: 'List' }).click();
    await title.click();
    await expect(jan.page).toHaveURL(new RegExp(`peek=${KEY}I-1`));
    const pane = jan.page.locator('app-issue-preview');
    await expect(pane).toContainText(IDEA);
    // Read once the idea has landed in the pane and its opening motion has ended: half way through the fade axe reads every colour as too faint.
    await expect(pane.locator('app-idea-head.shown')).toBeVisible();
    await pane.evaluate((el) =>
      Promise.all(el.getAnimations({ subtree: true }).map((each) => each.finished)),
    );
    await checkAccessibility(jan.page, 'the preview over a project’s own Ideas');
    await shot(jan.page, '05-preview-1440');
    await jan.page.goto(`/issues/${KEY}I-1`);
    const crumbs = jan.page.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(crumbs.getByRole('link')).toHaveText([NAME, 'Ideas']);
    await expect(crumbs.getByRole('link', { name: 'Ideas' })).toHaveAttribute(
      'href',
      `/projects/${KEY}/ideas`,
    );
    await expect(
      jan.page.getByRole('navigation', { name: 'Project' }).getByRole('link', { name: 'Ideas' }),
    ).toHaveAttribute('aria-current', 'page');
    await checkAccessibility(jan.page, 'an idea of a project’s own Ideas');
    await shot(jan.page, '06-idea-page-1440');
    await expectNoDigitInSidebar(jan.page);

    // The places for Kuba, at 1440 in dark, and for Lena, on a phone: their project's place among them, no scroll sideways.
    await places(jan.page);
    await expect(jan.page.locator('li.place').filter({ hasText: `${NAME}'s ideas` })).toBeVisible();
    await shot(jan.page, '06b-places-1440-dark');
    await places(olek.page);
    await expect(
      olek.page.locator('li.place').filter({ hasText: `${NAME}'s ideas` }),
    ).toBeVisible();
    expect(
      await olek.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    await checkAccessibility(olek.page, 'Workspace › Ideas at 390');
    await shot(olek.page, '06c-places-390');

    // Lena, a Viewer, on a phone: the list to read, nothing to put in.
    const olekRead = answerTo(olek.page, 'GET', new RegExp(`^/api/v1/projects/${KEY}I/ideas$`));
    await olek.page.goto(`/projects/${KEY}/ideas`);
    expect((await olekRead).ok()).toBe(true);
    await expect(olek.page.locator('li[data-key] a.title', { hasText: IDEA })).toBeVisible();
    await expect(olek.page.getByRole('textbox', { name: 'Put in an idea' })).toHaveCount(0);
    await expect(olek.page.getByRole('button', { name: 'New idea' })).toHaveCount(0);
    expect(
      await olek.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    await checkAccessibility(olek.page, 'a project’s own Ideas for a Viewer at 390');
    await shot(olek.page, '07-viewer-390');

    // The project made private: Nina, outside it, meets what a missing project shows, and nothing names it.
    await api(page, 'PATCH', `/projects/${KEY}`, {
      version: await configVersion(page, KEY),
      visibility: 'private',
    });
    const gone = answerTo(ewa.page, 'GET', new RegExp(`^/api/v1/projects/${KEY}/ideas$`));
    await ewa.page.goto(`/projects/${KEY}/ideas`);
    expect((await gone).status()).toBe(404);
    await expect(
      ewa.page.getByRole('heading', { level: 1, name: 'Project not found' }),
    ).toBeVisible();
    await expect(ewa.page).toHaveURL(new RegExp(`/projects/${KEY}/ideas$`));
    await expect(ewa.page.locator('main')).not.toContainText(NAME);
    await checkAccessibility(ewa.page, 'a private project’s Ideas for someone outside it');
    await shot(ewa.page, '08-not-found-390');
    // Its idea's page reads as one of a key that does not exist.
    const missing = async (path: string) => {
      const answered = answerTo(ewa.page, 'GET', /^\/api\/v1\/issues\//);
      await ewa.page.goto(path);
      expect((await answered).status()).toBe(404);
      // The answer is in before the page draws it: until then the loading state's heading (the key) stands there.
      await expect(
        ewa.page.getByRole('heading', { level: 1, name: 'Issue not found' }),
      ).toBeVisible();
      return (await ewa.page.locator('main').innerText()).replaceAll(path.split('/').at(-1)!, '');
    };
    const hidden = await missing(`/issues/${KEY}I-1`);
    expect(hidden).toBe(await missing('/issues/NOPEI-1'));
    expect(hidden).not.toContain(NAME);
    await expectNoDigitInSidebar(ewa.page);

    // Nina, the project private and the second archived: with one place, /ideas is the organisation's list straight away; on a database where another run's or the seed's Ideas is open to her too, the places, without this project's.
    await api(page, 'POST', `/projects/${KEY2}/archive`, {
      version: await configVersion(page, KEY2),
    });
    const hers = await api<{ places: { key: string }[] }>(ewa.page, 'GET', '/ideas/places');
    await ewa.page.goto('/ideas');
    if (hers.places.length === 1) {
      await expect(ewa.page).toHaveURL(/\/ideas$/);
      await expect(ewa.page.locator('app-ideas-page')).toBeVisible();
      await expect(ewa.page.locator('app-ideas-places-page')).toHaveCount(0);
    } else {
      test.info().annotations.push({
        type: 'places',
        description: `Nina reads ${hers.places.length} places here: the one-place case is the unit spec's.`,
      });
      await expect(
        ewa.page.locator('li.place').filter({ hasText: "The organisation's ideas" }),
      ).toBeVisible();
    }
    await expect(ewa.page.locator('main')).not.toContainText(NAME);
    await shot(ewa.page, '09-ideas-one-place-390');
  } finally {
    // The second project exists only once the flow has come that far.
    await (async () =>
      api(page, 'POST', `/projects/${KEY2}/archive`, {
        version: await configVersion(page, KEY2),
      }))().catch(() => undefined);
    await api(page, 'POST', `/projects/${KEY}/archive`, {
      version: await configVersion(page, KEY),
    }).catch(() => undefined);
    await Promise.all([jan.close(), olek.close(), ewa.close()]);
  }
});
