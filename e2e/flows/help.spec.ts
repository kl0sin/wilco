import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// Help in the app (help prototype, approved 2026-12-04), against the real API and the guide the image ships: the sidebar's Help row, the help home's search and categories, a help page with its rail and a picture larger, the Releases header's help as a pane beside the page (Escape, ?, Open as a page), ⌘K's Help group, and at 390 the header's help opening the page. Each test makes its own project and archives it. Invented data: Anna K., Dispatch.

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function project(page: Page): Promise<string> {
  const key = `H${stampNow().toString(36).toUpperCase().slice(-7)}`;
  const answer = await page.request.post('/api/v1/projects', {
    data: { key, name: 'Dispatch', template: 'software' },
    headers: origin(page),
  });
  expect(answer.ok()).toBe(true);
  return key;
}

async function archive(page: Page, key: string): Promise<void> {
  const answer = await page.request.get(`/api/v1/projects/${key}`);
  if (!answer.ok()) return;
  const { configVersion } = (await answer.json()) as { configVersion: number };
  await page.request.post(`/api/v1/projects/${key}/archive`, {
    data: { version: configVersion },
    headers: origin(page),
  });
}

test('finds a page from the sidebar’s Help, reads it, opens the screen’s help beside Releases, and finds help with ⌘K', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const key = await project(page);
  try {
    // The sidebar's Help, in its foot with its key cap.
    const row = page
      .getByRole('complementary', { name: 'Sidebar' })
      .getByRole('link', { name: 'Help' });
    await expect(row).toHaveAttribute('aria-keyshortcuts', '?');
    await row.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible();
    const field = page.getByLabel('What do you want to do?');
    await expect(field).toBeFocused();
    await expect(page.getByRole('heading', { level: 2, name: 'Plan' })).toBeVisible();
    // Anna is the Owner: Admin is a segment for her.
    await expect(page.getByRole('radio', { name: 'Admin' })).toHaveCount(1);
    await checkAccessibility(page, 'the help home');

    // Typing filters at once, and says why a page matched.
    await field.fill('milestone');
    const result = page.locator('app-help-results .results li').first();
    await expect(result.getByRole('link', { name: 'Plan and ship a release' })).toBeVisible();
    await expect(result).toContainText('Plan · matches “milestone”');
    await expect(page).toHaveURL(/\/help\?q=milestone$/);
    // In another category nothing matches: the line for the assistant, and the way back to every category.
    await page.locator('fieldset label', { hasText: 'Assistants' }).click();
    await expect(
      page.getByRole('heading', {
        level: 2,
        name: /Nothing in the guide matches “milestone” in Assistants/,
      }),
    ).toBeVisible();
    await expect(
      page.getByText('Look in wilco’s help for “milestone” and tell me how to do it.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Search every category' }).click();
    await result.getByRole('link', { name: 'Plan and ship a release' }).click();

    // The page: crumbs, title, its for line, "On this page" beside it, a picture larger.
    await expect(
      page.getByRole('heading', { level: 1, name: 'Plan and ship a release' }),
    ).toBeVisible();
    await expect(page).toHaveTitle('Plan and ship a release – wilco');
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(crumbs.getByRole('link')).toHaveText(['Help', 'Plan']);
    const rail = page.getByRole('navigation', { name: 'On this page' });
    await expect(rail.getByRole('link', { name: 'Ship the release' })).toBeVisible();
    await expect(rail.getByRole('link', { name: 'Related' })).toHaveCount(0);
    const picture = page.locator('app-help-article .zoom').first();
    await expect
      .poll(() => picture.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await picture.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(picture).toBeFocused();
    await rail.getByRole('link', { name: 'Ship the release' }).click();
    await expect(rail.getByRole('link', { name: 'Ship the release' })).toHaveAttribute(
      'aria-current',
      'location',
    );
    await checkAccessibility(page, 'a help page');
    // ? on a help page goes to the help home.
    await page.locator('body').press('?');
    await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible();

    // Releases: the header's help opens the pane beside the page; Escape closes it and focus goes back.
    await page.goto(`/projects/${key}/releases`);
    const help = page.getByRole('button', { name: 'Help: Plan and ship a release' });
    await expect(help).toHaveAttribute('aria-expanded', 'false');
    await help.click();
    const pane = page.getByRole('region', { name: 'Plan and ship a release' });
    await expect(
      pane.getByRole('heading', { level: 2, name: 'Plan and ship a release' }),
    ).toBeFocused();
    await expect(help).toHaveAttribute('aria-expanded', 'true');
    // The page stays live and narrows beside the pane.
    await expect(page.getByRole('heading', { level: 1, name: 'Releases' })).toBeInViewport();
    await checkAccessibility(page, 'Releases with its help beside it');
    await page.keyboard.press('Escape');
    await expect(pane).toBeHidden();
    await expect(help).toBeFocused();
    // ? opens it again; Open as a page goes to its page.
    await page.locator('body').press('?');
    await expect(pane).toBeVisible();
    await pane.getByRole('link', { name: 'Open as a page' }).click();
    await expect(page).toHaveURL(/\/help\/plan\/plan-and-ship-a-release$/);

    // ⌘K: the Help group, last, finds the page by Jira's word.
    await page.goto(`/projects/${key}/releases`);
    await expect(help).toBeVisible();
    await page.keyboard.press('ControlOrMeta+k');
    const menu = page.getByRole('dialog', { name: 'Search or jump to' });
    await expect(menu.getByRole('combobox')).toBeFocused();
    await page.keyboard.type('milestone');
    const option = menu.getByRole('option', { name: /Plan and ship a release/ });
    await expect(option).toBeVisible();
    await expect(menu.getByRole('option', { name: /Search help for “milestone”/ })).toBeVisible();
    // A question no page or issue answers gets help first: its page is selected (New issue “…” comes after it, command-menu.spec).
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('how do I ship');
    await expect(
      menu.getByRole('option', { name: /Plan and ship a release/, selected: true }),
    ).toBeVisible();
    await option.click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Plan and ship a release' }),
    ).toBeVisible();
  } finally {
    await archive(page, key);
  }
});

