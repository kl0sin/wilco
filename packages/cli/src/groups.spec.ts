import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMMANDS, type Context, parse } from './commands.js';
import { USAGE } from './errors.js';
import { PLAIN } from './format.js';
import { TOOL_COMMANDS } from './tools.js';
import type { Wilco } from './wilco.js';

const person = { id: '0190a0b0-0000-7000-8000-000000000001', name: 'Tom R.' };
const issue = {
  key: 'DSP-12',
  title: 'Signature uploads',
  description: 'First line.',
  version: 7,
  labels: ['mobile'],
  status: { name: 'To do', category: 'todo' },
  type: { name: 'Bug' },
  assignee: person,
  reporter: person,
  priority: 'high',
  size: null,
  parent: null,
  resolution: null,
  updatedAt: '2026-12-10T10:00:00Z',
  transitions: [],
  customValues: {},
};
const comment = {
  id: 'c1',
  issueKey: 'DSP-12',
  author: person,
  occurredAt: '2026-12-10T10:00:00Z',
  body: 'Hello',
  version: 3,
};
const file = {
  id: 'f1',
  issueKey: 'DSP-12',
  name: 'trace.txt',
  size: 5,
  uploader: person,
  addedAt: '2026-12-10T10:00:00Z',
  download: { url: 'https://wilco.example.com/files/f1?sig=x' },
};
const release = {
  name: '2.4',
  state: 'open',
  target: '2026-12-20',
  share: { done: 40, inProgress: 20 },
  risk: null,
  cutAt: null,
  shippedAt: null,
};
const suggestion = {
  issue: { key: 'DSP-12', title: 'Signature uploads' },
  from: '2.4',
  to: '2.5',
  strength: 'strong',
  answer: null,
};

