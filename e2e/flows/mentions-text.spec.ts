import { stampNow } from '../stamp.js';
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type Page,
} from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';

// Mentions in the text (For you plan, Task 4a.5): an assistant writes a mention in the stored form over MCP, the id read by find_users; the issue page draws it as "@" and the person's current name, not the label it was written with, never as a link or a pill and with no id in the page; a description holding a mention is edited around it in the real editor and the mention comes back byte for byte. At 1440 and at 390 with touch, light and dark. Its own project and people, stamped with the run, so a run on the same database never meets another's. Invented data only.
const run = stampNow().toString(36).toUpperCase().slice(-6);
const KEY = `MT${run}`;
const ISSUE = `${KEY}-1`;
const ANNA = { email: 'anna@example.com', name: 'Anna K.' };
const PIOTR = { email: `piotr.${run.toLowerCase()}@example.com`, name: `Piotr ${run}` };

const origin = (page: Page) => ({ origin: new URL(page.url()).origin });

async function signIn(page: Page, who: { email: string; name: string }): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(who.email);
  await page.getByLabel('Name', { exact: true }).fill(who.name);
  const answered = page.waitForResponse((response) => response.url().includes('/sign-in'));
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  expect((await answered).ok()).toBe(true);
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

/** The JSON-RPC answer of a /mcp POST, whether the server sent it as JSON or as one server-sent event. */
async function rpc(
  response: APIResponse,
): Promise<{ result?: { isError?: boolean; structuredContent?: Record<string, unknown> } }> {
  const text = await response.text();
  const body = (response.headers()['content-type'] ?? '').includes('text/event-stream')
    ? (text
        .split('\n')
        .find((line) => line.startsWith('data: '))
        ?.slice('data: '.length) ?? '{}')
    : text;
  return JSON.parse(body) as {
    result?: { isError?: boolean; structuredContent?: Record<string, unknown> };
  };
}

/** A tool called over MCP as an assistant would: the bare request context and the token, no session. */
async function tool(request: APIRequestContext, secret: string, name: string, args: object) {
  const answer = await request.post('/mcp', {
    headers: {
      Authorization: `Bearer ${secret}`,
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-11-25',
      'User-Agent': 'Shift helper',
    },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
  });
  expect(answer.status()).toBe(200);
  const { result } = await rpc(answer);
  expect(result?.isError ?? false).toBe(false);
  return result?.structuredContent ?? {};
}

const stored = async (page: Page) =>
  ((await (await page.request.get(`/api/v1/issues/${ISSUE}`)).json()) as { description: string })
    .description;

async function issuePage(browser: Browser, width: number, colorScheme: 'light' | 'dark') {
  const touch = width < 640;
  const context = await browser.newContext({
    viewport: { width, height: touch ? 844 : 900 },
    ...(touch ? { hasTouch: true, isMobile: true } : {}),
    colorScheme,
  });
  const page = await context.newPage();
  await signIn(page, ANNA);
  await page.goto(`/issues/${ISSUE}`);
  await expect(page.getByRole('list', { name: 'Activity' })).toBeVisible();
  return { context, page };
}

