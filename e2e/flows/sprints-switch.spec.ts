import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { oneList } from '../backlog-view.js';
import { stampNow } from '../stamp.js';

// Sprints on or off in a project (sprints switch design). The flows share one database during a run and nothing deletes a project: the flow makes a project of its own through the API, as the other flows do, and archives it at the end.
const KEY = `Y${stampNow().toString(36).toUpperCase().slice(-7)}`;
const NAME = 'Yard check';
const CAMERA = 'Gate 3 camera';
const FENCE = 'Fence by bay 7';

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

test.beforeEach(({ page }) => oneList(page));

/** Settings › General: the Sprints switch flipped and saved with the save bar; answers the PATCH's response. */
async function switchSprints(page: Page) {
  await page.goto(`/projects/${KEY}/settings`);
  await expect(page.getByRole('heading', { level: 2, name: 'General' })).toBeVisible();
  await page.getByRole('switch', { name: 'Sprints' }).click();
  const answer = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' && response.url().endsWith(`/api/v1/projects/${KEY}`),
  );
  await page
    .getByRole('region', { name: 'Unsaved changes' })
    .getByRole('button', { name: 'Save' })
    .click();
  return answer;
}

test('Sprints off hides every sprint part and brings them back as they were; refused while a sprint runs', async ({
  page,
}) => {
  await signIn(page);
  const post = async (path: string, data: object) => {
    const answer = await page.request.post(`/api/v1/projects/${KEY}${path}`, {
      data,
      headers: origin(page),
    });
    expect(answer.ok()).toBe(true);
    return answer;
  };
  const created = await page.request.post('/api/v1/projects', {
    data: { key: KEY, name: NAME, template: 'software', visibility: 'organisation' },
    headers: origin(page),
  });
  expect(created.ok()).toBe(true);
  try {
    await post('/issues', { title: CAMERA });
    await post('/issues', { title: FENCE });
    // Sprint 1 planned from a week ahead, the camera in it.
    const { today } = (await (
      await page.request.get(`/api/v1/projects/${KEY}/sprints`)
    ).json()) as { today: string };
    const ahead = new Date(`${today}T00:00:00Z`);
    ahead.setUTCDate(ahead.getUTCDate() + 7);
    await post('/sprints', { startDate: ahead.toISOString().slice(0, 10) });
    await post('/order', { keys: [`${KEY}-1`], sprint: 1 });
    await page.setViewportSize({ width: 1440, height: 1000 });

    // 1. An Admin switches sprints off in General.
    await page.goto(`/projects/${KEY}/settings`);
    await expect(page.getByRole('switch', { name: 'Sprints' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(page.getByRole('switch', { name: 'Sprints' })).toHaveAccessibleDescription(
      'Plan work in sprints on the backlog and the board.',
    );
    expect((await switchSprints(page)).ok()).toBe(true);
    await expect(page.getByRole('switch', { name: 'Sprints' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    await expect(page.getByRole('region', { name: 'Changes saved' })).toContainText('Saved');
    await checkAccessibility(page, 'General with sprints off');

    // 2. The Backlog: no Sprints column, the list fills the sheet, every open issue in it (the camera of the hidden sprint too).
    await page.goto(`/projects/${KEY}/backlog`);
    await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
    const backlog = page.locator('[data-zone="backlog"]');
    await expect(backlog.getByText(CAMERA)).toBeVisible();
    await expect(backlog.getByText(FENCE)).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Sprints' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Plan a sprint' })).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/sprint/i);
    const header = await page.locator('app-page-header').boundingBox();
    const list = await page.locator('app-backlog-list').boundingBox();
    expect(Math.abs(header!.x + header!.width - (list!.x + list!.width))).toBeLessThanOrEqual(32);
    await checkAccessibility(page, 'Backlog with sprints off');

    // 3. An issue's Details have no Sprint row.
    await page.goto(`/issues/${KEY}-1`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(CAMERA);
    await expect(page.locator('app-details-rail dt').first()).toBeVisible();
    await expect(page.locator('app-details-rail dt', { hasText: /^Sprint$/ })).toHaveCount(0);

    // 4. Issues has no Sprint filter, and an address that keeps one ignores it.
    await page.goto(`/projects/${KEY}/issues?sprint=1`);
    await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
    const filters = page.locator('app-filter-bar');
    await expect(filters.getByRole('button', { name: /^Status/ })).toBeVisible();
    await expect(filters.getByRole('button', { name: /^Sprint/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: new RegExp(`^${KEY}-2 `) })).toBeVisible();

    // 5. The board: no scope switch, every open issue.
    await page.goto(`/projects/${KEY}/board?scope=sprint`);
    await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
    await expect(page.getByText(CAMERA)).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Board scope' })).toHaveCount(0);

    // 6. Switched on again, the planned sprint is back with its issue.
    expect((await switchSprints(page)).ok()).toBe(true);
    await page.goto(`/projects/${KEY}/backlog`);
    await expect(page.getByRole('heading', { level: 2, name: 'Sprints' })).toBeVisible();
    await expect(page.locator('[data-zone="1"]').getByText(CAMERA)).toBeVisible();
    await expect(page.locator('[data-zone="backlog"]').getByText(CAMERA)).toHaveCount(0);

    // 7. While Sprint 1 runs, switching off is refused with its name.
    const sprints = (await (await page.request.get(`/api/v1/projects/${KEY}/sprints`)).json()) as {
      sprints: { version: number }[];
    };
    const started = await page.request.patch(`/api/v1/projects/${KEY}/sprints/1`, {
      data: { version: sprints.sprints[0]!.version, startDate: today },
      headers: origin(page),
    });
    expect(started.ok()).toBe(true);
    expect((await switchSprints(page)).status()).toBe(409);
    await expect(page.getByText('End Sprint 1 first.')).toBeVisible();
  } finally {
    const project = await page.request.get(`/api/v1/projects/${KEY}`);
    if (project.ok())
      await page.request.post(`/api/v1/projects/${KEY}/archive`, {
        data: { version: ((await project.json()) as { configVersion: number }).configVersion },
        headers: origin(page),
      });
  }
});