// What each tool answers in these tests: enough of its structured answer for the command to print.
const ANSWERS: Record<string, (args: Record<string, unknown>) => object> = {
  list_projects: () => ({ projects: [{ key: 'DSP', name: 'Dispatch', description: null }] }),
  get_project_schema: () => ({
    key: 'DSP',
    name: 'Dispatch',
    description: null,
    statuses: [{ name: 'To do', category: 'todo' }],
    types: [{ name: 'Bug', level: 'standard' }],
    fields: [
      { name: 'Customer', type: 'text', options: [] },
      { name: 'Hours', type: 'number', options: [] },
      { name: 'Areas', type: 'multi_select', options: [{ label: 'North' }] },
      { name: 'Urgent', type: 'checkbox', options: [] },
    ],
    sprints: [
      { name: 'Sprint 2', state: 'active', startDate: '2026-12-10', endDate: '2026-12-23' },
    ],
  }),
  find_users: () => ({ users: [person] }),
  search_issues: () => ({ issues: [issue], nextCursor: null }),
  get_board: () => ({
    scope: 'open',
    sprint: null,
    columns: [{ status: 'To do', cards: [{ key: 'DSP-12', title: 't', assignee: null }] }],
    done: [],
    doneMore: false,
    nextCursor: null,
    archived: false,
  }),
  get_issue: () => ({ issue, descriptionNextCursor: null, attachments: [file] }),
  get_attachment: () => ({ attachment: file, text: null, textContinues: false, picture: null }),
  get_issue_history: () => ({ items: [] }),
  get_for_you: () => ({ needs: [], follow: [] }),
  list_comments: () => ({ comments: [{ ...comment, bodyCut: false }], nextCursor: null }),
  list_ideas: () => ({
    groups: [
      {
        name: 'Exploring',
        ideas: [
          {
            key: 'IDEA-3',
            title: 'Night routes',
            status: { name: 'Exploring' },
            owner: person,
            latestUpdate: { health: 'at_risk' },
          },
        ],
      },
    ],
    truncated: false,
  }),
  get_comment: () => ({ comment, bodyNextCursor: null }),
  create_issue: () => ({ issue, created: true }),
  update_issue: () => ({ issue: { ...issue, version: 8 } }),
  transition_issue: () => ({ issue: { ...issue, version: 8, status: { name: 'Done' } } }),
  delete_issue: () => ({ key: 'DSP-12', deleted: true }),
  start_issue: () => ({ issue }),
  move_issues_to_sprint: () => ({ issues: [{ key: 'DSP-12', sprint: { name: 'Sprint 3' } }] }),
  set_parent: () => ({ issues: [] }),
  add_comment: () => ({ comment, created: true }),
  post_status_update: () => ({ update: comment, created: true }),
  edit_comment: () => ({ comment }),
  delete_comment: () => ({ id: 'c1', deleted: true }),
  add_attachment: () => ({ attachment: file, created: true, comment: null, issueVersion: null }),
  request_upload: () => ({
    id: 'f2',
    url: 'https://wilco.example.com/api/v1/uploads/f2?sig=x',
    markdown: '[big.bin](attachment:f2)',
  }),
  delete_attachment: () => ({
    id: 'f1',
    name: 'trace.txt',
    removal: 'r1',
    until: '2026-12-10T10:10:00Z',
  }),
  restore_attachment: () => ({ attachment: file }),
  link_issues: () => ({ link: {}, created: true }),
  unlink_issues: () => ({ removed: true }),
  list_releases: () => ({ mode: 'done', next: release, later: [], releases: [] }),
  get_release: () => ({
    release: { ...release, next: true },
    issues: [{ key: 'DSP-12', title: 'Signature uploads', status: 'To do' }],
    suggestions: [suggestion],
    warnings: [],
    notes: '## Fixes\n- Uploads retry',
    customers: [
      {
        key: 'DSP-42',
        number: 14,
        company: 'Northwind Logistics',
        line: 'DSP-42, request 14 of Northwind Logistics: Lena P. hears it is solved at the ship.',
      },
    ],
    customersHidden: true,
  }),
  create_release: () => ({ release }),
  update_release: () => ({ release }),
  set_release: () => ({ moved: ['DSP-12'], release: '2.4' }),
  ship_release: () => ({
    release,
    unfinished: ['DSP-12'],
    movedTo: '2.5',
    next: '',
    told: [{ key: 'DSP-42', number: 14, company: 'Northwind Logistics', people: ['Lena P.'] }],
    toldHidden: false,
    toldLine:
      'Told that their request is solved: Lena P. (request 14 of Northwind Logistics, DSP-42).',
  }),
  set_release_notes: () => ({ release }),
  answer_release_suggestion: () => ({ suggestion }),
  search_help: () => ({
    pages: [{ path: 'plan/ship-a-release', title: 'Ship a release', summary: 'How.' }],
  }),
  get_help_page: () => ({
    path: 'plan/ship-a-release',
    title: 'Ship a release',
    markdown: '# Ship a release\n\nPress **Ship**.',
  }),
};

// Runs the command line as main.ts does, against a recording stand-in for wilco.
async function run(argv: string[], over: Partial<Context> = {}) {
  const calls: [string, Record<string, unknown>][] = [];
  const wilco: Wilco = {
    instructions: '',
    close: async () => undefined,
    call: async (tool, args = {}) => {
      calls.push([tool, JSON.parse(JSON.stringify(args)) as Record<string, unknown>]);
      return { structured: ANSWERS[tool]?.(args) as Record<string, unknown>, text: '' };
    },
  };
  const parsed = parse(argv);
  if (parsed.help || parsed.version) throw new Error('not a command');
  const result = await parsed.command.run({
    values: parsed.values,
    args: parsed.args,
    width: 80,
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
    keychain: null,
    say: () => undefined,
    ...over,
  });
  return { calls, result };
}

const dir = mkdtempSync(join(tmpdir(), 'wilco-cli-groups-'));
const small = join(dir, 'trace.txt');
writeFileSync(small, 'hello');

