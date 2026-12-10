import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COMMANDS, type Context, helpText, parse } from './commands.js';
import { readLogin } from './config.js';
import { AUTH, CliError, USAGE } from './errors.js';
import { PLAIN } from './format.js';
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
    expect(parsed.help === false && !parsed.version && parsed.command).toBe(COMMANDS['move']);
  });

  it('answers help for nothing, help, --help and a command with --help', () => {
    expect(parse([])).toEqual({ help: true });
    expect(parse(['help'])).toEqual({ help: true });
    expect(parse(['help', 'issues'])).toEqual({ help: true, command: 'issues' });
    expect(parse(['issues', '--help'])).toEqual({ help: true, command: 'issues' });
    expect(parse(['issue', '-h'])).toEqual({ help: true, command: 'issue' });
    expect(parse(['--version'])).toEqual({ help: false, version: true });
  });

  it('refuses what a command does not take, and shows how to use it', () => {
    expect(usageError(['frob'])).toBe('wilco has no command "frob". Run wilco help to see them.');
    expect(usageError(['issues', '--token', 'x'])).toBe(
      'wilco issues has no option --token.\nUsage: wilco issues [--project KEY] [--status NAME] [--assignee WHO] [--all] [--limit N]',
    );
    expect(usageError(['issues', '--project'])).toMatch(/^--project needs a value\./);
    expect(usageError(['move', 'DSP-12'])).toMatch(/^wilco move takes KEY and STATUS\./);
    expect(usageError(['issue'])).toMatch(/^wilco issue takes KEY\./);
    expect(usageError(['projects', 'DSP'])).toMatch(/^wilco projects takes no arguments\./);
    expect(usageError(['comment', 'DSP-1', 'a', 'b'])).toMatch(
      /^wilco comment takes KEY and TEXT \(optional\)\./,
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
  it('lists every command, and a command’s options with --json', () => {
    const all = helpText();
    for (const name of Object.keys(COMMANDS)) expect(all).toContain(`  ${name} `);
    expect(helpText('issue')).toContain('  --history');
    expect(helpText('issue')).toContain('  --json');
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
    const { lines } = await COMMANDS['issues']!.run(ctx);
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
    const { data } = await COMMANDS['issues']!.run(ctx);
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
    expect((await COMMANDS['issues']!.run(ctx)).lines).toEqual([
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
      insecure: true,
    });
    await login('https://wilco.example.com', true);
    expect(await readLogin(env)).toEqual({ url: 'https://wilco.example.com', token: 'wl_t' });
  });
});

describe('issues --assignee', () => {
  it('reads me and none in any case', async () => {
    const empty = () => ({ issues: [], nextCursor: null });
    const mine = context({ search_issues: empty }, { values: { assignee: ' ME ' } });
    expect((await COMMANDS['issues']!.run(mine)).lines).toEqual([
      'No open issues are assigned to you.',
    ]);
    expect(mine.calls[0]![1]).toMatchObject({ assignee: 'me' });
    const nobody = context({ search_issues: empty }, { values: { assignee: 'None' } });
    await COMMANDS['issues']!.run(nobody);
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
      await expect(COMMANDS['create']!.run(ctx)).rejects.toMatchObject({ exitCode: USAGE });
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
    await expect(COMMANDS['create']!.run(offline)).rejects.toMatchObject({ exitCode: AUTH });
    expect(opened).toEqual([]);
  });
});

describe('move', () => {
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
    expect((await COMMANDS['move']!.run(ctx)).lines).toEqual(['DSP-12 is already in In progress.']);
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
    await expect(COMMANDS['move']!.run(ctx)).rejects.toMatchObject({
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
    await expect(COMMANDS['edit']!.run(ctx)).rejects.toMatchObject({ exitCode: USAGE });
    expect(ctx.calls).toEqual([]);
  });
});

describe('comment', () => {
  it('reads the text from stdin when it is piped, and refuses an empty one', async () => {
    const piped = context(
      { add_comment: () => ({ comment: {} }) },
      { args: ['DSP-12'], readStdin: async () => 'Fixed on staging.\n' },
    );
    expect((await COMMANDS['comment']!.run(piped)).lines).toEqual(['Commented on DSP-12.']);
    expect(piped.calls).toEqual([['add_comment', { key: 'DSP-12', body: 'Fixed on staging.' }]]);
    const empty = context({}, { args: ['DSP-12'], readStdin: async () => '  \n' });
    await expect(COMMANDS['comment']!.run(empty)).rejects.toMatchObject({ exitCode: USAGE });
  });
});
