import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { type AddressInfo, connect as dial, createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { INestApplication } from '@nestjs/common';
import { createdTokenSchema, type CreateToken, tokenListSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { signInAs } from './support/auth.js';
import { freshDatabase, one } from './support/db.js';
import { startApp } from './support/env.js';
import type { Person } from './support/http.js';
import { mcpClient } from './support/mcp.js';

// The wilco CLI (packages/cli, CLI design 2026-12-10), built from its sources and run as a child process against the API, signed in as Piotr. Every run is checked to print no secret.
const ROOT = resolve(import.meta.dirname, '../../..');
const CLI = join(ROOT, 'packages/cli');
// A wilco token as the API mints it: none may ever show in what the CLI prints.
const SECRET = /wilco_[0-9a-f]{64}/;

type Run = { code: number | null; stdout: string; stderr: string };

// The API behind a port of its own that is also its base URL, so every address wilco answers (its sign-in endpoints, a file's download and upload links) points back to it and never to port 3000. A TCP forwarder holds the port; the app listens where startApp puts it.
// A port that forwards to `target()`: the address the CLI dials.
async function forwarder(
  target: () => number,
): Promise<[ReturnType<typeof createTcpServer>, number]> {
  const forward = createTcpServer((socket) => {
    const to = dial(target(), '127.0.0.1');
    socket.pipe(to).pipe(socket);
    to.on('error', () => socket.destroy());
    socket.on('error', () => to.destroy());
  });
  await new Promise<void>((done) => forward.listen(0, '127.0.0.1', done));
  return [forward, (forward.address() as AddressInfo).port];
}

async function startWilco(): Promise<{
  app: INestApplication;
  url: string;
  forward: ReturnType<typeof createTcpServer>;
}> {
  let target = 0;
  const [forward, port] = await forwarder(() => target);
  // localhost, as the base URL names it: the Host guard refuses any other name.
  const url = `http://localhost:${port}`;
  await freshDatabase();
  const app = await startApp({ WILCO_BASE_URL: url });
  target = (app.getHttpServer().address() as AddressInfo).port;
  return { app, url, forward };
}

describe('the wilco CLI', () => {
  let app: INestApplication;
  let forward: ReturnType<typeof createTcpServer>;
  let url: string;
  let anna: Person;
  let piotr: Person;
  let write: string;
  let read: string;
  // The config folder of the CLI for this file, never the person's own.
  const config = mkdtempSync(join(tmpdir(), 'wilco-cli-e2e-'));

  // A session's request from wilco's own origin, as the web sends it.
  const as = (who: Person) => ({
    get: (path: string) =>
      request(app.getHttpServer())
        .get(`/api/v1${path}`)
        .set('Cookie', who.cookie)
        .set('Origin', url),
    post: (path: string, body: object) =>
      request(app.getHttpServer())
        .post(`/api/v1${path}`)
        .set('Cookie', who.cookie)
        .set('Origin', url)
        .send(body),
  });
  const tokenFor = async (who: Person, fields: Partial<CreateToken>) =>
    createdTokenSchema.parse(
      (
        await as(who)
          .post('/tokens', { name: 'Terminal', scope: 'issues:read', expiresInDays: 30, ...fields })
          .expect(201)
      ).body,
    ).secret;

  // Spawned, never spawnSync: the API this process serves must keep answering while the CLI waits on it. `onStderr` sees what the CLI says while it runs (the address of a browser sign-in).
  const cli = (
    args: string[],
    {
      stdin,
      env = {},
      onStderr,
    }: {
      stdin?: string;
      env?: object;
      onStderr?: (said: string, child: ChildProcess) => void;
    } = {},
  ) =>
    new Promise<Run>((done, fail) => {
      const child = spawn(process.execPath, [join(CLI, 'dist/main.js'), ...args], {
        env: {
          PATH: process.env['PATH'],
          HOME: config,
          XDG_CONFIG_HOME: config,
          TZ: 'UTC',
          ...env,
        },
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
        onStderr?.(stderr, child);
      });
      // No stdin is an empty one, as from a script.
      child.stdin.end(stdin ?? '');
      child.on('error', fail);
      child.on('close', (code) => {
        for (const secret of [write, read].filter(Boolean))
          expect(`${stdout}${stderr}`).not.toContain(secret);
        expect(`${stdout}${stderr}`).not.toMatch(SECRET);
        done({ code, stdout, stderr });
      });
    });

  // The person in the browser: the consent page reads the request, then Allow (or Deny) sends the browser to the CLI's loopback redirect with the answer.
  async function consent(
    address: string,
    who: Person,
    decision: 'allow' | 'deny' = 'allow',
  ): Promise<{ client: { name: string }; earlier: unknown }> {
    expect(address.startsWith(`${url}/connect/authorize?`)).toBe(true);
    const params = Object.fromEntries(new URL(address).searchParams);
    const preview = await as(who)
      .get(`/oauth/authorize?${new URLSearchParams(params).toString()}`)
      .expect(200);
    const answer = await as(who)
      .post('/oauth/authorize', {
        params,
        decision,
        ...(decision === 'allow'
          ? { token: { name: 'wilco CLI', scope: 'issues:write', expiresInDays: 30 } }
          : {}),
      })
      .expect(200);
    const back = await fetch(answer.body.redirect as string);
    expect(back.headers.get('content-type')).toContain('text/html');
    return preview.body as { client: { name: string }; earlier: unknown };
  }

  // A sign-in through the browser, with the consent given as `who` the moment the CLI prints the address.
  async function browserLogin(
    args: string[],
    who: Person,
    decision: 'allow' | 'deny' = 'allow',
    env: object = {},
  ) {
    let preview: Promise<{ client: { name: string }; earlier: unknown }> | undefined;
    const run = await cli(
      ['login', '--insecure-storage', '--web', '--no-browser', '--url', url, ...args],
      {
        env,
        onStderr: (said) => {
          const address = /^ {2}(http\S+)$/m.exec(said)?.[1];
          if (address && !preview) preview = consent(address, who, decision);
        },
      },
    );
    return { run, preview: await preview };
  }

  beforeAll(async () => {
    await promisify(execFile)(process.execPath, [
      join(CLI, 'node_modules/typescript/bin/tsc'),
      '-p',
      join(CLI, 'tsconfig.build.json'),
    ]);
    ({ app, url, forward } = await startWilco());
    anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    piotr = await signInAs(app, 'piotr@example.com', 'Piotr');
    await as(anna)
      .post('/projects', { key: 'FLT', name: 'Fleet', template: 'software' })
      .expect(201);
    write = await tokenFor(piotr, { scope: 'issues:write' });
    read = await tokenFor(piotr, { scope: 'issues:read' });
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    forward?.close();
  });

  it('signs in with the token from stdin, keeps it 0600, and says who it works as', async () => {
    const login = await cli(['login', '--insecure-storage', '--url', `${url}/mcp`], {
      stdin: `${write}\n`,
    });
    expect(login).toMatchObject({ code: 0, stderr: '' });
    expect(login.stdout).toContain(`Signed in to ${url} as Piotr.`);
    expect(statSync(join(config, 'wilco/config.json')).mode & 0o777).toBe(0o600);
    expect(statSync(join(config, 'wilco')).mode & 0o777).toBe(0o700);
    const who = await cli(['whoami']);
    expect(who.code).toBe(0);
    expect(who.stdout).toBe(
      `Piotr on ${url}\nThis token reads and changes issues.\nIt reaches every project Piotr can see, now and later.\n`,
    );
    expect(JSON.parse((await cli(['whoami', '--json'])).stdout)).toMatchObject({
      url,
      name: 'Piotr',
    });
  });

  it('keeps a second address beside the first, and --url, WILCO_URL and auth switch pick one', async () => {
    // The same API on another port is another address to the CLI: Anna signs in there with a pasted token.
    const [other, port] = await forwarder(
      () => (app.getHttpServer().address() as AddressInfo).port,
    );
    const second = `http://localhost:${port}`;
    try {
      const annas = await tokenFor(anna, { scope: 'issues:read' });
      const login = await cli(['login', '--insecure-storage', '--with-token', '--url', second], {
        stdin: annas,
      });
      expect(login.stdout).toContain(`Signed in to ${second} as Anna K.`);
      const status = await cli(['auth', 'status']);
      expect(status.code).toBe(0);
      expect(status.stdout).toBe(
        [
          url,
          '  Signed in as Piotr with a pasted token.',
          '  The token reads and changes issues.',
          `  It is kept in ${join(config, 'wilco/config.json')}.`,
          '',
          `${second} (active)`,
          '  Signed in as Anna K. with a pasted token.',
          '  The token only reads issues.',
          `  It is kept in ${join(config, 'wilco/config.json')}.`,
          '',
        ].join('\n'),
      );
      expect((await cli(['whoami'])).stdout).toMatch(new RegExp(`^Anna K\\. on ${second}\n`));
      expect((await cli(['whoami', '--url', url])).stdout).toMatch(/^Piotr on /);
      expect((await cli(['whoami'], { env: { WILCO_URL: url } })).stdout).toMatch(/^Piotr on /);
      expect(await cli(['auth', 'switch', url])).toMatchObject({
        code: 0,
        stdout: `Commands now go to ${url}, as Piotr.\n`,
      });
      expect((await cli(['whoami'])).stdout).toMatch(/^Piotr on /);
      expect(await cli(['logout', '--url', second])).toMatchObject({ code: 0 });
      expect((await cli(['auth', 'status'])).stdout).not.toContain(second);
      expect(await cli(['whoami', '--url', second])).toMatchObject({
        code: 3,
        stderr: `You are not signed in to ${second}. Run wilco login --url ${second}.\n`,
      });
    } finally {
      other.close();
    }
  });

  it('signs in through the browser as wilco CLI, and a second sign-in replaces the first connection', async () => {
    const home = mkdtempSync(join(tmpdir(), 'wilco-cli-browser-'));
    const env = { XDG_CONFIG_HOME: home };
    const first = await browserLogin([], piotr, 'allow', env);
    expect(first.run).toMatchObject({ code: 0 });
    expect(first.preview).toMatchObject({ client: { name: 'wilco CLI' }, earlier: null });
    expect(first.run.stdout).toMatch(
      new RegExp(
        `^Signed in to ${url} as Piotr\\.\nThe sign-in lasts until \\d+ \\w+( \\d{4})?\\.\n`,
      ),
    );
    expect(first.run.stderr).toContain('Waiting for the browser');
    expect((await cli(['whoami'], { env })).stdout).toMatch(/^Piotr on /);
    // The same client signs in again: wilco shows and replaces its earlier connection.
    const second = await browserLogin([], piotr, 'allow', env);
    expect(second.run.code).toBe(0);
    expect(second.preview?.earlier).not.toBeNull();
    const live = tokenListSchema
      .parse((await as(piotr).get('/tokens').expect(200)).body)
      .items.filter((token) => token.name === 'wilco CLI' && token.revokedAt === null);
    expect(live).toHaveLength(1);
    expect((await cli(['projects'], { env })).code).toBe(0);
  });

  it('says plainly when the browser sign-in is not allowed, and keeps nothing', async () => {
    const home = mkdtempSync(join(tmpdir(), 'wilco-cli-deny-'));
    const { run } = await browserLogin([], piotr, 'deny', { XDG_CONFIG_HOME: home });
    expect(run.code).toBe(3);
    expect(run.stderr).toMatch(
      /You did not allow wilco CLI in the browser\. Nothing was saved\.\n$/,
    );
    expect(await cli(['issues'], { env: { XDG_CONFIG_HOME: home } })).toMatchObject({ code: 3 });
  });

  it('creates an issue, lists it among my open ones, and reads it', async () => {
    const made = await cli([
      'create',
      '--project',
      'flt',
      '--title',
      'Crew switcher in the header',
      '--assignee',
      'me',
      '--priority',
      'High',
      '--body',
      'Show the **crew** of the day, as [@Anna K.](mention:user/' + anna.userId + ') asked.',
    ]);
    expect(made).toMatchObject({ code: 0, stderr: '' });
    expect(made.stdout).toBe(`Created FLT-1: Crew switcher in the header\n${url}/issues/FLT-1\n`);

    const mine = await cli(['issues']);
    expect(mine.code).toBe(0);
    const lines = mine.stdout.trimEnd().split('\n');
    // Only my own: no assignee column.
    expect(lines[0]).toMatch(/^KEY +STATUS +UPDATED +TITLE$/);
    expect(lines[1]).toMatch(/^FLT-1 +To do +Today, \d\d:\d\d +Crew switcher in the header$/);
    expect((await cli(['issues', '--assignee', 'anyone'])).stdout).toMatch(
      /\nFLT-1 +To do +Piotr +Today, \d\d:\d\d +Crew switcher in the header\n/,
    );
    // Columns line up: the title starts where its heading does.
    expect(lines[1]?.indexOf('Crew')).toBe(lines[0]?.indexOf('TITLE'));

    const one = await cli(['issue', 'flt-1']);
    expect(one.code).toBe(0);
    expect(one.stdout).toContain('FLT-1  Crew switcher in the header\n');
    expect(one.stdout).toMatch(/\nStatus +To do\n/);
    expect(one.stdout).toMatch(/\nAssignee +Piotr\n/);
    expect(one.stdout).toMatch(/\nPriority +High\n/);
    expect(one.stdout).toMatch(/\nCan move to +Reopened, In progress, Code review, /);
    expect(one.stdout).toContain('\nShow the crew of the day, as @Anna K. asked.\n');
  });

  it('comments, from an argument and from stdin, and shows the latest comments', async () => {
    expect(await cli(['comment', 'FLT-1', 'Picked up for this sprint.'])).toMatchObject({
      code: 0,
      stdout: 'Commented on FLT-1.\n',
    });
    expect(
      await cli(['comment', 'FLT-1'], { stdin: 'The header needs **room** for it.\n' }),
    ).toMatchObject({ code: 0, stdout: 'Commented on FLT-1.\n' });
    const one = await cli(['issue', 'FLT-1']);
    expect(one.stdout).toMatch(
      /Latest comments\n\nPiotr, Today, \d\d:\d\d\n {2}Picked up for this sprint\.\n\nPiotr, Today, \d\d:\d\d\n {2}The header needs room for it\.\n$/,
    );
  });

  it('turns @Name into a mention of a person who can read the project, and sends a name no one has as text', async () => {
    expect(await cli(['comment', 'FLT-1', '@anna k. can you look at the header?'])).toMatchObject({
      code: 0,
      stdout: 'Commented on FLT-1.\n',
    });
    // wilco counts the form the CLI wrote: Anna is told.
    expect(
      await one(
        sql<{
          n: number;
        }>`select count(*)::int as n from issue_mention where user_id = ${anna.userId}::uuid and comment_id is not null`,
      ),
    ).toEqual({ n: 1 });
    // No person at a terminal here: an @ that names no one goes as plain text, said on stderr (a person at a terminal is stopped: commands.spec.ts).
    expect(await cli(['comment', 'FLT-1', 'Bump @types/node to 24'])).toMatchObject({
      code: 0,
      stdout: 'Commented on FLT-1.\n',
      stderr: '@types names no one who can read FLT: sent as plain text.\n',
    });
    expect(await cli(['comment', 'FLT-1', 'Ask @Tomasz first', '--as-text'])).toMatchObject({
      code: 0,
      stderr: '',
    });
  });

  it('moves an issue by status name, and says where it can go when refused', async () => {
    expect(await cli(['move', 'FLT-1', 'in progress'])).toMatchObject({
      code: 0,
      stdout: 'Moved FLT-1 from To do to In progress.\n',
    });
    const refused = await cli(['move', 'FLT-1', 'Shipped']);
    expect(refused.code).toBe(1);
    expect(refused.stdout).toBe('');
    expect(refused.stderr).toMatch(/^FLT-1 cannot move to "Shipped"\. It can move to: .+\.\n$/);
  });

  it('edits fields, and says when there is nothing to change', async () => {
    expect(
      await cli(['edit', 'FLT-1', '--title', 'Crew switcher in the top bar', '--assignee', 'none']),
    ).toMatchObject({ code: 0, stdout: 'Updated FLT-1: title, assignee.\n' });
    expect(await cli(['edit', 'FLT-1', '--title', 'Crew switcher in the top bar'])).toMatchObject({
      code: 0,
      stdout: 'Nothing to change on FLT-1.\n',
    });
    expect(await cli(['edit', 'FLT-1'])).toMatchObject({ code: 2 });
  });

  it('starts an issue, shows the board, the history and what needs me', async () => {
    expect(await cli(['start', 'FLT-1'])).toMatchObject({
      code: 0,
      stdout: 'Started FLT-1: In progress, assigned to Piotr.\n',
    });
    expect(await cli(['move', 'FLT-1', 'In Progress'])).toMatchObject({
      code: 0,
      stdout: 'FLT-1 is already in In progress.\n',
    });
    const board = await cli(['board', 'FLT', '--all']);
    expect(board.code).toBe(0);
    expect(board.stdout).toMatch(/^Every open issue\n\nSTATUS +KEY +ASSIGNEE +TITLE\n/);
    expect(board.stdout).toMatch(/\nIn progress +FLT-1 +Piotr +Crew switcher in the top bar\n/);
    const history = await cli(['issue', 'FLT-1', '--history']);
    expect(history.code).toBe(0);
    expect(history.stdout).toMatch(/^Today, \d\d:\d\d {2}Piotr, over MCP \(wilco-cli\): /);
    expect(history.stdout).not.toContain('UTC');
    const forYou = await cli(['for-you']);
    expect(forYou.code).toBe(0);
    expect(forYou.stdout.length).toBeGreaterThan(0);
  });

  it('answers the raw structured answer with --json', async () => {
    const json = await cli(['issue', 'FLT-1', '--json']);
    expect(json.code).toBe(0);
    expect(JSON.parse(json.stdout)).toMatchObject({
      issue: {
        key: 'FLT-1',
        title: 'Crew switcher in the top bar',
        status: { name: 'In progress' },
      },
    });
    const projects = await cli(['projects', '--json']);
    expect(JSON.parse(projects.stdout)).toEqual({
      projects: [{ key: 'FLT', name: 'Fleet', description: null }],
    });
    expect((await cli(['projects'])).stdout).toMatch(/^KEY +NAME\nFLT +Fleet\n$/);
  });

  it('has a command for every tool the server lists', async () => {
    const { TOOL_COMMANDS } = (await import(join(CLI, 'dist/tools.js'))) as {
      TOOL_COMMANDS: Record<string, string>;
    };
    const mcp = await mcpClient(app, write, 'modern');
    try {
      const listed = (await mcp.listTools()).tools.map((tool) => tool.name).sort();
      expect(listed).toEqual(Object.keys(TOOL_COMMANDS).sort());
    } finally {
      await mcp.close();
    }
  });

  it('reaches every group: links, epics, sprints, releases, comments, files, ideas, people and the guide', async () => {
    const ok = async (args: string[], stdin?: string) => {
      const run = await cli(args, stdin === undefined ? {} : { stdin });
      expect(run, args.join(' ')).toMatchObject({ code: 0, stderr: '' });
      return run.stdout;
    };
    const keyOf = (out: string) => /Created ([A-Z][A-Z0-9]*-\d+)/.exec(out)?.[1] ?? '';
    const epic = keyOf(
      await ok(['issue', 'create', '--project', 'FLT', '--type', 'Epic', '--title', 'Night shift']),
    );
    const blocked = keyOf(
      await ok([
        'issue',
        'create',
        '--project',
        'FLT',
        '--title',
        'Rota export',
        '--label',
        'ops',
        '--size',
        'S',
      ]),
    );
    expect(await ok(['issue', 'link', 'FLT-1', 'blocks', blocked])).toBe(
      `Linked: FLT-1 blocks ${blocked}.\n`,
    );
    expect(await ok(['issue', 'unlink', 'FLT-1', blocked])).toBe(
      `Unlinked FLT-1 and ${blocked}.\n`,
    );
    expect(await ok(['issue', 'parent', epic, blocked])).toBe(
      `${blocked} is in the epic ${epic} now.\n`,
    );
    expect(
      await ok(['issue', 'edit', blocked, '--add-label', 'night', '--remove-label', 'ops']),
    ).toBe(`Updated ${blocked}: labels.\n`);
    expect(
      JSON.parse(await ok(['issue', 'view', blocked, '--json=labels,parent.key,size'])),
    ).toEqual({
      labels: ['night'],
      parent: { key: epic },
      size: 'S',
    });
    expect(await ok(['sprint', 'move', 'backlog', blocked])).toBe(
      `Moved ${blocked} to the backlog.\n`,
    );

    // --json with fields, as gh writes it: a list keeps the fields of each item.
    const rows = JSON.parse(
      await ok(['issue', 'list', '--assignee', 'anyone', '--all', '--json', 'key,status.name']),
    ) as {
      key: string;
    }[];
    expect(rows.map((row) => row.key)).toContain(blocked);
    expect(Object.keys(rows[0] ?? {})).toEqual(['key', 'status']);
    const wrong = await cli(['issue', 'list', '--json=nope']);
    expect(wrong.code).toBe(2);
    expect(wrong.stderr).toMatch(/^--json has no field nope here\. Its fields: key, title, /);

    await ok(['release', 'create', 'FLT', '--name', '2.0', '--target', '2027-01-15']);
    expect(await ok(['release', 'set', '2.0', blocked])).toBe(`${blocked} is planned for 2.0.\n`);
    await ok(['release', 'notes', 'FLT', '2.0', '--body', '## New\n- Rota export']);
    expect(await ok(['release', 'notes', 'FLT', '2.0'])).toBe('New\n- Rota export\n');
    expect(await ok(['release', 'view', 'FLT', '2.0'])).toMatch(
      new RegExp(`\\n${blocked} +To do +Rota export\\n`),
    );
    expect(await ok(['release', 'list', 'FLT'])).toMatch(/^NAME +STATE +TARGET +PROGRESS\n1\.0/);
    expect(await ok(['release', 'suggestions', 'FLT', '2.0'])).toBe(
      'No suggestions wait for an answer.\n',
    );

    await ok(['comment', blocked, 'First words']);
    const [comment] = JSON.parse(
      await ok(['issue', 'view', blocked, '--comments', '--json=id,body']),
    ) as {
      id: string;
    }[];
    expect(await ok(['comment', 'edit', comment?.id ?? '', 'Better words'])).toBe(
      `Changed your comment on ${blocked}.\n`,
    );
    expect(await ok(['comment', 'view', comment?.id ?? ''])).toMatch(
      /^Piotr on FLT-\d+, Today, \d\d:\d\d\n\nBetter words\n$/,
    );
    expect(await ok(['comment', 'delete', comment?.id ?? '', '--yes'])).toBe(
      'Deleted the comment.\n',
    );

    const folder = mkdtempSync(join(tmpdir(), 'wilco-cli-files-'));
    writeFileSync(join(folder, 'rota.csv'), 'day,driver\nMon,Jan S.\n');
    expect(await ok(['attachment', 'add', blocked, join(folder, 'rota.csv')])).toMatch(
      new RegExp(`^Added rota\\.csv to ${blocked} \\(id [0-9a-f-]{36}\\)\\.\\n$`),
    );
    // The first column of the list's first row.
    const id = (await ok(['attachment', 'list', blocked])).split('\n')[1]?.split(' ')[0] ?? '';
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    await ok(['attachment', 'get', id, '--output', join(folder, 'back.csv')]);
    expect(readFileSync(join(folder, 'back.csv'), 'utf8')).toBe('day,driver\nMon,Jan S.\n');
    const removed = await ok(['attachment', 'delete', id]);
    const removal = /restore \S+ (\S+)$/m.exec(removed)?.[1] ?? '';
    expect(await ok(['attachment', 'restore', id, removal])).toBe('Put back rota.csv.\n');

    // A file over 256 KB into a description longer than one part of get_issue: every character stays.
    const long = Array.from(
      { length: 240 },
      (_, at) => `Line ${at} of the night rota notes, kept whole.`,
    ).join('\n\n');
    expect(long.length).toBeGreaterThan(10_000);
    const notes = keyOf(
      await ok(
        ['issue', 'create', '--project', 'FLT', '--title', 'Long notes', '--body-file', '-'],
        long,
      ),
    );
    writeFileSync(join(folder, 'yard.csv'), 'bay,van,driver\nC,7,Jan S.\n'.repeat(12_000));
    await ok(['attachment', 'add', notes, join(folder, 'yard.csv'), '--to', 'description']);
    const stored = (await as(piotr).get(`/issues/${notes}`).expect(200)).body as {
      description: string;
    };
    expect(stored.description).toMatch(/^Line 0 of the night rota notes, kept whole\.\n\n/);
    expect(stored.description.slice(0, long.length)).toBe(long);
    expect(stored.description.slice(long.length)).toMatch(
      /^\n\n\[yard\.csv\]\(\/api\/v1\/attachments\//,
    );

    expect(await ok(['project', 'view', 'FLT'])).toMatch(
      /^FLT {2}Fleet\n[\s\S]*\nStatuses\n {2}To do +to do\n/,
    );
    expect(await ok(['user', 'find', 'anna'])).toMatch(/^NAME +ID\nAnna K\. +[0-9a-f-]{36}\n$/);
    // The organisation's Ideas board, Anna's: she posts an update on an idea of it, with a token of hers from the environment.
    await as(anna).post('/projects', { key: 'IDEA', name: 'Ideas', template: 'ideas' }).expect(201);
    const env = { WILCO_URL: url, WILCO_TOKEN: await tokenFor(anna, { scope: 'issues:write' }) };
    const annas = async (args: string[]) => {
      const run = await cli(args, { env });
      expect(run, args.join(' ')).toMatchObject({ code: 0, stderr: '' });
      return run.stdout;
    };
    const idea = keyOf(
      await annas(['issue', 'create', '--project', 'IDEA', '--title', 'Night routes']),
    );
    expect(await annas(['idea', 'update', idea, 'at risk', 'Waiting on the depot'])).toBe(
      `Posted on ${idea}: at risk.\n`,
    );
    expect(await annas(['idea', 'list'])).toMatch(new RegExp(`\\n {2}${idea} +\\S.* +at risk +`));
    const found = await ok(['docs', 'search', 'release']);
    const path = /^\S.*? {2}(\S+)$/m.exec(found)?.[1] ?? '';
    expect(await ok(['docs', 'view', path])).toContain(`${url}/help/${path}`);

    expect(await cli(['issue', 'delete', blocked])).toMatchObject({ code: 2 });
    // Only a project's Admins delete: Anna, who owns Fleet.
    expect(await annas(['issue', 'delete', blocked, '--yes'])).toMatch(
      new RegExp(`^Deleted ${blocked}: Rota export\\n`),
    );
  });

  it('never lets text from wilco drive the terminal, on stdout, stderr or with --json', async () => {
    // A clipboard write (OSC 52), a screen clear (CSI), a link showing other words than it opens (OSC 8) and a CSI in its one-character C1 form.
    const hostile =
      '\u001b]52;c;ZXZpbA==\u0007\u001b[2J\u001b]8;;https://evil.example.com\u001b\\docs\u001b]8;;\u001b\\\u009b2J';
    const controls = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;
    const made = await cli(['create', '--project', 'FLT', '--title', `Night shift ${hostile}rota`]);
    expect(made.code).toBe(0);
    expect(made.stdout).not.toMatch(controls);
    const key = /Created (FLT-\d+)/.exec(made.stdout)?.[1] ?? '';
    for (const args of [
      ['issue', key],
      ['issues', '--assignee', 'anyone'],
      ['board', 'FLT', '--all'],
    ]) {
      const run = await cli(args);
      expect(run.code).toBe(0);
      expect(run.stdout).toContain('Night shift');
      expect(run.stdout).not.toMatch(controls);
    }
    const json = await cli(['issue', key, '--json']);
    expect(json.stdout).not.toMatch(controls);
    expect(json.stdout).toContain('\\u009b');
    expect((JSON.parse(json.stdout) as { issue: { title: string } }).issue.title).toBe(
      `Night shift ${hostile}rota`,
    );
    const refused = await cli(['move', key, `Done ${hostile}`]);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toMatch(/^FLT-\d+ cannot move to "Done /);
    expect(refused.stderr).not.toMatch(controls);
  });

  it('says a token that only reads cannot write, with the environment over the file', async () => {
    const env = { WILCO_URL: url, WILCO_TOKEN: read };
    expect((await cli(['issue', 'FLT-1'], { env })).code).toBe(0);
    const refused = await cli(['comment', 'FLT-1', 'From a read token'], { env });
    expect(refused.code).toBe(1);
    expect(refused.stderr).toMatch(/^This token only reads\./);
  });

  it('refuses a bad token with exit 3 and wilco’s own words, and keeps nothing', async () => {
    const bad = `${write.slice(0, -4)}xxxx`;
    const env = { WILCO_URL: url, WILCO_TOKEN: bad };
    const refused = await cli(['issues'], { env });
    expect(refused.code).toBe(3);
    expect(refused.stderr).toMatch(/^This token is not valid\. Create a new one in wilco under/);
    expect(`${refused.stdout}${refused.stderr}`).not.toContain(bad);
    const login = await cli(['login', '--insecure-storage', '--url', url], {
      stdin: bad,
      env: { XDG_CONFIG_HOME: mkdtempSync(join(tmpdir(), 'wilco-cli-bad-')) },
    });
    expect(login.code).toBe(3);
    expect(`${login.stdout}${login.stderr}`).not.toContain(bad);
  });

  it('says a wilco that cannot be reached, with exit 3', async () => {
    const closed = createServer();
    await new Promise<void>((done) => closed.listen(0, '127.0.0.1', done));
    const { port } = closed.address() as AddressInfo;
    await new Promise((done) => closed.close(done));
    const run = await cli(['issues'], {
      env: { WILCO_URL: `http://127.0.0.1:${port}`, WILCO_TOKEN: write },
    });
    expect(run.code).toBe(3);
    expect(run.stderr).toMatch(/^Cannot reach wilco at http:\/\/127\.0\.0\.1:\d+/);
  });

  describe('against an older wilco', () => {
    // A stand-in for a wilco without start_issue: it speaks the 2025 handshake as JSON and lists two tools.
    let older: Server;
    let olderUrl: string;
    beforeAll(async () => {
      older = createServer((req, res) => {
        let body = '';
        req.on('data', (chunk: Buffer) => (body += chunk.toString()));
        req.on('end', () => {
          if (req.method !== 'POST') return res.writeHead(405).end();
          const message = JSON.parse(body) as {
            id?: number;
            method: string;
            params?: { protocolVersion?: string };
          };
          if (message.id === undefined) return res.writeHead(202).end();
          const result =
            message.method === 'initialize'
              ? {
                  protocolVersion: message.params?.protocolVersion,
                  capabilities: { tools: {} },
                  serverInfo: { name: 'wilco', version: '0.0.1' },
                }
              : message.method === 'tools/list'
                ? {
                    tools: ['list_projects', 'create_issue'].map((name) => ({
                      name,
                      inputSchema: { type: 'object' },
                    })),
                  }
                : undefined;
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(
            JSON.stringify(
              result === undefined
                ? {
                    jsonrpc: '2.0',
                    id: message.id,
                    error: { code: -32602, message: 'Tool start_issue not found' },
                  }
                : { jsonrpc: '2.0', id: message.id, result },
            ),
          );
        });
      });
      await new Promise<void>((done) => older.listen(0, '127.0.0.1', done));
      olderUrl = `http://127.0.0.1:${(older.address() as AddressInfo).port}`;
    });
    afterAll(() => new Promise((done) => older.close(done)));

    it('says it does not have the tool yet', async () => {
      const run = await cli(['start', 'FLT-1'], {
        env: { WILCO_URL: olderUrl, WILCO_TOKEN: write },
      });
      expect(run).toMatchObject({
        code: 1,
        stdout: '',
        stderr: 'This wilco does not have start_issue yet. Ask whoever runs it to upgrade it.\n',
      });
    });
  });

  it('forgets the token on logout', async () => {
    expect(await cli(['logout'])).toMatchObject({ code: 0 });
    expect(await cli(['issues'])).toMatchObject({
      code: 3,
      stderr: 'You are not signed in. Run wilco login.\n',
    });
  });
});