// One command line per tool, and the arguments the tool must get: the map of the design, checked.
const CASES: [string, string[], Record<string, unknown>][] = [
  ['list_projects', ['project', 'list'], {}],
  ['get_project_schema', ['project', 'view', 'dsp'], { project: 'DSP' }],
  ['find_users', ['user', 'find', 'tom', '--limit', '5'], { query: 'tom', limit: 5 }],
  [
    'search_issues',
    [
      'issue',
      'list',
      '--all',
      '--project',
      'dsp',
      '--label',
      'mobile',
      '--updated-since',
      '2026-12-01',
      '--search',
      'upload',
    ],
    { project: 'DSP', label: 'mobile', updatedSince: '2026-12-01T00:00:00Z', text: 'upload' },
  ],
  ['get_board', ['board', 'DSP', '--all'], { project: 'DSP', scope: 'open' }],
  ['get_issue', ['issue', 'view', 'dsp-12'], { key: 'DSP-12' }],
  ['list_comments', ['issue', 'view', 'DSP-12', '--comments'], { key: 'DSP-12' }],
  ['get_issue_history', ['issue', 'history', 'DSP-12'], { key: 'DSP-12' }],
  ['get_for_you', ['for-you'], {}],
  [
    'list_ideas',
    [
      'idea',
      'list',
      '--project',
      'dsp',
      '--health',
      'at risk',
      '--owner',
      'me',
      '--field',
      'Area=Depot floor',
      '--field',
      'Horizon=Now',
      '--field',
      'area=none',
      '--sort',
      'title',
    ],
    {
      project: 'DSP',
      health: ['at_risk'],
      owner: ['me'],
      fields: { Area: ['Depot floor', 'none'], Horizon: ['Now'] },
      sort: 'title',
    },
  ],
  ['get_comment', ['comment', 'view', 'c1'], { id: 'c1' }],
  [
    'create_issue',
    [
      'issue',
      'create',
      '--project',
      'DSP',
      '--title',
      'T',
      '--label',
      'a',
      '--label',
      'b',
      '--size',
      'm',
      '--sprint',
      'next',
      '--field',
      'Hours=3',
      '--field',
      'Areas=North, South',
      '--field',
      'Urgent=true',
      '--field',
      'Customer=',
    ],
    {
      project: 'DSP',
      title: 'T',
      labels: ['a', 'b'],
      size: 'M',
      sprint: 'next',
      fields: { Hours: 3, Areas: ['North', 'South'], Urgent: true, Customer: null },
    },
  ],
  [
    'update_issue',
    ['issue', 'edit', 'DSP-12', '--add-label', 'web', '--remove-label', 'MOBILE', '--size', 'none'],
    { key: 'DSP-12', version: 7, labels: ['web'], size: null },
  ],
  [
    'transition_issue',
    ['issue', 'move', 'DSP-12', 'Done', '--resolution', 'Fixed'],
    { key: 'DSP-12', version: 7, to: 'Done', resolution: 'Fixed' },
  ],
  ['delete_issue', ['issue', 'delete', 'DSP-12', '--yes'], { key: 'DSP-12', version: 7 }],
  ['start_issue', ['issue', 'start', 'DSP-12'], { key: 'DSP-12' }],
  [
    'move_issues_to_sprint',
    ['sprint', 'move', 'next', 'DSP-12', 'dsp-13', '--before', 'DSP-1'],
    { keys: ['DSP-12', 'DSP-13'], sprint: 'next', before: 'DSP-1' },
  ],
  ['set_parent', ['issue', 'parent', 'DSP-29', 'DSP-12'], { keys: ['DSP-12'], parent: 'DSP-29' }],
  ['add_comment', ['issue', 'comment', 'DSP-12', 'Seen it'], { key: 'DSP-12', body: 'Seen it' }],
  [
    'post_status_update',
    ['idea', 'update', 'IDEA-3', 'off_track', 'Waiting on legal'],
    { key: 'IDEA-3', health: 'off_track', text: 'Waiting on legal' },
  ],
  ['edit_comment', ['comment', 'edit', 'c1', 'Better'], { id: 'c1', body: 'Better', version: 3 }],
  ['delete_comment', ['comment', 'delete', 'c1', '--yes'], { id: 'c1' }],
  [
    'add_attachment',
    ['attachment', 'add', 'DSP-12', small, '--to', 'comment', '--comment', 'Trace'],
    {
      key: 'DSP-12',
      name: 'trace.txt',
      content: Buffer.from('hello').toString('base64'),
      encoding: 'base64',
      to: 'comment',
      comment: 'Trace',
    },
  ],
  ['delete_attachment', ['attachment', 'delete', 'f1'], { id: 'f1' }],
  ['restore_attachment', ['attachment', 'restore', 'f1', 'r1'], { id: 'f1', removal: 'r1' }],
  [
    'link_issues',
    ['issue', 'link', 'DSP-12', 'blocked-by', 'DSP-13'],
    { key: 'DSP-12', as: 'blocked_by', other: 'DSP-13' },
  ],
  ['unlink_issues', ['issue', 'unlink', 'DSP-12', 'DSP-13'], { key: 'DSP-12', other: 'DSP-13' }],
  ['list_releases', ['release', 'list', 'DSP'], { project: 'DSP' }],
  ['get_release', ['release', 'view', 'DSP', 'next'], { project: 'DSP', name: 'next' }],
  [
    'create_release',
    ['release', 'create', 'DSP', '--name', '2.5', '--target', '2027-01-15'],
    { project: 'DSP', name: '2.5', target: '2027-01-15' },
  ],
  [
    'update_release',
    ['release', 'edit', 'DSP', '2.4', '--target', 'none'],
    { project: 'DSP', name: '2.4', target: null },
  ],
  ['set_release', ['release', 'set', '2.4', 'DSP-12'], { keys: ['DSP-12'], release: '2.4' }],
  [
    'ship_release',
    ['release', 'ship', 'DSP', '2.4', '--unfinished', 'move', '--yes'],
    { project: 'DSP', name: '2.4', unfinished: 'move' },
  ],
  [
    'set_release_notes',
    ['release', 'notes', 'DSP', '2.4', '--body', '## Fixes'],
    { project: 'DSP', name: '2.4', markdown: '## Fixes' },
  ],
  [
    'answer_release_suggestion',
    ['release', 'answer', 'DSP-12', 'keep'],
    { key: 'DSP-12', answer: 'keep' },
  ],
  [
    'search_help',
    ['docs', 'search', 'ship', '--category', 'plan'],
    { query: 'ship', category: 'plan' },
  ],
  ['get_help_page', ['docs', 'view', 'plan/ship-a-release'], { path: 'plan/ship-a-release' }],
];

