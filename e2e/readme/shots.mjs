// The README's pictures in docs/readme/, each in light and dark, at 2x, without numbered marks. Run against a test stack filled by scripts/demo-seed.mjs after e2e/demo-people.mjs gave its people their fixed ids (so each has the same face in every picture), never port 3000:
//   WILCO_URL=http://localhost:3270 node e2e/readme/shots.mjs [board consent assistant]
// Give it a fresh seed of its own, never the guide's: `board` is Anna's first look at Dispatch's board after the seed, the one look that marks the cards changed since the last visit, and the guide's board picture (views.mjs) needs that look too. `board` makes the rest of its state through the API without opening the board (Dispatch's requests, so DSP-42 is among the cards; DSP-12 blocked by DSP-13; the two saved views; an assistant of Anna's that has connected, so the sidebar has its plain Connect row), and writes nothing in docs/guide. `assistant` signs in as Claude Code through the consent page, then drives /mcp with the MCP SDK client named "Claude Code": it starts DSP-16 and comments on it, so the issue's activity says "over MCP · Claude Code", and draws the calls that ran, with their real answers, as a plain terminal beside the issue page. It changes DSP-16, so it runs once per seed.
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { checkId } from '../demo-people.mjs';
import { customer, requests } from '../guide/shots/requests.mjs';
import { VIEWS } from '../guide/shots/views.mjs';

const BASE = process.env.WILCO_URL ?? '';
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE) || BASE.endsWith(':3000'))
  throw new Error('Set WILCO_URL to a test stack, such as http://localhost:3270. Never port 3000.');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, 'docs/readme');
// The MCP SDK client is a dependency of the API, not of the flows.
const { Client, StreamableHTTPClientTransport } = createRequire(
  join(ROOT, 'apps/api/package.json'),
)('@modelcontextprotocol/client');
const THEMES = ['light', 'dark'];
const ISSUE = 'DSP-16';

const browser = await chromium.launch({ channel: process.env.WILCO_E2E_CHANNEL || undefined });

/** A page in a context of its own, signed in as a seeded person through the development sign-in. */
async function open(who, name, viewport) {
  const context = await browser.newContext({
    baseURL: BASE,
    viewport,
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
    colorScheme: 'light',
    // Times and "Use your time zone" read the same on every machine that runs the shots.
    timezoneId: 'UTC',
  });
  await context.addInitScript(() => localStorage.setItem('wilco.theme', 'light'));
  const page = await context.newPage();
  const signed = await page.request.post('/api/auth/dev/sign-in', {
    data: { email: `${who}@example.com`, name },
    headers: { origin: BASE },
  });
  if (!signed.ok()) throw new Error(`Sign-in of ${who}: ${signed.status()}`);
  checkId(who, (await signed.json()).userId);
  return page;
}

/** Switches the page's theme in place, so a state that lasts one look (the board's marks) is shot in both. */
async function theme(page, choice) {
  await page.emulateMedia({ colorScheme: choice });
  await page.evaluate((choice) => {
    document.documentElement.setAttribute('data-theme', choice);
    localStorage.setItem('wilco.theme', choice);
  }, choice);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done())));
}

const settle = async (page) => {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
};

/** The clip that holds every locator given, with room around it; the area must be in the window. */
async function clipOf(locators, pad) {
  const boxes = [];
  for (const locator of locators) boxes.push(await locator.boundingBox());
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) + pad - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) + pad - y,
  };
}

const shot = async (page, name, options) => {
  await page.screenshot({ path: join(OUT, `${name}.png`), ...options });
  console.log(`  ${name}.png`);
};

const NAMES = { anna: 'Anna K.', piotr: 'Piotr', tom: 'Tom R.' };
/** A seeded person's session for the API, as the guide's shots sign people in. */
const as = (who) => customer(BASE, { name: NAMES[who], email: `${who}@example.com` });

