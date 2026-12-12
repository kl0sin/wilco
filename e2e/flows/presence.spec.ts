import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// Presence (live updates design, "Presence"; presence-steady option B): people each signed in on their own browser see who else has the same issue open, at its key line's end, with nothing on the page moving, never themselves, and see them go when they leave or close the tab. The flows share one database: this one makes its own project and archives it at the end.
const run = stampNow().toString(36);
const KEY = `P${run.toUpperCase().slice(-7)}`;
const HELA = { email: `hela.p.${run}@example.com`, name: `Hela ${run}` };
const ILKA = { email: `ilka.p.${run}@example.com`, name: `Ilka ${run}` };
/** How long an arrival or a leaving may take to show (the live updates' 5 s). */
const LIVE = { timeout: 5000 };

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });
const line = (where: Page | Locator) => where.locator('app-issue-header app-presence-line');
/** The words beside the faces stand whole in the line's box or are clipped away whole, never cut (review 2026-12-12). */
const wordsWholeOrGone = (where: Page | Locator) =>
  line(where).evaluate((host) => {
    const box = host.getBoundingClientRect();
    const words = host.querySelector('.words')!.getBoundingClientRect();
    const whole =
      words.top >= box.top &&
      words.bottom <= box.bottom &&
      words.left >= box.left - 0.5 &&
      words.right <= box.right + 0.5;
    return whole || words.top >= box.bottom;
  });

/** With WILCO_E2E_SHOTS set to a folder, a picture of the page there for the delivery's review; nothing otherwise. */
async function shot(page: Page, name: string): Promise<void> {
  const folder = process.env['WILCO_E2E_SHOTS'];
  if (!folder) return;
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    // The theme's colours fade (--transition-colors): the picture once they have settled.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((animation) => animation instanceof CSSTransition)
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
    );
    const { width } = page.viewportSize() ?? { width: 0 };
    await page.screenshot({ path: `${folder}/presence-${name}-${width}-${colorScheme}.png` });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

async function person(
  browser: Browser,
  who: { email: string; name: string },
  opened: BrowserContext[],
) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  opened.push(context);
  const page = await context.newPage();
  await signIn(page, who.email, who.name);
  return { context, page };
}