describe('every tool has a command', () => {
  it.each(CASES)('%s from wilco %s', async (tool, argv, args) => {
    const { calls, result } = await run(argv);
    expect(calls.find(([name]) => name === tool)?.[1]).toEqual(args);
    expect(result.lines.length).toBeGreaterThan(0);
    expect(result.data).toBeDefined();
    expect(COMMANDS[TOOL_COMMANDS[tool] ?? '']).toBeDefined();
  });

  it('covers every tool of the map (the download and the large-file path below)', () => {
    const tested = new Set(CASES.map(([tool]) => tool));
    expect(Object.keys(TOOL_COMMANDS).filter((tool) => !tested.has(tool))).toEqual([
      'get_attachment',
      'request_upload',
    ]);
  });
});

describe('idea list --field', () => {
  it('takes NAME=VALUE only', async () => {
    for (const given of ['Area', '=Now', 'Area='])
      await expect(run(['idea', 'list', '--field', given])).rejects.toMatchObject({
        exitCode: USAGE,
        message: '--field takes NAME=VALUE, such as --field "Area=Depot floor".',
      });
  });
});

describe('comment edit', () => {
  const editing = (visibility?: 'public') => {
    const calls: [string, Record<string, unknown>][] = [];
    const wilco: Wilco = {
      instructions: '',
      close: async () => undefined,
      call: async (tool, args = {}) => {
        calls.push([tool, args]);
        const structured =
          tool === 'get_comment'
            ? {
                comment: { ...comment, ...(visibility ? { visibility } : {}) },
                bodyNextCursor: null,
              }
            : ANSWERS[tool]?.(args);
        return { structured: structured as Record<string, unknown>, text: '' };
      },
    };
    return { calls, over: { wilco: async () => wilco } };
  };

  it('keeps @Name as words in a reply the customer sees, as the web does (a reply mentions nobody)', async () => {
    const { calls, over } = editing('public');
    await run(['comment', 'edit', 'c1', 'Thanks, @Tom R. fixed it'], over);
    expect(calls.map(([tool]) => tool)).toEqual(['get_comment', 'edit_comment']);
    expect(calls[1]?.[1]).toMatchObject({ body: 'Thanks, @Tom R. fixed it' });
  });

  it('turns @Name into a mention in an internal note', async () => {
    const { calls, over } = editing();
    await run(['comment', 'edit', 'c1', 'Thanks, @Tom R. fixed it'], over);
    expect(calls.at(-1)?.[1]).toMatchObject({
      body: `Thanks, [@Tom R.](mention:user/${person.id}) fixed it`,
    });
  });
});

