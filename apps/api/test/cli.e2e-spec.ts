import { execFile, spawn } from 'node:child_process';
import { mkdtempSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { type Fleet, startFleet } from './support/fleet.js';
import { tokenFor } from './support/mcp.js';

// The wilco CLI (packages/cli, CLI design 2026-12-10), built from its sources and run as a child process against the API on a port of its own, signed in as Piotr with a token from POST /tokens. Every run is checked to print no secret.
const ROOT = resolve(import.meta.dirname, '../../..');
const CLI = join(ROOT, 'packages/cli');

type Run = { code: number | null; stdout: string; stderr: string };

describe('the wilco CLI', () => {
  let f: Fleet;
  let url: string;
  let write: string;
  let read: string;
  // The config folder of the CLI for this file, never the person's own.
  const config = mkdtempSync(join(tmpdir(), 'wilco-cli-e2e-'));
  const secrets = () => [write, read].filter(Boolean);

  // Spawned, never spawnSync: the API this process serves must keep answering while the CLI waits on it.
  const cli = (args: string[], { stdin, env = {} }: { stdin?: string; env?: object } = {}) =>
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
      child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
      // No stdin is an empty one, as from a script.
      child.stdin.end(stdin ?? '');
      child.on('error', fail);
      child.on('close', (code) => {
        for (const secret of secrets()) expect(`${stdout}${stderr}`).not.toContain(secret);
        done({ code, stdout, stderr });
      });
    });

  beforeAll(async () => {
    await promisify(execFile)(process.execPath, [
      join(CLI, 'node_modules/typescript/bin/tsc'),
      '-p',
      join(CLI, 'tsconfig.build.json'),
    ]);
    f = await startFleet();
    // localhost, as the base URL names it: the Host guard refuses any other name.
    url = `http://localhost:${(f.app.getHttpServer().address() as AddressInfo).port}`;
    write = (await tokenFor(f.app, f.piotr, { scope: 'issues:write' })).secret;
    read = (await tokenFor(f.app, f.piotr, { scope: 'issues:read' })).secret;
  }, 120_000);
  afterAll(() => f?.app.close());

  it('signs in with the token from stdin, keeps it 0600, and says who it works as', async () => {
    const login = await cli(['login', '--url', `${url}/mcp`], { stdin: `${write}\n` });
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
      'Show the **crew** of the day, as [@Anna K.](mention:user/' + f.anna.userId + ') asked.',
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
    const login = await cli(['login', '--url', url], {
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
