import { expect, test, type Page } from '@playwright/test';
import { stampNow } from '../stamp.js';

// Ideas plan task 1.10: delivery 1 gives the API and MCP the Ideas board, and the web only parses its answers. Anna makes the board (or finds it: one per organisation, and the flows share one database during a run), puts an idea in, posts a status update and attaches an epic of her own Dispatch project (a key new on every run) through the routes; the idea's page, the epic's page, the backlog and the board still load, and the idea's Activity says the update in one line. Dispatch is archived at the end, as the other flows do; the board stays for the flows after it.
const stamp = stampNow().toString(36).toUpperCase().slice(-7);
const DSP = `I${stamp}`;
// With the run's stamp: the seed has an idea and an epic of these words, and the flows after this one find theirs by title.
const IDEA = `Drivers can work a whole shift without signal (${stamp})`;
const EPIC = `Driver app works offline in tunnels and car parks (${stamp})`;

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

test('The Ideas board through the API: an update and an attached epic, and every page still loads their answers', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const post = async (path: string, data: object, ok: readonly number[] = [200, 201]) => {
    const answer = await page.request.post(`/api/v1${path}`, { data, headers: origin(page) });
    expect(ok, `${path} answered ${answer.status()}`).toContain(answer.status());
    return answer.json() as Promise<Record<string, unknown>>;
  };
  const get = async <T>(path: string) => {
    const answer = await page.request.get(`/api/v1${path}`);
    expect(answer.status(), `${path} answered ${answer.status()}`).toBe(200);
    return answer.json() as Promise<T>;
  };

  // The board from its template; a second create answers 409 ideas_board_exists, and then the one board is read.
  const made = await post(
    '/projects',
    { key: 'IDEA', name: 'Ideas', template: 'ideas' },
    [201, 409],
  );
  if ('code' in made) expect(made.code).toBe('ideas_board_exists');
  const board = await get<{ project: { key: string; archived: boolean } }>('/ideas');
  expect(board.project.archived).toBe(false);
  const boardKey = board.project.key;

  await post('/projects', {
    key: DSP,
    name: 'Dispatch',
    template: 'software',
    visibility: 'organisation',
  });
  const dispatch = await get<{ types: { id: string; level: string }[] }>(`/projects/${DSP}`);
  const epic = await post(`/projects/${DSP}/issues`, {
    title: EPIC,
    typeId: dispatch.types.find((type) => type.level === 'epic')?.id,
  });
  const task = await post(`/projects/${DSP}/issues`, { title: 'Stops kept offline' });
  const [epicKey, taskKey] = [epic.key as string, task.key as string];
  await post(`/projects/${DSP}/order`, { keys: [taskKey], parent: epicKey });

  const idea = await post(`/projects/${boardKey}/issues`, {
    title: IDEA,
    description:
      "The driver app keeps the day's stops, photos and signatures.\n\nWhy it matters: tunnels.",
  });
  const ideaKey = idea.key as string;
  expect([idea.projectKind, idea.delivers]).toEqual(['ideas', null]);
  const update = await post(`/issues/${ideaKey}/updates`, {
    health: 'on_track',
    body: 'Tunnel test passed at the Northgate depot.',
  });
  expect(update.health).toBe('on_track');
  await post(`/issues/${ideaKey}/links`, { as: 'delivered_by', other: epicKey });

  // The answers carry the share and the way back.
  const state = await get<{ delivery: object; items: { visible: boolean }[] }>(`/ideas/${ideaKey}`);
  expect(state.delivery).toEqual({
    attached: true,
    empty: false,
    done: 0,
    inProgress: 0,
    doneWeekAgo: 0,
  });
  expect(state.items.map((item) => item.visible)).toEqual([true]);
  const row = (
    await get<{ items: { key: string; pitch: string; latestUpdate: unknown }[] }>('/ideas')
  ).items.find((item) => item.key === ideaKey);
  expect(row?.pitch).toBe("The driver app keeps the day's stops, photos and signatures.");
  expect(row?.latestUpdate).toMatchObject({ health: 'on_track' });
  expect((await get<{ delivers: unknown }>(`/issues/${epicKey}`)).delivers).toEqual({
    key: ideaKey,
    title: IDEA,
  });

  // The idea's page is the issue page, and its history says the update in one line: the section shows comments first, the history behind "Show the history" (ideas design, "Comments").
  await page.goto(`/issues/${ideaKey}`);
  await expect(page.getByRole('heading', { level: 1, name: IDEA })).toBeVisible();
  const history = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname === `/api/v1/issues/${ideaKey}/activity` &&
      !new URL(response.url()).searchParams.has('show'),
  );
  await page.getByRole('button', { name: 'Show the history' }).click();
  expect((await history).ok()).toBe(true);
  const activity = page.getByRole('list', { name: 'Activity' });
  await expect(activity.getByText('posted a status update: On track')).toBeVisible();
  await expect(activity).not.toContainText('Tunnel test passed at the Northgate depot.');

  // The epic's page, the backlog and the board still load and draw what they drew.
  await page.goto(`/issues/${epicKey}`);
  await expect(page.getByRole('heading', { level: 1, name: EPIC })).toBeVisible();
  await page.goto(`/projects/${DSP}/backlog`);
  await expect(page.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: new RegExp(`^${taskKey} Stops kept offline`) }),
  ).toBeVisible();
  await page.goto(`/projects/${DSP}/board?scope=open`);
  await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
  await expect(page.locator(`li[data-key="${taskKey}"]`)).toBeVisible();

  const { configVersion } = await get<{ configVersion: number }>(`/projects/${DSP}`);
  await post(`/projects/${DSP}/archive`, { version: configVersion });
});