describe('attachment add on a customer’s request', () => {
  const wilco = (written: unknown): Wilco => ({
    instructions: '',
    close: async () => undefined,
    call: async () => ({
      structured: { attachment: file, created: true, comment: written, hiddenFrom: 'Lena P.' },
      text: '',
    }),
  });

  it('says the comment is an internal note the customer does not see', async () => {
    const { result } = await run(
      ['attachment', 'add', 'DSP-47', small, '--to', 'comment', '--comment', 'Trace'],
      { wilco: async () => wilco(comment) },
    );
    expect(result.lines).toEqual([
      `Added ${file.name} to DSP-47 (id ${file.id}) in an internal note. Lena P. (the customer) does not see it.`,
    ]);
  });

  it('says the customer does not see a file under the description', async () => {
    const { result } = await run(['attachment', 'add', 'DSP-47', small], {
      wilco: async () => wilco(null),
    });
    expect(result.lines).toEqual([
      `Added ${file.name} to DSP-47 (id ${file.id}). Lena P. (the customer) does not see it.`,
    ]);
  });
});

describe('attachment add, for a file over 256 KB', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for an upload link, sends the file there, then puts it in the comment', async () => {
    const big = join(dir, 'big.bin');
    writeFileSync(big, Buffer.alloc(300 * 1024, 1));
    const sent: [string, RequestInit | undefined][] = [];
    vi.stubGlobal('fetch', async (url: URL, init?: RequestInit) => {
      sent.push([String(url), init]);
      return new Response('{}', { status: 201 });
    });
    const { calls } = await run([
      'attachment',
      'add',
      'DSP-12',
      big,
      '--to',
      'comment',
      '--comment',
      'Logs',
    ]);
    expect(calls.map(([tool]) => tool)).toEqual(['request_upload', 'add_comment']);
    expect(calls[0]?.[1]).toEqual({
      key: 'DSP-12',
      name: 'big.bin',
      size: 300 * 1024,
      to: 'comment',
    });
    expect(calls[1]?.[1]).toEqual({ key: 'DSP-12', body: 'Logs\n\n[big.bin](attachment:f2)' });
    expect(sent[0]?.[0]).toBe('https://wilco.example.com/api/v1/uploads/f2?sig=x');
    expect(sent[0]?.[1]?.method).toBe('PUT');
  });

  it('says the customer does not see it, and --json carries hiddenFrom, wherever the file goes', async () => {
    const big = join(dir, 'big3.bin');
    writeFileSync(big, Buffer.alloc(300 * 1024, 1));
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 201 }));
    const onRequest = (structured: Record<string, unknown>) => ({
      ...ANSWERS,
      request_upload: (args: Record<string, unknown>) => ({
        ...ANSWERS['request_upload']!(args),
        hiddenFrom: 'Lena P.',
      }),
      add_comment: () => ({ comment, created: true, hiddenFrom: 'Lena P.' }),
      ...structured,
    });
    const answering = (answers: typeof ANSWERS): Wilco => ({
      instructions: '',
      close: async () => undefined,
      call: async (tool, args = {}) => ({
        structured: answers[tool]?.(args) as Record<string, unknown>,
        text: '',
      }),
    });
    const filed = await run(['attachment', 'add', 'DSP-47', big], {
      wilco: async () => answering(onRequest({})),
    });
    expect(filed.result.lines).toEqual([
      'Added big3.bin to DSP-47 (id f2). Lena P. (the customer) does not see it.',
    ]);
    expect(filed.result.data).toMatchObject({ hiddenFrom: 'Lena P.' });
    const noted = await run(
      ['attachment', 'add', 'DSP-47', big, '--to', 'comment', '--comment', 'Logs'],
      { wilco: async () => answering(onRequest({})) },
    );
    expect(noted.result.lines).toEqual([
      'Added big3.bin to DSP-47 (id f2) in an internal note. Lena P. (the customer) does not see it.',
    ]);
    expect(noted.result.data).toMatchObject({ hiddenFrom: 'Lena P.' });
    const team = await run(['attachment', 'add', 'DSP-12', big]);
    expect(team.result.lines).toEqual(['Added big3.bin to DSP-12 (id f2).']);
    expect(team.result.data).toMatchObject({ hiddenFrom: null });
  });

  it('sends nothing to a link on another address', async () => {
    const big = join(dir, 'big2.bin');
    writeFileSync(big, Buffer.alloc(300 * 1024, 1));
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);
    await expect(
      run(['attachment', 'add', 'DSP-12', big], {
        login: async () => ({ url: 'https://other.example.com', token: 't' }),
      }),
    ).rejects.toThrow(
      'wilco answered a file link that is not on https://other.example.com. Nothing was sent.',
    );
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe('attachment get', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('saves the file under its own name, and never over one that is there without --clobber', async () => {
    vi.stubGlobal('fetch', async () => new Response('hello'));
    const out = join(dir, 'saved.txt');
    const { result } = await run(['attachment', 'get', 'f1', '--output', out]);
    expect(readFileSync(out, 'utf8')).toBe('hello');
    expect(result.lines).toEqual([`Saved trace.txt (5 B) as ${out}.`]);
    await expect(run(['attachment', 'get', 'f1', '--output', out])).rejects.toMatchObject({
      exitCode: USAGE,
      message: `${out} is already there. Add --clobber to write over it, or --output for another name.`,
    });
    await run(['attachment', 'get', 'f1', '--output', out, '--clobber']);
  });
});