test('people on the same issue see each other at its key line, never themselves, and see them go', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'anna@example.com', 'Anna K.');
  const opened: BrowserContext[] = [];
  try {
    const created = await page.request.post('/api/v1/projects', {
      data: { key: KEY, name: 'Dispatch', template: 'software' },
      headers: origin(page),
    });
    expect(created.ok()).toBe(true);
    const issue = (await (
      await page.request.post(`/api/v1/projects/${KEY}/issues`, {
        data: { title: 'Show the arrival window on the driver’s app' },
        headers: origin(page),
      })
    ).json()) as { key: string };
    const address = `/issues/${issue.key}`;

    // 1. Anna and Hela open the issue: each sees the other, by name, and never themselves.
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const statusRow = page.locator('app-issue-header .row');
    const before = (await statusRow.boundingBox())?.y ?? 0;
    const hela = await person(browser, HELA, opened);
    await hela.page.goto(address);
    await expect(line(page)).toHaveText(`${HELA.name} is here`, LIVE);
    // It stands at the key line's end (presence-steady option B, the owner's pick 2026-12-12): nothing under it moves when someone arrives.
    expect(((await statusRow.boundingBox())?.y ?? 0) - before).toBe(0);
    await expect(line(hela.page)).toHaveText('Anna K. is here', LIVE);
    await expect(line(page)).not.toContainText('Anna K.');
    await shot(page, 'one');

    // 2. A third person: the words name both, by arrival, and still no count anywhere.
    const ilka = await person(browser, ILKA, opened);
    await ilka.page.goto(address);
    await expect(line(page)).toHaveText(`${HELA.name} and ${ILKA.name} are here`, LIVE);
    await expect(line(page).locator('app-face')).toHaveCount(2);
    await shot(page, 'two');

    // 3. The faces are a 24 px button listing everyone; Escape closes the list and focus is back on them. axe in light and dark, the list open.
    const faces = line(page).getByRole('button', {
      name: `Looking at this issue: ${HELA.name} and ${ILKA.name}`,
    });
    const box = await faces.boundingBox();
    expect(box && box.width >= 24 && box.height >= 24).toBe(true);
    await faces.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.names li')).toHaveText([HELA.name, ILKA.name]);
    await shot(page, 'list');
    await checkAccessibility(page, 'the issue page with the presence list open');
    await page.keyboard.press('Escape');
    await expect(page.locator('.names')).toHaveCount(0);
    await expect(faces).toBeFocused();

    // 4. Ilka leaves the issue, Hela closes her tab: each goes from Anna's line.
    await ilka.page.goto('/projects');
    await expect(line(page)).toHaveText(`${HELA.name} is here`, LIVE);
    await hela.context.close();
    await expect(line(page)).toHaveCount(0, LIVE);
    // The faces held focus when the last one went: it is on the title now, not lost.
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

    // 4b. A reader scrolled down, focus on the page itself: when the last person goes, the page is not taken back to the title and focus stays on the body (review 2026-12-12).
    await page.setViewportSize({ width: 1440, height: 420 });
    await ilka.page.goto(address);
    await expect(line(page)).toHaveText(`${ILKA.name} is here`, LIVE);
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      scrollTo(0, document.documentElement.scrollHeight);
    });
    const titleBottom = () =>
      page.getByRole('heading', { level: 1 }).evaluate((h) => h.getBoundingClientRect().bottom);
    expect(await titleBottom()).toBeLessThan(0);
    await ilka.page.goto('/projects');
    await expect(line(page)).toHaveCount(0, LIVE);
    expect(await titleBottom()).toBeLessThan(0);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 5. At 390, reduced motion: nothing under the key line moves, nothing scrolls sideways, the list stays on the screen, and the arriving face does not move.
    const still = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    opened.push(still);
    const calm = await still.newPage();
    await signIn(calm, 'anna@example.com', 'Anna K.');
    await calm.goto(address);
    await expect(calm.getByRole('heading', { level: 1 })).toBeVisible();
    const calmRow = calm.locator('app-issue-header .row');
    const calmBefore = (await calmRow.boundingBox())?.y ?? 0;
    await ilka.page.goto(address);
    await expect(line(calm)).toHaveText(`${ILKA.name} is here`, LIVE);
    expect(((await calmRow.boundingBox())?.y ?? 0) - calmBefore).toBe(0);
    expect(await wordsWholeOrGone(calm)).toBe(true);
    expect(
      await calm.evaluate(
        () =>
          document.getAnimations().filter((animation) => animation.playState === 'running').length,
      ),
    ).toBe(0);
    expect(await calm.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await shot(calm, 'one');
    await line(calm).getByRole('button').tap();
    const panel = await calm.locator('.names').boundingBox();
    expect(panel && panel.x >= 0 && panel.x + panel.width <= 390).toBe(true);
    await shot(calm, 'list');
    await checkAccessibility(calm, 'the issue page at 390 with the presence list open');
    await calm.keyboard.press('Escape');

    // 6. In a preview over the issue list (the same header): the line stands there too, and Escape closes its list before the pane.
    await page.goto(`/projects/${KEY}/issues?peek=${issue.key}`);
    const pane = page.getByRole('region', { name: /^Preview of / });
    await expect(line(pane)).toHaveText(`${ILKA.name} is here`, LIVE);
    expect(await wordsWholeOrGone(pane)).toBe(true);
    await line(pane).getByRole('button').click();
    await expect(page.locator('.names li')).toHaveText([ILKA.name]);
    await shot(page, 'pane');
    await page.keyboard.press('Escape');
    await expect(page.locator('.names')).toHaveCount(0);
    await expect(pane).toBeVisible();
    await expect(line(pane).getByRole('button')).toBeFocused();

    // 6b. A new idea at 390: its key line holds the stage control ("New, waiting to be looked at"), which keeps its form when Ilka arrives, so the title does not move (review 2026-12-12).
    // The project's own Ideas (its people are the project's, so Ilka reads it); archived with the project.
    const ideas = await page.request.post(`/api/v1/projects/${KEY}/ideas`, {
      data: {},
      headers: origin(page),
    });
    expect(ideas.ok()).toBe(true);
    const ideasKey = ((await ideas.json()) as { key: string }).key;
    const idea = (await (
      await page.request.post(`/api/v1/projects/${ideasKey}/issues`, {
        data: { title: 'Show drivers the depot’s gate times' },
        headers: origin(page),
      })
    ).json()) as { key: string };
    await calm.goto(`/issues/${idea.key}`);
    const ideaTitle = calm.getByRole('heading', { level: 1 });
    await expect(ideaTitle).toBeVisible();
    await expect(calm.locator('app-issue-header .keyline .stage')).toBeVisible();
    const ideaBefore = await ideaTitle.boundingBox();
    await ilka.page.goto(`/issues/${idea.key}`);
    await expect(line(calm)).toHaveText(`${ILKA.name} is here`, LIVE);
    expect(await ideaTitle.boundingBox()).toEqual(ideaBefore);
    expect(await calm.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await ilka.page.goto('/projects');
    await expect(line(calm)).toHaveCount(0, LIVE);
    expect(await ideaTitle.boundingBox()).toEqual(ideaBefore);
    await ilka.page.goto(address);

    // 7. At 1920, for the review's pictures.
    if (process.env['WILCO_E2E_SHOTS']) {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.goto(address);
      await expect(line(page)).toHaveText(`${ILKA.name} is here`, LIVE);
      await shot(page, 'one');
    }
  } finally {
    for (const context of opened) await context.close().catch(() => undefined);
    await page.request.post(`/api/v1/projects/${KEY}/archive`, { headers: origin(page) });
  }
});