test('at 390 the header’s help opens the help page, and nothing scrolls sideways', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await signIn(page);
  const key = await project(page);
  try {
    await page.goto(`/projects/${key}/releases`);
    await page.getByRole('button', { name: 'Help: Plan and ship a release' }).click();
    await expect(page).toHaveURL(/\/help\/plan\/plan-and-ship-a-release$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Plan and ship a release' }),
    ).toBeVisible();
    // "On this page" folds under the title.
    await expect(page.locator('summary', { hasText: 'On this page' })).toBeVisible();
    for (const url of [
      '/help',
      '/help/assistants/connect-an-assistant',
      `/projects/${key}/releases`,
    ]) {
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      );
    }
    await page.goto('/help/assistants/connect-an-assistant');
    await checkAccessibility(page, 'a help page at 390');
  } finally {
    await archive(page, key);
  }
});

test('the pane docks only where the page keeps its room: at 1100 the help page opens, folded the pane docks and the title stays whole', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await signIn(page);
  const key = await project(page);
  try {
    await page.goto(`/projects/${key}/board`);
    const help = page.getByRole('button', { name: 'Help: Work on the board' });
    await help.click();
    await expect(page).toHaveURL(/\/help\/views\/work-on-the-board$/);
    await page.goto(`/projects/${key}/board`);
    // Folded, the sheet holds the pane and 512 px of page beside it. The key folds only a sidebar that is drawn, once the session is read: pressed before, nothing hears it.
    await expect(page.getByRole('button', { name: 'Fold the sidebar to icons' })).toBeVisible();
    await page.locator('body').press('[');
    await expect(page.locator('#wl-sidebar')).toHaveClass(/wl-collapsed/);
    await help.click();
    const pane = page.getByRole('region', { name: 'Work on the board' });
    await expect(pane).toBeVisible();
    const title = page.getByRole('heading', { level: 1, name: 'Board' });
    const box = await title.boundingBox();
    const edge = (await pane.boundingBox())?.x ?? 0;
    // One line of the title's size, and the header's actions left of the pane.
    expect(box?.height ?? 0).toBeLessThan(60);
    for (const button of await page.locator('app-page-header .actions button').all())
      expect(
        ((await button.boundingBox())?.x ?? 0) + ((await button.boundingBox())?.width ?? 0),
      ).toBeLessThanOrEqual(edge);
    // The issue list beside it keeps its titles: the Epic column leaves first.
    const created = await page.request.post(`/api/v1/projects/${key}/issues`, {
      data: { title: 'Scanner battery drains on the dock' },
      headers: origin(page),
    });
    expect(created.ok()).toBe(true);
    await page.goto(`/projects/${key}/issues`);
    await page.getByRole('button', { name: 'Help: Filter the issue list' }).click();
    const list = page.getByRole('region', { name: 'Filter the issue list' });
    await expect(list).toBeVisible();
    await expect(page.getByText('Scanner battery drains on the dock')).toBeVisible();
    // Unfolded, the page has no room for it: the pane closes.
    await page.locator('body').press('[');
    await expect(list).toBeHidden();
    // An address that is no guide path reads nothing else: the page says it is not there.
    await page.goto(`/help/..%2Fprojects/${key}`);
    await expect(page.getByRole('heading', { name: 'This help page is not there' })).toBeVisible();
  } finally {
    await archive(page, key);
  }
});