describe('asking first', () => {
  it('refuses to delete or ship without --yes when nobody can answer', async () => {
    for (const argv of [
      ['issue', 'delete', 'DSP-12'],
      ['comment', 'delete', 'c1'],
      ['release', 'ship', 'DSP', '2.4', '--unfinished', 'out'],
    ])
      await expect(run(argv)).rejects.toMatchObject({ exitCode: USAGE });
  });

  it('deletes on a terminal when the key is typed back, and not otherwise', async () => {
    const typed = (answer: string) => ({ interactive: true, ask: async () => answer });
    expect((await run(['issue', 'delete', 'DSP-12'], typed('dsp-12'))).calls.at(-1)?.[0]).toBe(
      'delete_issue',
    );
    await expect(run(['issue', 'delete', 'DSP-12'], typed('no'))).rejects.toThrow(
      'Nothing was changed.',
    );
  });
});

describe('what the commands print', () => {
  it('For you’s headings in bold, Coming and Moved on what you follow among them', async () => {
    const headings = [
      'Needs you:',
      'Coming:',
      'In progress:',
      'Next:',
      'Waiting on someone else:',
      'Blocked:',
      'Done lately:',
      'Moved on what you follow:',
    ];
    const text = headings
      .flatMap((heading) => [heading, 'DSP-9 Gate: To do since Mon 21 Dec.', ''])
      .join('\n');
    const wilco: Wilco = {
      instructions: '',
      close: async () => undefined,
      call: async () => ({ structured: {}, text }),
    };
    const { result } = await run(['for-you'], {
      wilco: async () => wilco,
      style: { ...PLAIN, bold: (line) => `**${line}**` },
    });
    expect(result.lines.filter((line) => line.startsWith('**'))).toEqual(
      headings.map((heading) => `**${heading}**`),
    );
  });

  it('a release, its issues and notes', async () => {
    const { result } = await run(['release', 'view', 'DSP', 'next']);
    expect(result.lines).toEqual([
      '2.4, open, target 20 Dec, 40% done, 20% in progress',
      '',
      'KEY     STATUS  TITLE',
      'DSP-12  To do   Signature uploads',
      '',
      'The code suggests moves: wilco release suggestions DSP 2.4',
      '',
      'Customers waiting for it',
      '',
      'DSP-42, request 14 of Northwind Logistics: Lena P. hears it is solved at the',
      '  ship.',
      'Customers of requests you cannot see wait for it too.',
      '',
      'Notes',
      '',
      'Fixes',
      '- Uploads retry',
    ]);
  });

  it('a ship says who was told that their request is solved', async () => {
    const { result } = await run([
      'release',
      'ship',
      'DSP',
      '2.4',
      '--unfinished',
      'move',
      '--yes',
    ]);
    expect(result.lines).toEqual([
      'Shipped 2.4.',
      'DSP-12 moved to 2.5.',
      'Told that their request is solved: Lena P. (request 14 of Northwind Logistics,',
      '  DSP-42).',
    ]);
  });

  it('a project’s statuses, types, fields and sprints', async () => {
    const { result } = await run(['project', 'view', 'DSP']);
    expect(result.lines).toEqual([
      'DSP  Dispatch',
      '',
      'Statuses',
      '  To do  to do',
      '',
      'Types',
      '  Bug',
      '',
      'Fields',
      '  Customer  text',
      '  Hours     number',
      '  Areas     multi select: North',
      '  Urgent    checkbox',
      '',
      'Sprints',
      '  Sprint 2  running, 10 Dec to 23 Dec',
    ]);
  });

  it('a project with sprints off says so and lists no sprint', async () => {
    const schema = ANSWERS['get_project_schema']?.({}) ?? {};
    const { result } = await answering(
      'get_project_schema',
      () => ({ ...schema, usesSprints: false, sprints: [] }),
      () => run(['project', 'view', 'DSP']),
    );
    expect(result.lines.slice(-3)).toEqual(['  Urgent    checkbox', '', 'Sprints: off']);
  });

  it('a request’s own lines under the table, before the description', async () => {
    const said = [
      'Request 14 of Northwind Logistics, raised by Lena P. through support.',
      'Waits for the team since Lena P.’s message of 2026-12-21 07:50 UTC.',
      'Followed by request 12 (DSP-57) and request 13.',
    ];
    const { result } = await answering(
      'get_issue',
      () => ({ issue, descriptionNextCursor: null, attachments: [], request: { said } }),
      () => run(['issue', 'view', 'DSP-12']),
    );
    const at = result.lines.indexOf(said[0]!);
    expect(result.lines[at - 1]).toBe('');
    expect(result.lines.slice(at, at + 5)).toEqual([...said, '', 'First line.']);
    // A team issue has none.
    expect((await run(['issue', 'view', 'DSP-12'])).result.lines).not.toContain(said[0]);
  });

  it('the ideas in their groups', async () => {
    const { result } = await run(['idea', 'list']);
    expect(result.lines).toEqual([
      'Exploring',
      '  IDEA-3  Exploring  at risk  Tom R.  Night routes',
    ]);
  });
});