/** The board of Dispatch's running sprint, on Anna's first look after the seed, with the state the guide's start, issues and views categories make for it. */
async function board() {
  await requests({ BASE, as });
  const piotr = await as('piotr');
  const { items } = await piotr('GET', '/api/v1/issues/DSP-12/links');
  if (!items.some((link) => link.issue.key === 'DSP-13'))
    await piotr('POST', '/api/v1/issues/DSP-12/links', { as: 'blocked_by', other: 'DSP-13' });
  const saved = await piotr('GET', '/api/v1/projects/DSP/views');
  for (const view of VIEWS)
    if (!saved.some((each) => each.name === view.name))
      await piotr('POST', '/api/v1/projects/DSP/views', view);
  // An assistant of Anna's that has connected: a token used once, so Connect is the sidebar's plain row, not the button it is until then.
  const anna = await as('anna');
  const { secret } = await anna('POST', '/api/v1/tokens', {
    name: 'Terminal',
    scope: 'issues:read',
    expiresInDays: 90,
  });
  const used = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      'content-type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-11-25',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'wilco', version: '0.2.0' },
      },
    }),
  });
  if (!used.ok) throw new Error(`The token's first call: ${used.status}`);

  // Tall enough for the whole sidebar, down to Help and Anna's own row at its foot, so no row is cut at the picture's edge.
  const page = await open('anna', 'Anna K.', { width: 1440, height: 940 });
  await page.goto('/projects/DSP/board');
  await settle(page);
  for (const choice of THEMES) {
    await theme(page, choice);
    await shot(page, `board-${choice}`);
  }
  await page.context().close();
}

/** An assistant's sign-in as Claude Code, played as the guide's shots do; answers the consent page, open. */
async function signIn(page) {
  const callback = 'http://127.0.0.1:53172/callback';
  const verifier = randomBytes(32).toString('base64url');
  const registered = await page.request.post('/api/v1/oauth/register', {
    data: { client_name: 'Claude Code', redirect_uris: ['http://127.0.0.1/callback'] },
  });
  const clientId = (await registered.json()).client_id;
  let code = null;
  await page.route('http://127.0.0.1:53172/**', (route) => {
    code = new URL(route.request().url()).searchParams.get('code');
    return route.fulfill({ contentType: 'text/html', body: '<p>Signed in.</p>' });
  });
  await page.goto(
    `/connect/authorize?${new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: callback,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      state: 'readme',
      scope: 'issues:read issues:write',
      resource: `${BASE}/mcp/oauth`,
    })}`,
  );
  await settle(page);
  // The Name field has focus when the page opens; writing fields show focus with the caret only, so the shot is taken without it.
  await page.evaluate(() => document.activeElement?.blur());
  return async () => {
    await page.getByRole('button', { name: 'Allow', exact: true }).click();
    for (let i = 0; code === null && i < 100; i++) await page.waitForTimeout(100);
    const token = await page.request.post('/api/v1/oauth/token', {
      form: {
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: callback,
        client_id: clientId,
        resource: `${BASE}/mcp/oauth`,
      },
    });
    if (!token.ok()) throw new Error(`The code exchange: ${token.status()} ${await token.text()}`);
    return (await token.json()).access_token;
  };
}

/** The consent page an assistant's sign-in opens, before Allow. */
async function consent() {
  const page = await open('anna', 'Anna K.', { width: 760, height: 1000 });
  await signIn(page);
  const clip = await clipOf(
    [page.getByRole('heading', { level: 1 }), page.locator('app-token-form')],
    16,
  );
  for (const choice of THEMES) {
    await theme(page, choice);
    await shot(page, `consent-${choice}`, { clip });
  }
  await page.context().close();
}

