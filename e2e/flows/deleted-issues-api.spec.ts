import { expect, test, type Page } from '@playwright/test';
import { stampNow } from '../stamp.js';

// Deleted issues plan task 1.6: delivery 1 gives the API the two reads of deleted issues for a project's Admins (delivery 2's web then shows the deleted page to Anna and "Issue not found" to Piotr). Anna deletes an issue through the API; her list and her read of it answer it with her name; Piotr, an organisation Member who reads the project, gets the 404 of a missing project and of a missing issue; the issue page, the issue list and the board still load. Its own project (Dispatch, a key new on every run), archived at the end, as the other flows do.
const run = stampNow().toString(36);
const DSP = `D${run.slice(-7).toUpperCase()}`;
const PIOTR = `Piotr ${run}`;
const TITLE = 'Route screen forgets the route after a phone call';

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

test("A deleted issue through the API: its project's Admin lists and reads it, a Member learns nothing, and every page still loads", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'anna@example.com', 'Anna K.');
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
  const key = (await post(`/projects/${DSP}/issues`, { title: TITLE })).key as string;
  const live = (await post(`/projects/${DSP}/issues`, { title: 'Depot floor scanner times out' }))
    .key as string;

  const removed = await page.request.delete(`/api/v1/issues/${key}`, { headers: origin(page) });
  expect(removed.status()).toBe(204);

  // Anna, who made the project, administers it: the list and the one read answer it, with her name, never cached.
  const listed = await page.request.get(`/api/v1/projects/${DSP}/deleted-issues`);
  expect(listed.status()).toBe(200);
  expect(listed.headers()['cache-control']).toBe('no-store');
  const list = (await listed.json()) as {
    items: { key: string; title: string; deleted: { by: { name: string } }; restorable: boolean }[];
    nextCursor: string | null;
  };
  expect(
    list.items.map((item) => [item.key, item.title, item.deleted.by.name, item.restorable]),
  ).toEqual([[key, TITLE, 'Anna K.', true]]);
  expect(list.nextCursor).toBeNull();
  const read = await page.request.get(`/api/v1/issues/${key}/deleted`);
  expect(read.status()).toBe(200);
  expect(await read.json()).toMatchObject({
    key,
    title: TITLE,
    deleted: { by: { name: 'Anna K.' } },
    restorable: true,
  });
  // The issue's own read still answers it as missing, to her too.
  expect((await page.request.get(`/api/v1/issues/${key}`)).status()).toBe(404);

  // Piotr reads the project, and cannot tell the deleted issue from one that never was.
  const second = await browser.newContext();
  try {
    const piotr = await second.newPage();
    await signIn(piotr, `piotr.${run}@example.com`, PIOTR);
    const as = async (path: string) => {
      const answer = await piotr.request.get(`/api/v1${path}`);
      return [answer.status(), await answer.text()];
    };
    expect((await piotr.request.get(`/api/v1/projects/${DSP}`)).status()).toBe(200);
    expect(await as(`/projects/${DSP}/deleted-issues`)).toEqual(
      await as('/projects/NOPE/deleted-issues'),
    );
    expect((await as(`/projects/${DSP}/deleted-issues`))[0]).toBe(404);
    const never = await as(`/issues/${DSP}-999`);
    expect(never[0]).toBe(404);
    for (const path of [
      `/issues/${key}/deleted`,
      `/issues/${live}/deleted`,
      `/issues/${DSP}-999/deleted`,
    ])
      expect(await as(path)).toEqual(never);
    // His page for the deleted key is the plain "Issue not found".
    await piotr.goto(`/issues/${key}`);
    await expect(piotr.getByRole('heading', { level: 1, name: 'Issue not found' })).toBeVisible();
  } finally {
    await second.close();
  }

  // Delivery 2 gives Anna the deleted issue's own page; the issue page, the issue list and the board load.
  await page.goto(`/issues/${key}`);
  await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
  await expect(
    page
      .getByRole('status')
      .getByText(
        new RegExp(
          `^\\s*${key} was deleted by Anna K\\. (just now|\\d+ minutes? ago)\\. Only Admins see this page\\.\\s*$`,
        ),
      ),
  ).toBeVisible();
  await page.goto(`/issues/${live}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Depot floor scanner times out' }),
  ).toBeVisible();
  await page.goto(`/projects/${DSP}/issues`);
  await expect(page.getByRole('heading', { level: 1, name: 'Issues' })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(`^${live} `) })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(`^${key} `) })).toHaveCount(0);
  await page.goto(`/projects/${DSP}/board?scope=open`);
  await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();

  const { configVersion } = (await (await page.request.get(`/api/v1/projects/${DSP}`)).json()) as {
    configVersion: number;
  };
  await post(`/projects/${DSP}/archive`, { version: configVersion });
});