// A tool's answer changed for one test, then put back.
async function answering<T>(
  tool: string,
  answer: (args: Record<string, unknown>) => object,
  test: () => Promise<T>,
): Promise<T> {
  const before = ANSWERS[tool];
  ANSWERS[tool] = answer;
  try {
    return await test();
  } finally {
    if (before) ANSWERS[tool] = before;
  }
}

describe('attachment get, with a name or id that is a path', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['..', '../../x', 'x'],
    ['.', '/tmp/abs', 'abs'],
    ['', '', 'download'],
    ['/', '../..', 'download'],
    ['../../etc/passwd', 'f1', 'passwd'],
  ])('a file named %j with the id %j lands here as %s', async (name, id, saved) => {
    vi.stubGlobal('fetch', async () => new Response('hello'));
    const here = mkdtempSync(join(tmpdir(), 'wilco-cli-get-'));
    const was = process.cwd();
    process.chdir(here);
    try {
      const { result } = await answering(
        'get_attachment',
        () => ({ attachment: { ...file, name, id } }),
        () => run(['attachment', 'get', id]),
      );
      expect((result.data as { path: string }).path).toBe(saved);
      expect(readdirSync(here)).toEqual([saved]);
    } finally {
      process.chdir(was);
    }
  });
});

describe('attachment add to a long description', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads every part of the description before it adds the link', async () => {
    const first = `${'a'.repeat(9_998)}\n\n`;
    const rest = 'b'.repeat(500);
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 201 }));
    const big = join(dir, 'big3.bin');
    writeFileSync(big, Buffer.alloc(300 * 1024, 1));
    const { calls } = await answering(
      'get_issue',
      (args) =>
        args['descriptionCursor'] === undefined
          ? {
              issue: { ...issue, description: first },
              descriptionNextCursor: 'c2',
              attachments: [],
            }
          : {
              issue: { ...issue, description: rest },
              descriptionNextCursor: null,
              attachments: [],
            },
      () => run(['attachment', 'add', 'DSP-12', big, '--to', 'description']),
    );
    expect(calls.find(([tool]) => tool === 'update_issue')?.[1]).toEqual({
      key: 'DSP-12',
      version: 7,
      description: `${first}${rest}\n\n[big.bin](attachment:f2)`,
    });
  });
});

