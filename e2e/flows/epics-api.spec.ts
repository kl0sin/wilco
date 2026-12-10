import { expect, test, type Page } from '@playwright/test';
import { stampNow } from '../stamp.js';

// Epics plan task 1.10: delivery 1 gives the API and MCP parents and colours, and the web only parses them. Anna puts an issue in an epic through the API; the issue page, the board, the backlog and the issue list still load every answer that carries it; Undo puts it back. Its own project (Dispatch, a key new on every run), archived at the end, as the other flows do.
const stamp = stampNow().toString(36).toUpperCase().slice(-7);
const DSP = `E${stamp}`;
const DRIVER = 'Driver app works offline in tunnels and car parks';

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

test('An epic given through the API: every page still loads the answers that carry it, and Undo takes it back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const post = async (path: string, data: object) => {
    const answer = await page.request.post(`/api/v1${path}`, { data, headers: origin(page) });
    expect(answer.ok(), `${path} answered ${answer.status()}`).toBe(true);
    return answer.json() as Promise<Record<string, unknown>>;
  };
  await post('/projects', {
    key: DSP,
    name: 'Dispatch',
    template: 'software',
    visibility: 'organisation',
  });
  const project = (await (await page.request.get(`/api/v1/projects/${DSP}`)).json()) as {
    types: { id: string; level: string }[];
  };
  const epic = await post(`/projects/${DSP}/issues`, {
    title: DRIVER,
    typeId: project.types.find((type) => type.level === 'epic')?.id,
  });
  const issue = await post(`/projects/${DSP}/issues`, {
    title: 'Route screen forgets the route after a phone call',
  });
  const [epicKey, key] = [epic.key as string, issue.key as string];
  expect(epic.epicColor).toBe('indigo');

  const placed = await post(`/projects/${DSP}/order`, { keys: [key], parent: epicKey });
  expect(placed.issues).toEqual([
    { key, sprint: null, parent: { key: epicKey, title: DRIVER, color: 'indigo' } },
  ]);

  // Each page reads an answer with the epic in it and draws as before (the tag comes in delivery 2).
  await page.goto(`/issues/${key}`);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Route screen forgets the route after a phone call',
    }),
  ).toBeVisible();
  await page.goto(`/issues/${epicKey}`);
  await expect(page.getByRole('heading', { level: 1, name: DRIVER })).toBeVisible();
  await page.goto(`/projects/${DSP}/board?scope=open`);
  await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
  // A card, as board.spec.ts finds one.
  await expect(page.locator(`li[data-key="${key}"]`)).toBeVisible();
  await page.goto(`/projects/${DSP}/backlog`);
  await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
  // A row, as backlog.spec.ts and filters.spec.ts find one: a link named by its key and title.
  const row = page.getByRole('link', { name: new RegExp(`^${key} Route screen forgets`) });
  await expect(row).toBeVisible();
  await page.goto(`/projects/${DSP}/issues`);
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
  await expect(row).toBeVisible();

  // Undo of the move puts the issue back out of the epic.
  const undone = await post(`/projects/${DSP}/undo`, { key, move: placed.move });
  expect(undone.parent).toBeNull();
  const after = (await (await page.request.get(`/api/v1/issues/${key}`)).json()) as {
    parent: unknown;
  };
  expect(after.parent).toBeNull();

  // The archive names the project's configuration version it was read at.
  const { configVersion } = (await (await page.request.get(`/api/v1/projects/${DSP}`)).json()) as {
    configVersion: number;
  };
  await post(`/projects/${DSP}/archive`, { version: configVersion });
});
