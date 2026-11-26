import { expect, test, type APIResponse, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';

// Links between issues, delivery 1 (links plan, task 1.10): links made through the API and over MCP show in both issues' Activity, each from its own side, and the key opens the other issue. The page has no section for links yet. The flows share one database during a run: the projects are new on every run.
const run = Date.now().toString(36);
const DSP = `L${run.slice(-6).toUpperCase()}`;
const DPF = `M${run.slice(-6).toUpperCase()}`;

/** The JSON-RPC answer of a /mcp POST, whether the server sent it as JSON or as one server-sent event. */
async function rpc(response: APIResponse): Promise<{ result?: { isError?: boolean } }> {
  const text = await response.text();
  if (!(response.headers()['content-type'] ?? '').includes('text/event-stream'))
    return JSON.parse(text) as { result?: { isError?: boolean } };
  const event = text.split('\n').find((line) => line.startsWith('data: '));
  return JSON.parse(event?.slice('data: '.length) ?? '{}') as { result?: { isError?: boolean } };
}

/** Session writes through `page.request` carry the page's origin, as the API's origin check asks (board.spec.ts). */
const origin = (page: Page) => ({ origin: new URL(page.url()).origin });
const activity = (page: Page) => page.getByRole('list', { name: 'Activity' });

test('links made through the API and over MCP read in both issues’ Activity, each from its side, at 1440 and 390, in light and dark', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();

  const post = async (path: string, data: object, status = 201) => {
    const response = await page.request.post(`/api/v1${path}`, { data, headers: origin(page) });
    expect(response.status(), path).toBe(status);
    return (await response.json()) as { key: string };
  };
  await post('/projects', { key: DSP, name: `Dispatch ${run}`, template: 'simple' });
  await post('/projects', { key: DPF, name: `Depot floor ${run}`, template: 'simple' });
  const blocker = (
    await post(`/projects/${DSP}/issues`, {
      title: 'Keep the active route when the app goes to the background',
    })
  ).key;
  const blocked = (await post(`/projects/${DSP}/issues`, { title: 'Crew app shows stale stops' }))
    .key;
  const scanner = (await post(`/projects/${DPF}/issues`, { title: 'Scanner drops reads' })).key;
  await post(`/issues/${blocked}/links`, { as: 'blocked_by', other: blocker });

  // Over MCP as an assistant would call it: the bare request context, no session; the client is named by its User-Agent.
  let token: string | null = null;
  try {
    const created = await page.request.post('/api/v1/tokens', {
      data: { name: `Shift helper ${run}`, scope: 'issues:write', expiresInDays: 1 },
      headers: origin(page),
    });
    expect(created.status()).toBe(201);
    const made = (await created.json()) as { token: { id: string }; secret: string };
    token = made.token.id;
    const linked = await request.post('/mcp', {
      headers: {
        Authorization: `Bearer ${made.secret}`,
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
        'User-Agent': 'Shift helper',
      },
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'link_issues',
          arguments: { key: scanner, as: 'relates', other: blocked },
        },
      },
    });
    expect(linked.status()).toBe(200);
    expect((await rpc(linked)).result?.isError ?? false).toBe(false);
  } finally {
    if (token !== null)
      await page.request.post(`/api/v1/tokens/${token}/revoke`, { headers: origin(page) });
  }

  // The blocked issue: newest first, the link over MCP, then the one through the API.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/issues/${blocked}`);
  await expect(activity(page)).toBeVisible();
  const lines = activity(page).locator(':scope > li');
  await expect(lines.nth(0)).toContainText(
    `Anna K. linked this issue: relates to ${scanner} over MCP · Shift helper`,
  );
  await expect(lines.nth(1)).toContainText(`Anna K. linked this issue: blocked by ${blocker}`);
  await expect(lines.nth(1).getByRole('link', { name: blocker, exact: true })).toHaveAttribute(
    'title',
    'Keep the active route when the app goes to the background',
  );
  await checkAccessibility(page, 'Activity with links at 1440');
  await page.setViewportSize({ width: 390, height: 844 });
  await checkAccessibility(page, 'Activity with links at 390');

  // The key opens the other issue, which says the same link from its side.
  await lines.nth(1).getByRole('link', { name: blocker, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/issues/${blocker}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Keep the active route when the app goes to the background',
  );
  await expect(activity(page).locator(':scope > li').first()).toContainText(
    `Anna K. linked this issue: blocks ${blocked}`,
  );
  await page.goto(`/issues/${scanner}`);
  await expect(activity(page).locator(':scope > li').first()).toContainText(
    `Anna K. linked this issue: relates to ${blocked} over MCP · Shift helper`,
  );

  // The board of Dispatch still loads with a blocked card on it.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/projects/${DSP}/board`);
  await expect(page.locator(`li[data-key="${blocked}"]`)).toBeVisible();
});
