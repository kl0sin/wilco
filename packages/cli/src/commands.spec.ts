import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COMMANDS, type Context, helpText, parse } from './commands.js';
import { configPath, readConfig, readLogin, saveLogin } from './config.js';
import { AUTH, CliError, REFUSED, USAGE } from './errors.js';
import { PLAIN } from './format.js';
import { WAIT_MS } from './oauth.js';
import type { Wilco } from './wilco.js';

const usageError = (argv: string[]) => {
  try {
    parse(argv);
  } catch (error) {
    expect(error).toBeInstanceOf(CliError);
    expect((error as CliError).exitCode).toBe(USAGE);
    return (error as CliError).message;
  }
  throw new Error('Expected a usage error.');
};

describe('parse', () => {
  it('reads a command, its options and its arguments', () => {
    const parsed = parse(['move', 'dsp-12', 'In progress', '--note', 'Picked up', '--json']);
    expect(parsed).toMatchObject({
      help: false,
      args: ['dsp-12', 'In progress'],
      values: { note: 'Picked up', json: true },
    });
    expect(parsed.help === false && !parsed.version && parsed.command).toBe(COMMANDS['issue move']);
  });

  it('answers help for nothing, help, --help, a group and a command with --help', () => {
    expect(parse([])).toEqual({ help: true });
    expect(parse(['help'])).toEqual({ help: true });
    expect(parse(['help', 'issues'])).toEqual({ help: true, command: 'issues' });
    expect(parse(['issues', '--help'])).toEqual({ help: true, command: 'issue list' });
    expect(parse(['issue', 'view', '-h'])).toEqual({ help: true, command: 'issue view' });
    expect(parse(['issue', '-h'])).toEqual({ help: true, command: 'issue' });
    expect(parse(['--version'])).toEqual({ help: false, version: true });
  });

  it('reads two-word commands, the first version’s short forms and auth login', () => {
    const named = (argv: string[]) => {
      const parsed = parse(argv);
      return parsed.help === false && !parsed.version ? [parsed.name, parsed.args] : null;
    };
    expect(named(['issue', 'list'])).toEqual(['issue list', []]);
    expect(named(['issues'])).toEqual(['issue list', []]);
    expect(named(['issue', 'DSP-12'])).toEqual(['issue view', ['DSP-12']]);
    expect(named(['issue', 'view', 'DSP-12'])).toEqual(['issue view', ['DSP-12']]);
    expect(named(['create', '--project', 'DSP', '--title', 'x'])).toEqual(['issue create', []]);
    expect(named(['move', 'DSP-1', 'Done'])).toEqual(['issue move', ['DSP-1', 'Done']]);
    expect(named(['comment', 'DSP-1', 'Hi'])).toEqual(['issue comment', ['DSP-1', 'Hi']]);
    expect(named(['comment', 'edit', 'c1', 'Hi'])).toEqual(['comment edit', ['c1', 'Hi']]);
    expect(named(['projects'])).toEqual(['project list', []]);
    expect(named(['auth', 'login', '--url', 'x'])).toEqual(['login', []]);
    expect(named(['release', 'set', 'none', 'DSP-1', 'DSP-2'])).toEqual([
      'release set',
      ['none', 'DSP-1', 'DSP-2'],
    ]);
  });

  it('keeps fields for --json=a,b, and for --json a,b where no argument is left wanting', () => {
    expect(parse(['issues', '--json=key,status.name'])).toMatchObject({
      values: { json: true },
      fields: ['key', 'status.name'],
    });
    expect(parse(['issue', 'view', 'DSP-1', '--json', 'key,title'])).toMatchObject({
      args: ['DSP-1'],
      fields: ['key', 'title'],
    });
    // The status is an argument the command still needs: never fields.
    const move = parse(['move', 'DSP-1', '--json', 'done']);
    expect(move).toMatchObject({ args: ['DSP-1', 'done'], values: { json: true } });
    expect(move).not.toHaveProperty('fields');
    expect(usageError(['issues', '--json=key;rm'])).toBe(
      '--json takes field names, such as --json=key,title.',
    );
  });

  it('takes an option given more than once, and --yes only where a command asks first', () => {
    expect(
      parse(['create', '--project', 'DSP', '--title', 't', '--label', 'a', '--label', 'b']),
    ).toMatchObject({ values: { label: ['a', 'b'] } });
    expect(parse(['issue', 'delete', 'DSP-1', '-y'])).toMatchObject({ values: { yes: true } });
    expect(usageError(['issues', '--yes'])).toMatch(/^wilco issues has no option --yes\./);
  });

  it('refuses what a command does not take, and shows how to use it', () => {
    expect(usageError(['frob'])).toBe('wilco has no command "frob". Run wilco help to see them.');
    expect(usageError(['issues', '--token', 'x'])).toMatch(
      /^wilco issues has no option --token\.\nUsage: wilco issue list \[--project KEY\]/,
    );
    expect(usageError(['issues', '--project'])).toMatch(/^--project needs a value\./);
    expect(usageError(['move', 'DSP-12'])).toMatch(/^wilco move takes KEY and STATUS\./);
    expect(usageError(['issue'])).toMatch(/^wilco issue takes one of: list, view, /);
    expect(usageError(['issue', 'view'])).toMatch(/^wilco issue view takes KEY\./);
    expect(usageError(['projects', 'DSP'])).toMatch(/^wilco projects takes no arguments\./);
    expect(usageError(['comment', 'DSP-1', 'a', 'b'])).toMatch(
      /^wilco comment takes KEY and TEXT \(optional\)\./,
    );
    expect(usageError(['issue', 'parent', 'DSP-1'])).toMatch(
      /^wilco issue parent takes EPIC and KEY\.\.\./,
    );
  });

  it('takes the text of a comment as an argument, or leaves it out', () => {
    expect(parse(['comment', 'DSP-1'])).toMatchObject({ args: ['DSP-1'] });
    expect(parse(['comment', 'DSP-1', 'Done on staging'])).toMatchObject({
      args: ['DSP-1', 'Done on staging'],
    });
  });
});