describe('file links that redirect', () => {
  // wilco's own address, answering every request with a 307 to another path of it.
  async function redirecting() {
    const hits: string[] = [];
    const server = createServer((req, res) => {
      hits.push(`${req.method} ${req.url}`);
      if (req.url?.startsWith('/moved')) return res.end('moved');
      res.writeHead(307, { Location: '/moved' }).end();
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return { url, hits, server, login: async () => ({ url, token: 't' }) };
  }

  it('sends no file on: a 307 to the upload is not followed', async () => {
    const at = await redirecting();
    const big = join(dir, 'big4.bin');
    writeFileSync(big, Buffer.alloc(300 * 1024, 1));
    try {
      await answering(
        'request_upload',
        () => ({ id: 'f2', url: '/api/v1/uploads/f2', markdown: '[big4.bin](attachment:f2)' }),
        () =>
          expect(run(['attachment', 'add', 'DSP-12', big], { login: at.login })).rejects.toThrow(
            'wilco did not take big4.bin (it answered with a redirect). Nothing was added.',
          ),
      );
      expect(at.hits).toEqual(['PUT /api/v1/uploads/f2']);
    } finally {
      at.server.close();
    }
  });

  it('saves nothing from a download that redirects', async () => {
    const at = await redirecting();
    const out = join(mkdtempSync(join(tmpdir(), 'wilco-cli-moved-')), 'x.txt');
    try {
      await answering(
        'get_attachment',
        () => ({ attachment: { ...file, download: { url: '/files/f1' } } }),
        () =>
          expect(
            run(['attachment', 'get', 'f1', '--output', out], { login: at.login }),
          ).rejects.toThrow('wilco did not send trace.txt (it answered with a redirect).'),
      );
      expect(existsSync(out)).toBe(false);
      expect(at.hits).toEqual(['GET /files/f1']);
    } finally {
      at.server.close();
    }
  });
});