test('a mention written over MCP is drawn with the current name, and survives an edit of the description around it', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(240_000);
  await signIn(page, ANNA);
  const piotrContext = await browser.newContext();
  let token: { id: string; secret: string } | null = null;
  const piotr = await piotrContext.newPage();
  try {
    await signIn(piotr, PIOTR);
    // Anna's project, read by the whole organisation, with one issue whose description names Piotr.
    expect(
      (
        await page.request.post('/api/v1/projects', {
          data: {
            key: KEY,
            name: `Dispatch ${run}`,
            template: 'software',
            visibility: 'organisation',
          },
          headers: origin(page),
        })
      ).ok(),
    ).toBe(true);
    const made = await piotr.request.post('/api/v1/tokens', {
      data: { name: `Shift helper ${run}`, scope: 'issues:write', expiresInDays: 1 },
      headers: origin(piotr),
    });
    expect(made.status()).toBe(201);
    const created = (await made.json()) as { token: { id: string }; secret: string };
    token = { id: created.token.id, secret: created.secret };
    const found = (await tool(request, token.secret, 'find_users', { query: ANNA.email })) as {
      users: { id: string; name: string }[];
    };
    const anna = found.users.find((user) => user.name === ANNA.name);
    expect(anna).toBeDefined();
    const me = (await tool(request, token.secret, 'find_users', { query: PIOTR.email })) as {
      users: { id: string }[];
    };
    const piotrId = me.users[0]!.id;
    const description = `Ask [@${PIOTR.name}](mention:user/${piotrId}) about the depot printer.`;
    expect(
      (
        await page.request.post(`/api/v1/projects/${KEY}/issues`, {
          data: { title: `Arrival window is off ${run}`, description },
          headers: origin(page),
        })
      ).ok(),
    ).toBe(true);
    // The assistant writes the mention with a label of its own: the page draws the name the person has now.
    await tool(request, token.secret, 'add_comment', {
      key: ISSUE,
      body: `Can you check the arrival window, [@Anna](mention:user/${anna!.id})? Night shift ${run}.`,
    });

    for (const [width, colorScheme] of [
      [1440, 'light'],
      [1440, 'dark'],
      [390, 'light'],
      [390, 'dark'],
    ] as const) {
      const { context, page: shown } = await issuePage(browser, width, colorScheme);
      const comment = shown.locator('ol.wl-entries > li').filter({ hasText: `Night shift ${run}` });
      const mention = comment.locator('.wl-mention');
      await expect(mention).toHaveText(`@${ANNA.name}`);
      await expect(comment.locator('a', { hasText: '@' })).toHaveCount(0);
      expect(
        await mention.evaluate((node) => {
          const style = getComputedStyle(node);
          return [
            style.fontWeight,
            style.backgroundColor,
            style.boxShadow,
            style.textDecorationLine,
          ];
        }),
      ).toEqual(['600', 'rgba(0, 0, 0, 0)', 'none', 'none']);
      await expect(shown.locator('app-description-card .wl-mention')).toHaveText(`@${PIOTR.name}`);
      expect(await shown.locator('main').innerHTML()).not.toMatch(
        new RegExp(`mention:user|${anna!.id}|${piotrId}`),
      );
      expect(
        await shown.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);
      if (width === 1440 && colorScheme === 'light')
        await checkAccessibility(shown, 'mentions on the issue page');
      await context.close();
    }

    // E opens the description; typing before and after the mention leaves the mention's bytes as they were.
    await page.goto(`/issues/${ISSUE}`);
    await page.getByRole('heading', { level: 2, name: 'Description' }).click();
    await page.keyboard.press('e');
    const editor = page.locator('.ProseMirror');
    await expect(editor).toBeFocused();
    await expect(editor.locator('.wl-mention')).toHaveText(`@${PIOTR.name}`);
    await expect(page.getByRole('group', { name: 'Kept as Markdown' })).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' Today, please.');
    // To the start of the text (Home is not a line start in every browser on every system).
    await editor.evaluate((node) =>
      (
        node as unknown as { editor: { commands: { setTextSelection(at: number): void } } }
      ).editor.commands.setTextSelection(1),
    );
    await page.keyboard.type('Night shift: ');
    // The whole text cut and pasted back through the editor's own clipboard handling: the person stays mentioned, and the id is only ever on the clipboard, never in the page.
    expect(
      await editor.evaluate((node) => {
        (
          node as unknown as { editor: { commands: { selectAll(): void } } }
        ).editor.commands.selectAll();
        const data = new DataTransfer();
        const send = (type: string) =>
          node.dispatchEvent(
            new ClipboardEvent(type, { clipboardData: data, bubbles: true, cancelable: true }),
          );
        send('cut');
        const emptied = node.textContent;
        send('paste');
        return [
          emptied,
          data.getData('text/html').includes('data-mention'),
          node.innerHTML.includes('data-mention'),
        ];
      }),
    ).toEqual(['', true, false]);
    await expect(editor.locator('.wl-mention')).toHaveText(`@${PIOTR.name}`);
    const save = page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' && response.url().endsWith(`/issues/${ISSUE}`),
    );
    await page.keyboard.press('ControlOrMeta+Enter');
    expect((await save).ok()).toBe(true);
    await expect(page.getByRole('button', { name: 'Edit description' })).toBeFocused();
    expect(await stored(page)).toBe(`Night shift: ${description} Today, please.`);
  } finally {
    if (token)
      await piotr.request.post(`/api/v1/tokens/${token.id}/revoke`, {
        data: {},
        headers: origin(piotr),
      });
    await piotrContext.close();
  }
});