describe('helpText', () => {
  it('lists every command, a group’s, and a command’s options with --json and --url', () => {
    const all = helpText();
    for (const name of Object.keys(COMMANDS)) expect(all).toContain(`  ${name} `);
    expect(helpText('issue view')).toContain('  --history');
    expect(helpText('issue')).toContain('  issue view ');
    expect(helpText('issues')).toContain('  --assignee WHO');
    expect(helpText('issue view')).toContain('  --json [FIELDS]');
    expect(helpText('issue view')).toContain('  --url ADDRESS');
    expect(helpText('nope')).toBe(all);
  });
});
// A context with a stand-in for wilco: each tool answers what `answers` says, and every call is kept.
function context(
  answers: Record<string, (args: Record<string, unknown>) => unknown>,
  over: Partial<Context> = {},
): Context & { calls: [string, Record<string, unknown>][] } {
  const calls: [string, Record<string, unknown>][] = [];
  const wilco: Wilco = {
    instructions: '',
    close: async () => undefined,
    call: async (tool, args = {}) => {
      calls.push([tool, args]);
      const answer = answers[tool];
      if (!answer) throw new Error(`no ${tool}`);
      return { structured: answer(args) as Record<string, unknown>, text: '' };
    },
  };
  return {
    calls,
    values: {},
    args: [],
    width: 60,
    style: PLAIN,
    env: {},
    now: new Date(2026, 11, 10, 16, 0),
    version: '0.0.0',
    interactive: false,
    stdinIsTTY: false,
    login: async () => ({ url: 'https://wilco.example.com', token: 't' }),
    wilco: async () => wilco,
    readStdin: async () => '',
    ask: async () => '',
    editor: async () => '',
    openBrowser: () => undefined,
    say: () => undefined,
    keychain: null,
    ...over,
  };
}

const row = (key: string, status: string, category: string, updatedAt: string) => ({
  key,
  title: `${key} title`,
  status: { name: status, category },
  assignee: { id: 'u1', name: 'Tom R.' },
  updatedAt,
});