/** The calls an assistant makes for "Start DSP-16.", over /mcp/oauth as Claude Code; answers each call with its text. */
async function work(secret) {
  const client = new Client(
    { name: 'Claude Code', version: '2.1.0' },
    // The 2026-07-28 era sends the client's name with every call, which the activity shows.
    { versionNegotiation: { mode: { pin: '2026-07-28' } } },
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${BASE}/mcp/oauth`), {
      requestInit: { headers: { Authorization: `Bearer ${secret}` } },
    }),
  );
  const calls = [];
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    const text = result.content.map((part) => part.text ?? '').join('\n');
    if (result.isError) throw new Error(`${name}: ${text}`);
    calls.push({ name, args, text });
  };
  try {
    await call('get_issue', { key: ISSUE });
    await call('start_issue', { key: ISSUE });
    await call('add_comment', {
      key: ISSUE,
      body: 'Taking this. First the query for yesterday’s late stops per depot, then the 07:00 message.',
    });
  } finally {
    await client.close();
  }
  return calls;
}

const escape = (text) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** A plain terminal: the prompt, then each call with its arguments and the lines of its real answer that tell the story (the issue, its status, the change over MCP), "…" where lines are left out. */
function terminal(prompt, calls) {
  const told = (line, i) => i === 0 || /^Status: |over MCP/.test(line);
  const answer = (text) => {
    const lines = text.split('\n').filter((line) => line.trim() !== '');
    let out = '';
    let skipped = false;
    for (const [i, line] of lines.entries()) {
      if (!told(line, i)) {
        skipped = true;
        continue;
      }
      if (skipped) out += '<div class="out cut">…</div>';
      skipped = false;
      out += `<div class="out">${escape(line)}</div>`;
    }
    return skipped ? `${out}<div class="out cut">…</div>` : out;
  };
  const call = ({ name, args, text }) =>
    `<div class="call">wilco · ${name}(${escape(
      Object.entries(args)
        .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
        .join(', '),
    )})</div>${answer(text)}`;
  return `<div class="term"><div class="bar">Terminal · claude</div><div class="body"><div class="prompt">&gt; ${escape(prompt)}</div>${calls.map(call).join('')}</div></div>`;
}

/** Claude Code starting the issue, in a terminal beside the issue page in wilco: its header, and its activity down to the change over MCP. */
async function assistant() {
  const page = await open('anna', 'Anna K.', { width: 1280, height: 1600 });
  const allow = await signIn(page);
  const calls = await work(await allow());
  await page.goto(`/issues/${ISSUE}`);
  await settle(page);
  const rows = page.getByRole('list', { name: 'Activity' }).getByRole('listitem');
  await rows.filter({ hasText: 'over MCP' }).first().waitFor();
  const issue = {};
  for (const choice of THEMES) {
    await theme(page, choice);
    // From the issue's key line to the change over MCP, ending on that row's edge.
    const clip = await clipOf([page.locator('app-issue-header'), rows.nth(1)], 12);
    clip.height -= 12;
    issue[choice] = {
      src: `data:image/png;base64,${(await page.screenshot({ clip })).toString('base64')}`,
      width: clip.width,
      canvas: await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
    };
  }
  await page.context().close();

  const sheet = await open('anna', 'Anna K.', { width: 1400, height: 1600 });
  for (const choice of THEMES) {
    const dark = choice === 'dark';
    await sheet.setContent(`<!doctype html><style>
      body { margin: 0; background: ${issue[choice].canvas}; font: 14px/1.6 ui-monospace, Menlo, monospace; }
      .row { display: flex; gap: 16px; padding: 16px; inline-size: max-content; }
      .term { inline-size: 540px; border-radius: 12px; overflow: hidden; background: ${dark ? '#0b0d10' : '#ffffff'}; color: ${dark ? '#e3e6ea' : '#1d2127'}; border: 1px solid ${dark ? '#262b32' : '#dde0e5'}; }
      .bar { padding: 8px 16px; font-size: 12px; color: ${dark ? '#8b939c' : '#6a7079'}; border-block-end: 1px solid ${dark ? '#262b32' : '#e6e8ec'}; }
      .body { padding: 16px; overflow-wrap: anywhere; }
      .prompt { font-weight: 700; }
      .call { margin-block-start: 14px; color: ${dark ? '#8fb8ff' : '#1f56c4'}; }
      .out { padding-inline-start: 16px; white-space: pre-wrap; color: ${dark ? '#b9bfc6' : '#3d434b'}; }
      .cut { color: ${dark ? '#6f777f' : '#8a9099'}; }
      .issue { inline-size: ${issue[choice].width}px; block-size: auto; align-self: flex-start; display: block; }
    </style><div class="row">${terminal(`Start ${ISSUE}.`, calls)}<img class="issue" src="${issue[choice].src}" alt=""></div>`);
    await sheet.evaluate(() => document.fonts.ready);
    await shot(sheet, `assistant-${choice}`, { clip: await clipOf([sheet.locator('.row')], 0) });
  }
  await sheet.context().close();
}

const parts = { board, consent, assistant };
const wanted = process.argv.slice(2);
for (const name of wanted) if (!(name in parts)) throw new Error(`No picture ${name}.`);
try {
  for (const [name, take] of Object.entries(parts)) {
    if (wanted.length && !wanted.includes(name)) continue;
    console.log(name);
    await take();
  }
} finally {
  await browser.close();
}
