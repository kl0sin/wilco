import { expect, test, type Browser, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// Saved views on the Board and the Issues list (design 2026-11-30-wilco-views, delivery A). The flows share one database during a run and nothing deletes a project, so the flow makes its project, its people and its views with the run's stamp, and removes the views it made at the end.
const run = stampNow().toString(36);
const tail = run.slice(-6).toUpperCase();
const KEY = `V${tail}`;
const HIDDEN = `H${tail}`;
const NAME = `Dispatch ${run}`;
const JAN = `Jan ${run}`;
const OLEK = `Olek ${run}`;
const EWA = `Ewa ${run}`;
const BUGS = `Customer bugs ${run}`;
const RENAMED = `Bugs from customers ${run}`;
const TABLET = `Tablet work ${run}`;

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

/** wilco's own routes, as the signed-in person, with wilco's Origin. */
async function api<T>(page: Page, method: string, path: string, data?: object): Promise<T> {
  const response = await page.request.fetch(`/api/v1${path}`, {
    method,
    ...(data ? { data } : {}),
    headers: { origin: new URL(page.url()).origin },
  });
  expect(response.ok(), `${method} ${path}`).toBe(true);
  return (response.status() === 204 ? null : await response.json()) as T;
}

async function person(
  browser: Browser,
  email: string,
  name: string,
  viewport = { width: 1440, height: 900 },
) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await signIn(page, email, name);
  const me = await api<{ user: { id: string } }>(page, 'GET', '/me');
  return { context, page, id: me.user.id };
}

/** The filter row's top: a view opening must not move it (views design, "The page's head"). */
const filtersTop = async (page: Page) =>
  (await page.locator('app-page-header .filters').boundingBox())?.y;

/** Where focus is, by tag: never the body after an act. */
const focused = (page: Page) => page.evaluate(() => document.activeElement?.tagName ?? 'BODY');

const sidebarRow = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Views', exact: true })
    .getByRole('link', { name, exact: true });