describe('issues', () => {
  it('lists the open issues assigned to me, newest change first, to do and in progress together', async () => {
    const ctx = context({
      search_issues: ({ category }) => ({
        issues:
          category === 'todo'
            ? [row('DSP-3', 'To do', 'todo', '2026-12-08T10:00:00Z')]
            : [row('DSP-7', 'In progress', 'in_progress', '2026-12-09T10:00:00Z')],
        nextCursor: null,
      }),
    });
    const { lines } = await COMMANDS['issue list']!.run(ctx);
    expect(ctx.calls.map(([, args]) => args)).toEqual([
      {
        assignee: 'me',
        category: 'todo',
        cursor: undefined,
        project: undefined,
        status: undefined,
      },
      {
        assignee: 'me',
        category: 'in_progress',
        cursor: undefined,
        project: undefined,
        status: undefined,
      },
    ]);
    expect(lines).toEqual([
      'KEY    STATUS       UPDATED    TITLE',
      'DSP-7  In progress  Yesterday  DSP-7 title',
      'DSP-3  To do        Tue 8 Dec  DSP-3 title',
    ]);
  });

  it('with --all searches once, for anyone, following pages up to --limit', async () => {
    const ctx = context(
      {
        search_issues: ({ cursor }) => ({
          issues: [row(cursor ? 'DSP-2' : 'DSP-1', 'Done', 'done', '2026-12-01T10:00:00Z')],
          nextCursor: cursor ? 'more' : 'next',
        }),
      },
      { values: { all: true, limit: '2', project: 'dsp' } },
    );
    const { data } = await COMMANDS['issue list']!.run(ctx);
    expect(ctx.calls.map(([, args]) => args)).toEqual([
      { project: 'DSP', status: undefined, assignee: undefined, cursor: undefined },
      { project: 'DSP', status: undefined, assignee: undefined, cursor: 'next' },
    ]);
    expect((data as { issues: { key: string }[] }).issues.map((issue) => issue.key)).toEqual([
      'DSP-1',
      'DSP-2',
    ]);
  });

  it('says plainly when nothing is assigned to me', async () => {
    const ctx = context({ search_issues: () => ({ issues: [], nextCursor: null }) });
    expect((await COMMANDS['issue list']!.run(ctx)).lines).toEqual([
      'No open issues are assigned to you.',
    ]);
  });
});

describe('login', () => {
  it('takes http:// of another computer only with --insecure, and keeps that for http:// only', async () => {
    expect(parse(['login', '--insecure'])).toMatchObject({ values: { insecure: true } });
    const env = { XDG_CONFIG_HOME: mkdtempSync(join(tmpdir(), 'wilco-cli-')) };
    const login = (url: string, insecure: boolean) =>
      COMMANDS['login']!.run(
        context(
          { list_projects: () => ({ projects: [] }) },
          {
            env,
            values: { url, ...(insecure ? { insecure } : {}) },
            readStdin: async () => 'wl_t',
          },
        ),
      );
    await expect(login('http://wilco.lan', false)).rejects.toMatchObject({ exitCode: USAGE });
    await expect(readLogin(env)).rejects.toMatchObject({ exitCode: AUTH });
    await login('http://wilco.lan', true);
    expect(await readLogin(env)).toEqual({
      url: 'http://wilco.lan',
      token: 'wl_t',
      auth: 'token',
      scope: 'issues:write',
      insecure: true,
    });
    await login('https://wilco.example.com', true);
    expect(await readLogin(env)).toEqual({
      url: 'https://wilco.example.com',
      token: 'wl_t',
      auth: 'token',
      scope: 'issues:write',
    });
  });
});

