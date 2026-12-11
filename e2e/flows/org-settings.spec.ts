import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { stampNow } from '../stamp.js';

// The flows share one database during a run, and the organisation's zone counts every project's days: this flow puts the name and the zone back as it found them, in its finally too.
const run = stampNow().toString(36);
const PIOTR = { email: `piotr.org.${run}@example.com`, name: `Piotr ${run}` };

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

interface Organisation {
  name: string;
  timeZone: string;
  version: number;
}

test('organisation settings: an Owner renames it and moves its days to another zone after reading what changes, and sees the running wilco; a Member reads them and is told no version', async ({
  page,
  browser,
}) => {
  await signIn(page, 'anna@example.com', 'Anna K.');
  const origin = new URL(page.url()).origin;
  const before = (await (await page.request.get('/api/v1/organisation')).json()) as Organisation;
  // The organisation's day is every project's (sprints, "today", "a week ago"), and other flows run beside this one: so the days move to a zone whose day is the stack's (a new database has no zone: UTC). Reykjavik keeps UTC all year, so no other flow's day moves.
  expect(before.timeZone).toBe('UTC');
  const zone = 'Atlantic/Reykjavik';
  const city = 'Reykjavik';
  try {
    // From the sidebar's Workspace group: Organisation, General first.
    await page
      .getByRole('navigation', { name: 'Workspace' })
      .getByRole('link', { name: 'Organisation' })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Organisation settings' }),
    ).toBeVisible();
    const sections = page.getByRole('navigation', { name: 'Organisation settings' });
    await expect(sections.getByRole('link', { name: 'General' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('heading', { level: 2, name: 'General' })).toBeVisible();
    const name = page.getByLabel('Name', { exact: true });
    await expect(name).toHaveValue(before.name);
    // Under General, the running wilco (update notice design): the stack runs a development build, so no release is offered and the sidebar has no update line.
    await expect(page.getByRole('heading', { level: 2, name: 'wilco version' })).toBeVisible();
    await expect(page.getByText('This is a development build of wilco.')).toBeVisible();
    await expect(page.getByRole('link', { name: /^wilco .* is out$/ })).toHaveCount(0);
    await checkAccessibility(page, 'the organisation’s settings');

    // The zone, found by its city in the picker; what it does to the days is said before saving.
    const picker = page.getByRole('button', { name: /^Time zone/ });
    await picker.click();
    await expect(
      page.getByRole('searchbox', { name: 'Find a city, a region or an offset' }),
    ).toBeFocused();
    await page.keyboard.type(city.toLowerCase());
    await expect(page.getByRole('option').first()).toContainText(city);
    await checkAccessibility(page, 'the time zone picker');
    await page.keyboard.press('Enter');
    await expect(picker).toBeFocused();
    await expect(picker).toContainText(city);
    await expect(page.getByRole('heading', { level: 3, name: 'Before you save' })).toBeVisible();
    await expect(page.getByText(`Days will end at midnight in ${city}`)).toBeVisible();

    // Leaving with the change unsaved asks first; staying keeps it.
    await page.getByRole('link', { name: 'Custom fields' }).click();
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await leave.getByRole('button', { name: 'Stay' }).click();
    await expect(picker).toContainText(city);

    await name.fill(`Depot crew ${run}`);
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' && response.url().endsWith('/api/v1/organisation'),
    );
    await page
      .getByRole('region', { name: 'Unsaved changes' })
      .getByRole('button', { name: 'Save' })
      .click();
    expect((await saved).ok()).toBe(true);
    await expect(page.getByRole('region', { name: 'Changes saved' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Before you save' })).toHaveCount(0);

    // Custom fields is a section of the same page now.
    await sections.getByRole('link', { name: 'Custom fields' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Custom fields' })).toBeVisible();
    await expect(page).toHaveURL(/\/settings\/fields$/);

    // A Member reads the name and the zone, with no section links and nothing to change.
    const other = await browser.newContext();
    const piotr = await other.newPage();
    // A Member is never told about versions, and the web never asks for one.
    const versionAsks: string[] = [];
    piotr.on('request', (request) => {
      if (request.url().endsWith('/api/v1/organisation/version')) versionAsks.push(request.url());
    });
    await signIn(piotr, PIOTR.email, PIOTR.name);
    await piotr.goto('/settings');
    await expect(piotr.getByText('Only an Owner can change the name and time zone.')).toBeVisible();
    await expect(piotr.getByRole('navigation', { name: 'Organisation settings' })).toHaveCount(0);
    await expect(piotr.getByRole('definition').first()).toHaveText(`Depot crew ${run}`);
    await expect(piotr.getByRole('definition').nth(1)).toContainText(`${city}, `);
    await expect(piotr.getByRole('textbox')).toHaveCount(0);
    await expect(piotr.getByRole('heading', { name: 'wilco version' })).toHaveCount(0);
    expect(versionAsks).toEqual([]);
    await checkAccessibility(piotr, 'the organisation’s settings for a Member');

    // At 390 px: one column, no sideways scroll.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/settings');
    await expect(page.getByLabel('Name', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await checkAccessibility(page, 'the organisation’s settings at 390 px');
    await other.close();
  } finally {
    const now = (await (await page.request.get('/api/v1/organisation')).json()) as Organisation;
    await page.request.patch('/api/v1/organisation', {
      data: { name: before.name, timeZone: before.timeZone, version: now.version },
      headers: { origin },
    });
  }
});