test('a saved view on the board and the issue list: made, taken back, renamed, moved, changed by another, removed and put back, read-only for a Viewer, nothing for a stranger', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  const jan = await person(browser, `jan.${run}@example.com`, JAN);
  const olek = await person(browser, `olek.${run}@example.com`, OLEK);
  const ewa = await person(browser, `ewa.${run}@example.com`, EWA);
  try {
    // Anna's project, private: Jan a Member, Olek a Viewer, Ewa not on it.
    await api(page, 'POST', '/projects', {
      key: KEY,
      name: NAME,
      template: 'software',
      visibility: 'private',
    });
    await api(page, 'PUT', `/projects/${KEY}/members/${jan.id}`, { role: 'Member' });
    await api(page, 'PUT', `/projects/${KEY}/members/${olek.id}`, { role: 'Viewer' });
    const project = await api<{ types: { id: string; name: string }[] }>(
      page,
      'GET',
      `/projects/${KEY}`,
    );
    const bug = project.types.find((type) => type.name === 'Bug')?.id;
    for (const [title, labels] of [
      ['Driver app crashes when the route has no stops', ['customer']],
      ['Route sheet prints twice', []],
      ['Photo upload from the job sheet', ['tablet']],
    ] as const)
      await api(page, 'POST', `/projects/${KEY}/issues`, { title, typeId: bug, labels });

    // A running sprint with a goal, so the board's head carries the sprint, its meter and its goal: a view's crumb and a name of thirteen characters keep the filter row where it was.
    const { today } = await api<{ today: string }>(page, 'GET', `/projects/${KEY}/sprints`);
    await api(page, 'POST', `/projects/${KEY}/sprints`, {
      startDate: today,
      goal: 'Every driver sees the whole route before the morning run',
    });
    await page.goto(`/projects/${KEY}/board?type=Bug`);
    await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
    await expect(page.locator('app-sprint-meter').filter({ visible: true })).toBeVisible();
    const plain = await filtersTop(page);
    const short = await api<{ id: string }>(page, 'POST', `/projects/${KEY}/views`, {
      page: 'board',
      name: 'Customer bugs',
      query: 'type=Bug',
    });
    await page.goto(`/projects/${KEY}/board?type=Bug&view=${short.id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Customer bugs' })).toBeVisible();
    await expect(page.locator('app-sprint-meter').filter({ visible: true })).toBeVisible();
    expect(await filtersTop(page)).toBe(plain);
    await api(page, 'DELETE', `/projects/${KEY}/views/${short.id}?version=1`);

    // A name of 44 characters at 1440 beside the open sidebar: the head does not grow, so the filter row stays where it was and the lanes stand where the outline drew them; the sprint's line shows what fits whole, never a sliver of it (minors round 6, fix round).
    const LONG = 'Every bug a customer told us about this week';
    // A visit the server has stamped (the whole board, no filter: BoardStore.stampOnceWhole), so the board draws its since-line as the outline does for someone who came before (BoardStore.returning).
    const stamped = page.waitForResponse(
      (answer) => answer.url().endsWith(`/projects/${KEY}/board/visit`) && answer.status() === 204,
    );
    await page.goto(`/projects/${KEY}/board`);
    await stamped;
    const long = await api<{ id: string }>(page, 'POST', `/projects/${KEY}/views`, {
      page: 'board',
      name: LONG,
      query: 'type=Bug',
    });
    const boardAnswer = (url: URL) => url.pathname === `/api/v1/projects/${KEY}/board`;
    let release = () => undefined as void;
    const held = new Promise<void>((done) => (release = done));
    await page.route(boardAnswer, async (route) => {
      await held;
      await route.continue().catch(() => undefined);
    });
    await page.goto(`/projects/${KEY}/board?type=Bug&view=${long.id}`);
    const outline = page.locator('app-board-skeleton .column').first();
    await expect(outline).toBeAttached();
    const before = await outline.boundingBox();
    release();
    await page.unroute(boardAnswer);
    await expect(page.getByRole('heading', { level: 1, name: LONG })).toBeVisible();
    const lane = await page.locator('app-board-column').first().boundingBox();
    expect([lane?.x, lane?.y], 'the first lane on arrival').toEqual([before?.x, before?.y]);
    expect(await filtersTop(page)).toBe(plain);
    // Every piece of the sprint's line in sight stands whole on the title's line: none clipped, none stacked under it.
    const pieces = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const [title, lead, text] = [rect('h1'), rect('.lead'), rect('app-page-header .text')];
      return [...document.querySelectorAll('.lead > *')]
        .map((part) => part.getBoundingClientRect())
        .filter((at) => at.width > 0 && at.top < Math.min(lead.bottom, text.bottom))
        .map(
          (at) =>
            at.top >= title.top - 0.5 &&
            at.bottom <= title.bottom + 0.5 &&
            at.left >= lead.left - 0.5 &&
            at.right <= Math.min(lead.right, text.right) + 0.5,
        );
    });
    expect(pieces.every(Boolean), 'a piece of the sprint line cut').toBe(true);
    await api(page, 'DELETE', `/projects/${KEY}/views/${long.id}?version=1`);

    // A label filter on the board: Save as a view, V, a name, Enter.
    await page.goto(`/projects/${KEY}/board?scope=open&label=customer`);
    await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save as a view' })).toBeVisible();
    await page.locator('body').press('v');
    const field = page.getByRole('textbox', { name: 'A name for this view' });
    await expect(field).toBeFocused();
    await field.fill(BUGS);
    await field.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: BUGS })).toBeVisible();
    await expect(page).toHaveURL(/view=/);
    await expect(
      page.getByRole('status').filter({ hasText: `Saved ${BUGS} for everyone on ${NAME}.` }),
    ).toBeVisible();
    await expect(sidebarRow(page, BUGS)).toHaveAttribute('aria-current', 'page');
    await checkAccessibility(page, 'the board with a view open');

    // Undo takes it back: the page is the board again with the same filters, focus on its heading.
    await page.getByRole('button', { name: 'Undo' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
    await expect(page).not.toHaveURL(/view=/);
    await expect(sidebarRow(page, BUGS)).toHaveCount(0);
    await expect.poll(() => focused(page)).toBe('H1');

    // Again, then rename it from its options in the sidebar.
    await page.getByRole('button', { name: 'Save as a view' }).click();
    await page.getByRole('textbox', { name: 'A name for this view' }).fill(BUGS);
    await page.getByRole('textbox', { name: 'A name for this view' }).press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: BUGS })).toBeVisible();
    await sidebarRow(page, BUGS).hover();
    await page.getByRole('button', { name: `Options of the view ${BUGS}` }).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const rename = page.getByRole('textbox', { name: 'A new name for the view' });
    await expect(rename).toBeFocused();
    await rename.fill(RENAMED);
    await rename.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: RENAMED })).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: `Renamed to ${RENAMED} for everyone.` }),
    ).toBeVisible();

    // The same on the issue list: a second view, then moved above the first with Alt+ArrowUp.
    await page.goto(`/projects/${KEY}/issues?label=tablet`);
    await page.getByRole('button', { name: 'Save as a view' }).click();
    await page.getByRole('textbox', { name: 'A name for this view' }).fill(TABLET);
    await page.getByRole('textbox', { name: 'A name for this view' }).press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: TABLET })).toBeVisible();
    const rows = page.getByRole('navigation', { name: 'Views', exact: true }).getByRole('link');
    await expect(rows).toHaveText([RENAMED, TABLET]);
    await sidebarRow(page, TABLET).focus();
    await page.keyboard.press('Alt+ArrowUp');
    await expect(rows).toHaveText([TABLET, RENAMED]);
    await expect(sidebarRow(page, TABLET)).toBeFocused();

    // Jan opens the board view, adds a filter, and saves it for everyone.
    const views = await api<{ id: string; name: string; query: string }[]>(
      page,
      'GET',
      `/projects/${KEY}/views`,
    );
    const bugs = views.find((view) => view.name === RENAMED);
    if (!bugs) throw new Error('The board view is not there.');
    await jan.page.goto(`/projects/${KEY}/board?${bugs.query}&type=Bug&view=${bugs.id}`);
    await expect(
      jan.page.getByText(`${RENAMED} changed, for you until it is saved.`),
    ).toBeVisible();
    await jan.page.getByRole('button', { name: 'Save for everyone' }).click();
    await expect(
      jan.page.getByRole('status').filter({ hasText: `Saved ${RENAMED} for everyone.` }),
    ).toBeVisible();

    // Anna sees who changed it last in its options.
    await page.goto(`/projects/${KEY}/board`);
    await sidebarRow(page, RENAMED).hover();
    await page.getByRole('button', { name: `Options of the view ${RENAMED}` }).click();
    await expect(
      page.getByText(`Made by Anna K. Changed by ${JAN},`, { exact: false }),
    ).toBeVisible();

    // Remove for everyone, with Undo: the same view comes back.
    await page.getByRole('menuitem', { name: 'Remove for everyone' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: `Removed ${RENAMED} for everyone.` }),
    ).toBeVisible();
    await expect(sidebarRow(page, RENAMED)).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(sidebarRow(page, RENAMED)).toBeVisible();
    await expect(sidebarRow(page, RENAMED)).toBeFocused();

    // Olek, a Viewer, reads the views, copies the address and saves nothing: no V.
    await olek.page.goto(`/projects/${KEY}/board?scope=open&label=tablet`);
    await expect(olek.page.getByRole('button', { name: 'Copy the address' })).toBeVisible();
    await expect(olek.page.getByRole('button', { name: 'Save as a view' })).toHaveCount(0);
    await olek.page.locator('body').press('v');
    await expect(olek.page.getByRole('textbox', { name: 'A name for this view' })).toHaveCount(0);
    await sidebarRow(olek.page, RENAMED).hover();
    await olek.page.getByRole('button', { name: `Options of the view ${RENAMED}` }).click();
    await expect(olek.page.getByRole('menuitem')).toHaveText(['Copy its address']);

    // Ewa, not on the private project, meets "Project not found" on a pasted view link, and nothing names it.
    await api(page, 'POST', '/projects', {
      key: HIDDEN,
      name: `Hidden ${run}`,
      template: 'software',
      visibility: 'private',
    });
    const hidden = await api<{ id: string }>(page, 'POST', `/projects/${HIDDEN}/views`, {
      page: 'board',
      name: `Secret view ${run}`,
      query: 'type=Bug',
    });
    await ewa.page.goto(`/projects/${HIDDEN}/board?type=Bug&view=${hidden.id}`);
    await expect(
      ewa.page.getByRole('heading', { level: 1, name: 'Project not found' }),
    ).toBeVisible();
    await expect(ewa.page.locator('body')).not.toContainText(`Hidden ${run}`);
    await expect(ewa.page.locator('body')).not.toContainText(`Secret view ${run}`);
    await expect(ewa.page).toHaveURL(new RegExp(`view=${hidden.id}`));

    // At 390 with touch: the view's head wraps whole, its options are drawn, nothing scrolls sideways.
    const narrow = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    try {
      const phone = await narrow.newPage();
      await signIn(phone, 'anna@example.com', 'Anna K.');
      await phone.goto(`/projects/${KEY}/board?${bugs.query}&type=Bug&view=${bugs.id}`);
      await expect(phone.getByRole('heading', { level: 1, name: RENAMED })).toBeVisible();
      expect(
        await phone.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
      await phone.getByRole('button', { name: /menu/i }).first().click();
      await expect(phone.getByRole('button', { name: `Options of the view ${RENAMED}` })).toHaveCSS(
        'opacity',
        '1',
      );
    } finally {
      await narrow.close();
    }

    // What the run made goes again.
    for (const view of await api<{ id: string; version: number }[]>(
      page,
      'GET',
      `/projects/${KEY}/views`,
    ))
      await api(page, 'DELETE', `/projects/${KEY}/views/${view.id}?version=${view.version}`);
    await api(page, 'DELETE', `/projects/${HIDDEN}/views/${hidden.id}?version=1`);
  } finally {
    await Promise.all([jan.context.close(), olek.context.close(), ewa.context.close()]);
  }
});