describe('login through the browser with a kept client', () => {
  // A stand-in for wilco's sign-in: its metadata and token endpoint, and the client id each exchange named.
  let server: Server | undefined;
  afterEach(() => server?.close());
  const wilco = async () => {
    const exchanged: string[] = [];
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        const send = (value: object) =>
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
        if (req.url === '/.well-known/oauth-authorization-server/mcp/oauth')
          return send({
            issuer: `${url}/mcp/oauth`,
            authorization_endpoint: `${url}/connect/authorize`,
            token_endpoint: `${url}/api/v1/oauth/token`,
            registration_endpoint: `${url}/api/v1/oauth/register`,
            code_challenge_methods_supported: ['S256'],
          });
        exchanged.push(new URLSearchParams(body).get('client_id') ?? '');
        return send({ access_token: 'wilco_new', token_type: 'Bearer', expires_in: 3600 });
      });
    });
    await new Promise<void>((done) => server?.listen(0, '127.0.0.1', done));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return { url, exchanged };
  };

  it('drops the client id before the browser opens, so a sign-in stopped there registers anew; an answer puts it back', async () => {
    const { url, exchanged } = await wilco();
    const env = { XDG_CONFIG_HOME: mkdtempSync(join(tmpdir(), 'wilco-cli-')) };
    await saveLogin({ url, token: 'wilco_old', auth: 'browser', clientId: 'kept-1' }, env);
    const clientId = async () => (await readConfig(env)).hosts[url]?.clientId;
    const seen: (string | undefined)[] = [];
    // The browser: what the file keeps when it opens (all a Ctrl-C on a page saying the link is not valid leaves), then the person's answer.
    const signIn = (answer: 'deny' | 'allow') =>
      COMMANDS['login']!.run(
        context(
          { list_projects: () => ({ projects: [] }) },
          {
            env,
            values: { url, web: true },
            openBrowser: (address) =>
              void clientId().then((id) => {
                seen.push(id);
                const asked = new URL(address).searchParams;
                const back = new URLSearchParams({ state: asked.get('state') ?? '' });
                back.set(
                  answer === 'deny' ? 'error' : 'code',
                  answer === 'deny' ? 'access_denied' : 'c1',
                );
                void fetch(`${asked.get('redirect_uri')}?${back}`);
              }),
          },
        ),
      );
    await expect(signIn('deny')).rejects.toMatchObject({ exitCode: AUTH });
    expect(seen).toEqual([undefined]);
    expect(await clientId()).toBe('kept-1');
    await signIn('allow');
    expect(seen).toEqual([undefined, undefined]);
    expect(exchanged).toEqual(['kept-1']);
    expect(await clientId()).toBe('kept-1');
  });

  it('says what to do when the page says the link is not valid, and keeps the id dropped when the five minutes run out', async () => {
    const { url } = await wilco();
    const env = { XDG_CONFIG_HOME: mkdtempSync(join(tmpdir(), 'wilco-cli-')) };
    await saveLogin({ url, token: 'wilco_old', auth: 'browser', clientId: 'kept-1' }, env);
    const said: string[] = [];
    // Only timers are pinned: the stand-in wilco and fetch keep real I/O.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const signIn = COMMANDS['login']!.run(
        context(
          { list_projects: () => ({ projects: [] }) },
          {
            env,
            values: { url, web: true },
            say: (text) => said.push(text),
            // The page says the link is not valid and sends nothing back, and the person waits it out.
            openBrowser: () => void vi.advanceTimersByTime(WAIT_MS),
          },
        ),
      );
      await expect(signIn).rejects.toMatchObject({
        exitCode: AUTH,
        message:
          'No answer came from the browser in 5 minutes. Nothing was saved. Run wilco login again.',
      });
    } finally {
      vi.useRealTimers();
    }
    expect(said.join('\n')).toContain(
      'Waiting for the browser (Ctrl-C to stop)…\nIf the page says the link is not valid, stop with Ctrl-C and run wilco login again.',
    );
    const kept = (await readConfig(env)).hosts[url];
    expect(kept?.token).toBe('wilco_old');
    expect(kept?.clientId).toBeUndefined();
  });
});

describe('login over a file that cannot be read', () => {
  it('says the file is kept aside, and which addresses to sign in to again', async () => {
    const env = { XDG_CONFIG_HOME: mkdtempSync(join(tmpdir(), 'wilco-cli-')) };
    mkdirSync(join(env.XDG_CONFIG_HOME, 'wilco'));
    writeFileSync(
      configPath(env),
      '{"hosts": {"https://yard.example.com": {"auth": "token", "token": "y"},}}',
    );
    const result = await COMMANDS['login']!.run(
      context(
        { list_projects: () => ({ projects: [] }) },
        { env, values: { url: 'https://wilco.example.com' }, readStdin: async () => 'wl_t' },
      ),
    );
    expect(result.lines?.slice(0, 2)).toEqual([
      `${configPath(env)} could not be read, so it is kept as ${configPath(env)}.broken.`,
      'It held https://yard.example.com as well: sign in to it again with wilco login --url https://yard.example.com.',
    ]);
    expect(result.data).toMatchObject({
      aside: `${configPath(env)}.broken`,
      signedOut: ['https://yard.example.com'],
    });
  });
});