test('every screen names its help: Issues has its own beside the list, a preview and the help take turns, and a link opens another page of the guide', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const key = await project(page);
  try {
    const created = await page.request.post(`/api/v1/projects/${key}/issues`, {
      data: { title: 'Scanner battery drains on the dock' },
      headers: origin(page),
    });
    expect(created.ok()).toBe(true);
    const issue = ((await created.json()) as { key: string }).key;
    await page.goto(`/projects/${key}/issues`);
    const help = page.getByRole('button', { name: 'Help: Filter the issue list' });
    await help.click();
    const pane = page.getByRole('region', { name: 'Filter the issue list' });
    await expect(pane).toBeVisible();
    // A preview takes the docked place: the help closes, and the preview's issue draws no help of its own.
    await page.locator(`a[data-peek="${issue}"]`).click();
    const preview = page.getByRole('region', { name: `Preview of ${issue}` });
    await expect(preview).toBeVisible();
    await expect(pane).toBeHidden();
    await expect(page.locator('app-page-header .help')).toHaveCount(1);
    // The help takes it back: the preview closes, and the focus stays in the help.
    await help.click();
    await expect(pane).toBeVisible();
    await expect(preview).toBeHidden();
    await expect(page).not.toHaveURL(/peek=/);
    const heading = pane.getByRole('heading', { level: 2, name: 'Filter the issue list' });
    await expect(heading).toBeFocused();
    // Escape in a text field is the field's: the pane stays.
    await page.getByPlaceholder('Filter by title or key').focus();
    await page.keyboard.press('Escape');
    await expect(pane).toBeVisible();
    await heading.focus();
    await page.keyboard.press('Escape');
    await expect(pane).toBeHidden();
    await expect(help).toBeFocused();
    // The issue's page has its own.
    await page.goto(`/issues/${issue}`);
    await expect(
      page.getByRole('button', { name: "Help: Change an issue's details" }),
    ).toBeVisible();

    // A link between pages, to a heading of another page.
    await page.goto('/help/assistants/connect-an-assistant');
    await page.getByRole('link', { name: 'The Claude Code plugin' }).click();
    await expect(page).toHaveURL(/\/help\/assistants\/tools-and-prompts#the-claude-code-plugin$/);
    const landed = page.getByRole('heading', { level: 2, name: 'The Claude Code plugin' });
    await expect(landed).toBeInViewport();
    // Focus goes to that heading too, as "On this page" puts it there, not to the page's h1 or the body (review-phone, older than its branch).
    await expect(landed).toBeFocused();
  } finally {
    await archive(page, key);
  }
});

test('a Member browses help without the Admin category, finds an Admin page by search, and reads People’s help', async ({
  browser,
}) => {
  const run = stampNow();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  try {
    await page.goto('/sign-in');
    await page.getByLabel('Email', { exact: true }).fill(`member.${run}@example.com`);
    await page.getByLabel('Name', { exact: true }).fill(`Member ${run}`);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
    await page.goto('/help');
    await expect(page.getByRole('heading', { level: 2, name: 'Plan' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Admin' })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Admin' })).toHaveCount(0);
    await expect(page.getByText('Pages for Admins show when you search for them.')).toBeVisible();
    await page.getByLabel('What do you want to do?').fill('custom field');
    const result = page
      .locator('app-help-results .results li')
      .filter({ has: page.getByRole('link', { name: 'Add custom fields' }) });
    await expect(result).toContainText('Admin · for Admins');
    // The Admin category in the address falls back to every category.
    await page.goto('/help?cat=admin');
    await expect(page.getByRole('radio', { name: 'All' })).toBeChecked();
    // People's help is an Admin page, readable by everyone.
    await page.goto('/people');
    await page.getByRole('button', { name: 'Help: Manage people and organisation roles' }).click();
    await expect(
      page
        .getByRole('region', { name: 'Manage people and organisation roles' })
        .getByRole('heading', { level: 2, name: 'Manage people and organisation roles' }),
    ).toBeFocused();
  } finally {
    await context.close();
  }
});