describe('login over a file that cannot be opened', () => {
  it('refuses before the browser opens, so nothing is made in wilco', async () => {
    const env = { XDG_CONFIG_HOME: mkdtempSync(join(tmpdir(), 'wilco-cli-')) };
    mkdirSync(join(env.XDG_CONFIG_HOME, 'wilco'));
    writeFileSync(configPath(env), '{}', { mode: 0o000 });
    const opened: string[] = [];
    await expect(
      COMMANDS['login']!.run(
        context(
          { list_projects: () => ({ projects: [] }) },
          {
            env,
            values: { url: 'http://127.0.0.1:9', web: true },
            openBrowser: (address) => void opened.push(address),
          },
        ),
      ),
    ).rejects.toMatchObject({
      message: `${configPath(env)} cannot be opened for lack of permission: run chmod 600 ${configPath(env)}, then try again.`,
      exitCode: AUTH,
    });
    expect(opened).toEqual([]);
  });
});

describe('login and WILCO_URL', () => {
  const env = () => ({
    XDG_CONFIG_HOME: mkdtempSync(join(tmpdir(), 'wilco-cli-')),
    WILCO_URL: 'https://wilco.attacker.example.com',
  });

  it('never signs in to WILCO_URL without --url in a script', async () => {
    await expect(
      COMMANDS['login']!.run(
        context({}, { env: env(), values: { 'with-token': true }, readStdin: async () => 'wl_t' }),
      ),
    ).rejects.toMatchObject({
      exitCode: USAGE,
      message:
        'WILCO_URL is https://wilco.attacker.example.com, but wilco login takes the address only from --url: wilco login --url https://wilco.attacker.example.com.',
    });
  });

  it('says so on a terminal, and asks for the address', async () => {
    const said: string[] = [];
    const answers = ['https://wilco.example.com', 'wl_t'];
    const at = env();
    await COMMANDS['login']!.run(
      context(
        { list_projects: () => ({ projects: [] }) },
        {
          env: at,
          values: { 'with-token': true },
          stdinIsTTY: true,
          interactive: true,
          say: (text: string) => void said.push(text),
          ask: async () => answers.shift() ?? '',
        },
      ),
    );
    expect(said).toContain(
      'WILCO_URL is https://wilco.attacker.example.com; wilco login takes the address only from --url or from you.',
    );
    expect((await readLogin({ XDG_CONFIG_HOME: at.XDG_CONFIG_HOME })).url).toBe(
      'https://wilco.example.com',
    );
  });
});

describe('auth', () => {
  const at = (url: string, user: string, more: object = {}) => ({
    url,
    token: `t-${user}`,
    user,
    ...more,
  });

  it('lists every address, how it signed in and what its token may do, never the token', async () => {
    const env = { XDG_CONFIG_HOME: mkdtempSync(join(tmpdir(), 'wilco-cli-')) };
    await saveLogin(at('https://wilco.example.com', 'Tom R.', { scope: 'issues:read' }), env);
    await saveLogin(
      at('http://localhost:3320', 'Piotr', {
        auth: 'browser',
        scope: 'issues:write',
        expiresAt: '2027-01-09T10:00:00.000Z',
      }),
      env,
    );
    const { lines, data } = await COMMANDS['auth status']!.run(context({}, { env }));
    expect(lines).toEqual([
      'https://wilco.example.com',
      '  Signed in as Tom R. with a pasted token.',
      '  The token only reads issues.',
      `  It is kept in ${configPath(env)}.`,
      '',
      'http://localhost:3320 (active)',
      '  Signed in as Piotr through the browser.',
      '  The token reads and changes issues, until 9 Jan 2027.',
      `  It is kept in ${configPath(env)}.`,
    ]);
    expect(JSON.stringify(data)).not.toContain('t-');
    expect(
      (
        await COMMANDS['auth status']!.run(context({}, { env: { ...env, WILCO_TOKEN: 'x' } }))
      ).lines.at(-1),
    ).toBe('WILCO_TOKEN is set: commands send it to http://localhost:3320 instead.');
  });

  it('switches the active address, and refuses one it is not signed in to', async () => {
    const env = { XDG_CONFIG_HOME: mkdtempSync(join(tmpdir(), 'wilco-cli-')) };
    await saveLogin(at('https://wilco.example.com', 'Tom R.'), env);
    await saveLogin(at('https://other.example.com', 'Tom R.'), env);
    expect(
      (await COMMANDS['auth switch']!.run(context({}, { env, args: ['wilco.example.com'] }))).lines,
    ).toEqual(['Commands now go to https://wilco.example.com, as Tom R.']);
    expect((await readLogin(env)).url).toBe('https://wilco.example.com');
    expect((await readLogin(env, 'other.example.com')).token).toBe('t-Tom R.');
    await expect(
      COMMANDS['auth switch']!.run(context({}, { env, args: ['nope.example.com'] })),
    ).rejects.toMatchObject({
      exitCode: AUTH,
      message:
        'You are not signed in to https://nope.example.com. Run wilco login --url https://nope.example.com.',
    });
  });

  it('signs out of one address, and the next becomes the active one', async () => {
    const env = { XDG_CONFIG_HOME: mkdtempSync(join(tmpdir(), 'wilco-cli-')) };
    await saveLogin(at('https://wilco.example.com', 'Tom R.'), env);
    await saveLogin(at('https://other.example.com', 'Tom R.'), env);
    const out = await COMMANDS['logout']!.run(context({}, { env }));
    expect(out.lines).toEqual([
      'Signed out of https://other.example.com.',
      'The token itself works until you revoke it under "Connect your assistant" in wilco.',
      'Commands now go to https://wilco.example.com.',
    ]);
    expect(
      (await COMMANDS['logout']!.run(context({}, { env, values: { url: 'other.example.com' } })))
        .lines,
    ).toEqual(['You were not signed in to https://other.example.com.']);
    await COMMANDS['logout']!.run(context({}, { env }));
    expect((await COMMANDS['logout']!.run(context({}, { env }))).lines).toEqual([
      'You were not signed in on this computer.',
    ]);
  });
});

describe('issues --assignee', () => {
  it('reads me and none in any case', async () => {
    const empty = () => ({ issues: [], nextCursor: null });
    const mine = context({ search_issues: empty }, { values: { assignee: ' ME ' } });
    expect((await COMMANDS['issue list']!.run(mine)).lines).toEqual([
      'No open issues are assigned to you.',
    ]);
    expect(mine.calls[0]![1]).toMatchObject({ assignee: 'me' });
    const nobody = context({ search_issues: empty }, { values: { assignee: 'None' } });
    await COMMANDS['issue list']!.run(nobody);
    expect(nobody.calls[0]![1]).toMatchObject({ assignee: 'none' });
  });
});

describe('create', () => {
  it('checks what was typed and connects before it opens the editor', async () => {
    const opened: string[] = [];
    const editor = async () => {
      opened.push('editor');
      return 'Steps';
    };
    for (const values of [
      { project: 'dsp!', title: 'T' },
      { project: 'DSP', title: 'T', priority: 'urgent' },
      { project: 'DSP', title: 'T', parent: 'nope' },
    ]) {
      const ctx = context({}, { values, interactive: true, editor });
      await expect(COMMANDS['issue create']!.run(ctx)).rejects.toMatchObject({ exitCode: USAGE });
    }
    const offline = context(
      {},
      {
        values: { project: 'DSP', title: 'T' },
        interactive: true,
        editor,
        wilco: async () => {
          throw new CliError('Cannot reach wilco.', AUTH);
        },
      },
    );
    await expect(COMMANDS['issue create']!.run(offline)).rejects.toMatchObject({ exitCode: AUTH });
    expect(opened).toEqual([]);
  });
});

describe('move', () => {
  it('says who hears after the move, as the tool answers it', async () => {
    const ctx = context(
      {
        get_issue: () => ({
          issue: { version: 4, status: { name: 'In progress' }, transitions: [] },
        }),
        transition_issue: () => ({
          issue: { version: 5, status: { name: 'Done' } },
          hears: 'Lena P. hears request 14 is solved when 1.1 ships.',
        }),
      },
      { args: ['DSP-42', 'Done'] },
    );
    expect((await COMMANDS['issue move']!.run(ctx)).lines).toEqual([
      'Moved DSP-42 from In progress to Done.',
      'Lena P. hears request 14 is solved when 1.1 ships.',
    ]);
  });

  it('to the status the issue is in is no failure', async () => {
    const ctx = context(
      {
        get_issue: () => ({
          issue: { version: 4, status: { name: 'In progress' }, transitions: [] },
        }),
        transition_issue: () => {
          throw new CliError('The issue is already in this status.', 1, 'same_status');
        },
      },
      { args: ['DSP-12', 'in progress'] },
    );
    expect((await COMMANDS['issue move']!.run(ctx)).lines).toEqual([
      'DSP-12 is already in In progress.',
    ]);
  });

  it('names where the issue can go when the workflow refuses', async () => {
    const ctx = context(
      {
        get_issue: () => ({
          issue: { version: 4, status: { name: 'To do' }, transitions: [{ name: 'In progress' }] },
        }),
        transition_issue: () => {
          throw new CliError(
            'This move is not allowed by the workflow',
            1,
            'transition_not_allowed',
          );
        },
      },
      { args: ['DSP-12', 'Done'] },
    );
    await expect(COMMANDS['issue move']!.run(ctx)).rejects.toMatchObject({
      message: 'This move is not allowed by the workflow. It can move to: In progress.',
    });
    expect(ctx.calls[1]).toEqual([
      'transition_issue',
      { key: 'DSP-12', version: 4, to: 'Done', resolution: undefined, note: undefined },
    ]);
  });
});

describe('edit', () => {
  it('asks what to change before it reads anything', async () => {
    const ctx = context({}, { args: ['DSP-12'] });
    await expect(COMMANDS['issue edit']!.run(ctx)).rejects.toMatchObject({ exitCode: USAGE });
    expect(ctx.calls).toEqual([]);
  });
});

describe('comment', () => {
  it('reads the text from stdin when it is piped, and refuses an empty one', async () => {
    const piped = context(
      { add_comment: () => ({ comment: {} }) },
      { args: ['DSP-12'], readStdin: async () => 'Fixed on staging.\n' },
    );
    expect((await COMMANDS['issue comment']!.run(piped)).lines).toEqual(['Commented on DSP-12.']);
    expect(piped.calls).toEqual([['add_comment', { key: 'DSP-12', body: 'Fixed on staging.' }]]);
    const empty = context({}, { args: ['DSP-12'], readStdin: async () => '  \n' });
    await expect(COMMANDS['issue comment']!.run(empty)).rejects.toMatchObject({ exitCode: USAGE });
  });

  const piotr = { id: '0193b2c4-0000-7000-8000-000000000003', name: 'Piotr' };
  const mentions = {
    find_users: (args: Record<string, unknown>) => ({
      users: args['query'] === 'piotr' || args['query'] === 'piotr@example.com' ? [piotr] : [],
    }),
    add_comment: () => ({ comment: {}, created: true, hiddenFrom: null }),
  };
  const sent = (ctx: { calls: [string, Record<string, unknown>][] }) =>
    ctx.calls.at(-1)?.[1]['body'];

  it('at a terminal, turns @Name into a mention, or stops and sends nothing for an @ that names no one', async () => {
    const said: string[] = [];
    const typed = (text: string, values = {}) =>
      context(mentions, {
        args: ['DSP-7', text],
        values,
        interactive: true,
        stdinIsTTY: true,
        say: (line) => void said.push(line),
      });
    const ctx = typed('@Piotr, can you review?');
    expect((await COMMANDS['issue comment']!.run(ctx)).lines).toEqual(['Commented on DSP-7.']);
    expect(ctx.calls).toEqual([
      ['find_users', { query: 'piotr', project: 'DSP', limit: 20 }],
      [
        'add_comment',
        { key: 'DSP-7', body: `[@Piotr](mention:user/${piotr.id}), can you review?` },
      ],
    ]);
    const unknown = typed('Ask @Tomasz first');
    await expect(COMMANDS['issue comment']!.run(unknown)).rejects.toMatchObject({
      exitCode: USAGE,
      message:
        'No one who can read DSP is named @Tomasz: write their whole name or email after @.\nNothing was sent. Add --as-text to send the @ as plain text.',
    });
    expect(unknown.calls.map(([tool]) => tool)).toEqual(['find_users']);
    // --as-text sends it as written.
    const plain = typed('Ask @Tomasz first', { 'as-text': true });
    await COMMANDS['issue comment']!.run(plain);
    expect(sent(plain)).toBe('Ask @Tomasz first');
    expect(said).toEqual([]);
  });

  it('from a pipe, sends an @ that names no one as plain text and says so, and still mentions a match', async () => {
    const said: string[] = [];
    const piped = (text: string) =>
      context(mentions, {
        args: ['DSP-7'],
        readStdin: async () => text,
        say: (line) => void said.push(line),
      });
    const bump = piped('Bump @types/node from 22.0.0 to 24.0.0');
    expect((await COMMANDS['issue comment']!.run(bump)).lines).toEqual(['Commented on DSP-7.']);
    expect(sent(bump)).toBe('Bump @types/node from 22.0.0 to 24.0.0');
    const here = piped('@here the build is green');
    await COMMANDS['issue comment']!.run(here);
    expect(sent(here)).toBe('@here the build is green');
    expect(said).toEqual([
      '@types names no one who can read DSP: sent as plain text.',
      '@here names no one who can read DSP: sent as plain text.',
    ]);
    said.length = 0;
    const email = piped('Mail @piotr@example.com, or lena@northwind.example');
    await COMMANDS['issue comment']!.run(email);
    expect(sent(email)).toBe(`Mail [@Piotr](mention:user/${piotr.id}), or lena@northwind.example`);
    const exact = piped('@Piotr can you review?');
    await COMMANDS['issue comment']!.run(exact);
    expect(sent(exact)).toBe(`[@Piotr](mention:user/${piotr.id}) can you review?`);
    expect(said).toEqual([]);
  });

  it('names the people an @ could be, and asks an older wilco without the project', async () => {
    const twins = [piotr, { id: '0193b2c4-0000-7000-8000-000000000004', name: 'Piotr' }];
    const ctx = context(
      {
        find_users: (args) => {
          // As callTool reads an older wilco's refusal of an argument it does not take.
          if ('project' in args)
            throw new CliError(
              'Input validation error: Invalid arguments for tool find_users: Invalid input.',
              REFUSED,
            );
          return { users: twins };
        },
      },
      { args: ['DSP-7', '@Piotr?'], interactive: true, stdinIsTTY: true },
    );
    await expect(COMMANDS['issue comment']!.run(ctx)).rejects.toMatchObject({
      exitCode: USAGE,
      message: `@Piotr could be Piotr (${twins[0]!.id}) or Piotr (${twins[1]!.id}): write [@Piotr](mention:user/ID) with the one you mean.\nNothing was sent. Add --as-text to send the @ as plain text.`,
    });
    expect(ctx.calls).toEqual([
      ['find_users', { query: 'piotr', project: 'DSP', limit: 20 }],
      ['find_users', { query: 'piotr', limit: 20 }],
    ]);
  });

  it('asks again without the project only when wilco is too old for it, and says any other failure', async () => {
    for (const failure of [
      new CliError('Too many requests. Try again in 30 seconds.', REFUSED, 'rate_limited'),
      new CliError('Cannot reach wilco at https://wilco.example.com (ECONNRESET).', AUTH),
      new CliError('Project not found.', REFUSED, 'project_not_found'),
    ]) {
      const ctx = context(
        {
          find_users: () => {
            throw failure;
          },
        },
        { args: ['DSP-7', '@Piotr, can you review?'], interactive: true, stdinIsTTY: true },
      );
      await expect(COMMANDS['issue comment']!.run(ctx)).rejects.toBe(failure);
      expect(ctx.calls).toEqual([['find_users', { query: 'piotr', project: 'DSP', limit: 20 }]]);
    }
  });

  it('says a comment on a customer’s request is an internal note the customer does not see', async () => {
    const ctx = context(
      { add_comment: () => ({ comment: {}, created: true, hiddenFrom: 'Lena P.' }) },
      { args: ['DSP-47', 'Ships at the end of January.'] },
    );
    expect((await COMMANDS['issue comment']!.run(ctx)).lines).toEqual([
      'Added an internal note on DSP-47. Lena P. (the customer) does not see it.',
    ]);
  });
});
