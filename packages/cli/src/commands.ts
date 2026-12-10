import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  type Login,
  baseUrl,
  configPath,
  forgetClient,
  readConfig,
  removeHost,
  saveLogin,
  switchHost,
} from './config.js';
import type { Keychain } from './keychain.js';
import { browserSignIn } from './oauth.js';
import { CliError, REFUSED, usage } from './errors.js';
import {
  type Style,
  dayOf,
  lastChange,
  localTimes,
  paragraphs,
  plainText,
  table,
  wrap,
} from './format.js';
import type { Wilco } from './wilco.js';

type Env = Record<string, string | undefined>;

// What a command is given: its options and arguments, the terminal, and the ways to reach wilco and the person.
export type Context = {
  values: Record<string, string | boolean | undefined>;
  args: string[];
  width: number; // the terminal's columns, Infinity in a pipe
  style: Style;
  env: Env;
  now: Date;
  version: string;
  interactive: boolean; // both ends are a terminal: an editor or a prompt may open
  stdinIsTTY: boolean;
  login(): Promise<Login>;
  wilco(login?: Login): Promise<Wilco>;
  readStdin(): Promise<string>;
  ask(question: string, hidden?: boolean): Promise<string>;
  editor(): Promise<string>;
  openBrowser(url: string): void;
  keychain: Keychain | null; // the system's, where there is one
  say(text: string): void; // a line on stderr, for what is not the answer (where to sign in, what it waits for)
};

// What a command prints: its lines, and for --json the tool's structured answer.
export type Result = { lines: string[]; data?: unknown };

type Option = { type: 'string' | 'boolean'; help: string; value?: string };
type Command = {
  usage: string;
  about: string;
  options?: Record<string, Option>;
  args?: string[]; // the positionals it takes, in order; "?" marks one that may be left out
  run(ctx: Context): Promise<Result>;
};

// The shapes the commands read from the tools' structured answers (packages/contracts/src/mcp.ts), as far as they read them.
type Person = { id: string; name: string };
type IssueRow = {
  key: string;
  title: string;
  status: { name: string; category: string };
  assignee: Person | null;
  updatedAt: string;
};
type Issue = IssueRow & {
  type: { name: string };
  resolution: string | null;
  reporter: Person;
  priority: string;
  labels: string[];
  size: string | null;
  parent: { key: string; title: string } | null;
  sprint?: { name: string } | null;
  version: number;
  description: string;
  transitions: { name: string }[];
  customValues: Record<string, string>;
};
type Comment = { author: Person; occurredAt: string; body: string; bodyCut: boolean };
type Card = { key: string; title: string; assignee: string | null };
type Column = { status: string; cards: Card[] };
type Board = {
  scope: 'sprint' | 'open';
  sprint: { name: string; startDate: string; endDate: string } | null;
  columns: Column[];
  done: Column[];
  doneMore: boolean;
  nextCursor: string | null;
  archived: boolean;
};

// The headings of get_for_you's text.
const FOR_YOU_HEADINGS = new Set(['Needs you:', 'On what you follow:']);
const ISSUE_KEY = /^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$/;
const PROJECT_KEY = /^[A-Z][A-Z0-9]{1,9}$/;
const PRIORITIES = ['highest', 'high', 'medium', 'low', 'lowest'];

const str = (ctx: Context, name: string) => {
  const value = ctx.values[name];
  return typeof value === 'string' ? value : undefined;
};

function issueKey(value: string | undefined): string {
  const key = (value ?? '').trim().toUpperCase();
  if (!ISSUE_KEY.test(key)) throw usage(`"${value ?? ''}" is not an issue key, such as DSP-12.`);
  return key;
}

function projectKey(value: string | undefined): string {
  const key = (value ?? '').trim().toUpperCase();
  if (!PROJECT_KEY.test(key)) throw usage(`"${value ?? ''}" is not a project key, such as DSP.`);
  return key;
}

function priority(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const word = value.trim().toLowerCase();
  if (!PRIORITIES.includes(word)) throw usage(`The priority is one of ${PRIORITIES.join(', ')}.`);
  return word;
}

// "none" for nobody; any other value as the tools take it ("me", a whole name, an email).
// me and none in any case; anyone else as typed.
const who = (value: string) =>
  ['me', 'none'].includes(value.trim().toLowerCase()) ? value.trim().toLowerCase() : value.trim();
const assignee = (value: string | undefined) =>
  value === undefined ? undefined : who(value) === 'none' ? null : who(value);

// A full stop at the end, but not a second one after a name that has its own ("Tom R.").
const sentence = (text: string) => text.replace(/\.?$/, '.');

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

// The text of --body, of the file --body-file names (- for stdin), or of the editor when `edit` allows it and both ends are a terminal; undefined when none of them.
async function bodyOf(ctx: Context, edit: boolean): Promise<string | undefined> {
  const body = str(ctx, 'body');
  if (body !== undefined) return body;
  const file = str(ctx, 'body-file');
  if (file === '-') return ctx.readStdin();
  if (file !== undefined)
    return readFile(file, 'utf8').catch(() => {
      throw usage(`Cannot read ${file}.`);
    });
  return edit && ctx.interactive ? ctx.editor() : undefined;
}

// The issue's page, or a project's.
const pageOf = (url: string, key: string) =>
  `${url}/${ISSUE_KEY.test(key) ? 'issues' : 'projects'}/${key}`;

// Pages of search_issues until `limit` rows or the last page.
async function search(
  wilco: Wilco,
  filter: Record<string, unknown>,
  limit: number,
): Promise<IssueRow[]> {
  const rows: IssueRow[] = [];
  let cursor: string | undefined;
  do {
    const { structured } = await wilco.call('search_issues', { ...filter, cursor });
    rows.push(...(structured['issues'] as IssueRow[]));
    cursor = (structured['nextCursor'] as string | null) ?? undefined;
  } while (cursor !== undefined && rows.length < limit);
  return rows.slice(0, limit);
}

// The words for the first sentence of what /mcp tells a client: "You work as Anna K., who owns this token".
const ownerOf = (instructions: string) =>
  /You work as (.+?), who owns this token/.exec(instructions)?.[1] ?? null;

const fieldsHelp = {
  title: { type: 'string', help: 'The title', value: 'TEXT' },
  type: { type: 'string', help: 'A type of the project, such as Bug', value: 'NAME' },
  assignee: { type: 'string', help: 'me, a whole name, an email, or none', value: 'WHO' },
  priority: { type: 'string', help: PRIORITIES.join(', '), value: 'WORD' },
  body: { type: 'string', help: 'The description', value: 'TEXT' },
  'body-file': { type: 'string', help: 'The description from a file, - for stdin', value: 'FILE' },
} as const satisfies Record<string, Option>;

export const COMMANDS: Record<string, Command> = {
  login: {
    usage: 'wilco login [--url ADDRESS] [--with-token] [--web] [--no-browser] [--insecure]',
    about: 'Sign in through the browser, or with a token',
    options: {
      url: { type: 'string', help: "Your wilco's address", value: 'ADDRESS' },
      'with-token': {
        type: 'boolean',
        help: 'Read a personal token from stdin (or ask for it) instead of the browser',
      },
      web: {
        type: 'boolean',
        help: 'Sign in through the browser even when stdin is not a terminal',
      },
      'no-browser': {
        type: 'boolean',
        help: 'Print the address to open instead of opening the browser',
      },
      'insecure-storage': {
        type: 'boolean',
        help: 'Keep the token in the config file (0600) even where a system keychain is',
      },
      insecure: {
        type: 'boolean',
        help: 'Take an http:// address of another computer (the token crosses the network unencrypted)',
      },
    },
    async run(ctx) {
      const typed = str(ctx, 'url') ?? ctx.env['WILCO_URL'];
      if (typed === undefined && !ctx.stdinIsTTY)
        throw usage('Give the address with --url when wilco login cannot ask for it.');
      // A token piped in with no flag is yesterday's way (wilco login --url X < token.txt), and still works.
      const withToken =
        ctx.values['with-token'] === true || (!ctx.stdinIsTTY && ctx.values['web'] !== true);
      const insecure = ctx.values['insecure'] === true || ctx.env['WILCO_ALLOW_HTTP'] === '1';
      const url = baseUrl(typed ?? (await ctx.ask("wilco's address: ")), insecure);
      let login: Login;
      if (withToken) {
        const token = (
          ctx.stdinIsTTY
            ? await ctx.ask(`Token (create one under "Connect your assistant" in wilco): `, true)
            : await ctx.readStdin()
        ).trim();
        if (token === '') throw usage('No token was given.');
        // Kept with an http:// address only: later runs take it without --insecure.
        login = { url, token, ...(insecure && url.startsWith('http:') ? { insecure: true } : {}) };
      } else {
        // The client id of the last sign-in to this address, so wilco replaces that connection instead of adding one.
        const kept = (await readConfig(ctx.env).catch(() => null))?.hosts[url]?.clientId;
        const granted = await browserSignIn({
          url,
          ...(kept ? { clientId: kept } : {}),
          ...(ctx.values['no-browser'] === true ? {} : { open: ctx.openBrowser }),
          say: ctx.say,
        }).catch(async (error: unknown) => {
          // No answer at all may mean wilco no longer knows the kept client (its page then says the link is not valid): the next sign-in registers anew.
          if (kept && error instanceof CliError && error.code === 'timeout')
            await forgetClient(url, ctx.env);
          throw error;
        });
        login = {
          url,
          token: granted.token,
          auth: 'browser',
          clientId: granted.clientId,
          scope: granted.scope,
          ...(granted.expiresAt ? { expiresAt: granted.expiresAt } : {}),
        };
      }
      const wilco = await ctx.wilco(login);
      await wilco.call('list_projects');
      const owner = ownerOf(wilco.instructions);
      const kept = await saveLogin(
        {
          ...login,
          ...(owner ? { user: owner } : {}),
          scope:
            login.scope ??
            (/This token only reads/.test(wilco.instructions) ? 'issues:read' : 'issues:write'),
        },
        ctx.env,
        ctx.keychain,
        ctx.values['insecure-storage'] !== true,
      );
      return {
        data: {
          url,
          name: owner,
          config: kept.path,
          storage: kept.keychain === null ? 'file' : 'keychain',
          expiresAt: login.expiresAt ?? null,
        },
        lines: [
          sentence(`Signed in to ${url}${owner ? ` as ${owner}` : ''}`),
          ...(login.expiresAt
            ? [`The sign-in lasts until ${dayOf(login.expiresAt.slice(0, 10), ctx.now)}.`]
            : []),
          kept.keychain !== null
            ? `The token is kept in ${kept.keychain}.`
            : `${kept.refused === undefined ? 'The token' : `${capital(ctx.keychain?.name ?? '')} did not take the token (${kept.refused}), so it`} is kept in ${kept.path}, readable by you only.`,
        ],
      };
    },
  },

  logout: {
    usage: 'wilco logout [--url ADDRESS]',
    about: 'Forget the token of the active address, or of --url',
    async run(ctx) {
      const { removed, active } = await removeHost(str(ctx, 'url'), ctx.env, ctx.keychain);
      return {
        data: { removed, active },
        lines:
          removed === null
            ? [
                str(ctx, 'url') === undefined
                  ? 'You were not signed in on this computer.'
                  : `You were not signed in to ${baseUrl(str(ctx, 'url') ?? '', true)}.`,
              ]
            : [
                `Signed out of ${removed}.`,
                'The token itself works until you revoke it under "Connect your assistant" in wilco.',
                ...(active ? [`Commands now go to ${active}.`] : []),
              ],
      };
    },
  },

  'auth status': {
    usage: 'wilco auth status',
    about: 'The addresses you are signed in to, and how',
    async run(ctx) {
      const { active, hosts } = await readConfig(ctx.env);
      const path = configPath(ctx.env);
      const list = Object.entries(hosts).map(([url, host]) => ({
        url,
        active: url === active,
        user: host.user ?? null,
        auth: host.auth,
        scope: host.scope ?? null,
        expiresAt: host.expiresAt ?? null,
        storage: host.keychain ? 'keychain' : 'file',
      }));
      const lines = list.flatMap((host) => [
        ctx.style.bold(`${host.url}${host.active ? ' (active)' : ''}`),
        `  ${host.user ? `Signed in as ${host.user}` : 'Signed in'} ${host.auth === 'browser' ? 'through the browser' : 'with a pasted token'}.`,
        `  The token ${host.scope === 'issues:read' ? 'only reads issues' : 'reads and changes issues'}${
          host.expiresAt
            ? Date.parse(host.expiresAt) <= ctx.now.getTime()
              ? `; it ended on ${dayOf(host.expiresAt.slice(0, 10), ctx.now)}: run wilco login --url ${host.url} again`
              : `, until ${dayOf(host.expiresAt.slice(0, 10), ctx.now)}`
            : ''
        }.`,
        `  It is kept in ${host.storage === 'keychain' ? (ctx.keychain?.name ?? 'a system keychain') : path}.`,
        '',
      ]);
      const env = ctx.env['WILCO_TOKEN']
        ? [
            `WILCO_TOKEN is set: commands send it to ${ctx.env['WILCO_URL'] ? baseUrl(ctx.env['WILCO_URL'], true) : (active ?? 'the address WILCO_URL names')} instead.`,
          ]
        : [];
      return {
        data: { hosts: list },
        lines:
          list.length === 0
            ? ['You are not signed in. Run wilco login.', ...env]
            : [...lines.slice(0, -1), ...(env.length ? ['', ...env] : [])],
      };
    },
  },

  'auth switch': {
    usage: 'wilco auth switch ADDRESS',
    about: 'Send commands to another address you are signed in to',
    args: ['ADDRESS'],
    async run(ctx) {
      const [url, host] = await switchHost(ctx.args[0] ?? '', ctx.env);
      return {
        data: { active: url },
        lines: [sentence(`Commands now go to ${url}${host.user ? `, as ${host.user}` : ''}`)],
      };
    },
  },

  whoami: {
    usage: 'wilco whoami',
    about: 'Who you work as, and where',
    async run(ctx) {
      const login = await ctx.login();
      const { instructions } = await ctx.wilco(login);
      const owner = ownerOf(instructions);
      const reach = /^It reaches .*$/m.exec(instructions)?.[0];
      return {
        data: { url: login.url, name: owner, instructions },
        lines: [
          `${owner ?? 'Signed in'} on ${login.url}`,
          ...(instructions === ''
            ? []
            : [
                /This token only reads/.test(instructions)
                  ? 'This token only reads issues.'
                  : 'This token reads and changes issues.',
              ]),
          ...(reach ? wrap(reach, ctx.width) : []),
        ],
      };
    },
  },

  projects: {
    usage: 'wilco projects',
    about: 'List your projects',
    async run(ctx) {
      const { structured } = await (await ctx.wilco()).call('list_projects');
      const projects = structured['projects'] as { key: string; name: string }[];
      return {
        data: structured,
        lines:
          projects.length === 0
            ? ['You see no projects yet.']
            : table([['KEY', 'NAME'], ...projects.map((p) => [p.key, p.name])], ctx.width, {
                header: true,
                style: ctx.style,
              }),
      };
    },
  },

  issues: {
    usage: 'wilco issues [--project KEY] [--status NAME] [--assignee WHO] [--all] [--limit N]',
    about: 'List issues: by default the open ones assigned to you',
    options: {
      project: { type: 'string', help: 'Only this project', value: 'KEY' },
      status: { type: 'string', help: 'Only this status, such as "In progress"', value: 'NAME' },
      assignee: {
        type: 'string',
        help: 'me (the default), a whole name, an email, none, or anyone',
        value: 'WHO',
      },
      all: { type: 'boolean', help: 'Done issues too, and anyone’s' },
      limit: { type: 'string', help: 'At most this many (25)', value: 'N' },
    },
    async run(ctx) {
      const limit = Number(str(ctx, 'limit') ?? '25');
      if (!Number.isInteger(limit) || limit < 1) throw usage('--limit takes a whole number.');
      const all = ctx.values['all'] === true;
      const person = who(str(ctx, 'assignee') ?? (all ? 'anyone' : 'me'));
      const project = str(ctx, 'project');
      const status = str(ctx, 'status');
      const filter = {
        project: project === undefined ? undefined : projectKey(project),
        status,
        assignee: person.toLowerCase() === 'anyone' ? undefined : person,
      };
      const wilco = await ctx.wilco();
      // Open is to do or in progress: search_issues takes one category, so two searches, newest change first.
      // ponytail: two searches of up to `limit` each, merged; a search with several categories if the tool ever takes them.
      const open = !all && status === undefined;
      const rows = open
        ? (
            await Promise.all(
              ['todo', 'in_progress'].map((category) =>
                search(wilco, { ...filter, category }, limit),
              ),
            )
          )
            .flat()
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            .slice(0, limit)
        : await search(wilco, filter, limit);
      const mine = open && filter.assignee === 'me' && project === undefined;
      // Only my own issues: the assignee column would say me on every row, and its room goes to the title.
      const assigneeColumn = filter.assignee === 'me' ? [] : ['ASSIGNEE'];
      return {
        data: { issues: rows },
        lines:
          rows.length === 0
            ? [mine ? 'No open issues are assigned to you.' : 'No issues match.']
            : table(
                [
                  ['KEY', 'STATUS', ...assigneeColumn, 'UPDATED', 'TITLE'],
                  ...rows.map((row) => [
                    row.key,
                    row.status.name,
                    ...(assigneeColumn.length === 0 ? [] : [row.assignee?.name ?? '-']),
                    lastChange(new Date(row.updatedAt), ctx.now),
                    row.title,
                  ]),
                ],
                ctx.width,
                { header: true, style: ctx.style },
              ),
      };
    },
  },

  issue: {
    usage: 'wilco issue KEY [--history]',
    about: 'Read an issue and its latest comments',
    args: ['KEY'],
    options: { history: { type: 'boolean', help: 'What changed on it, newest first' } },
    async run(ctx) {
      const key = issueKey(ctx.args[0]);
      const wilco = await ctx.wilco();
      if (ctx.values['history'] === true) {
        const { structured, text } = await wilco.call('get_issue_history', { key });
        return {
          data: structured,
          // The tool's lines are "<when>  <who>: <what>": the when as a column of its own.
          lines: table(
            localTimes(text, ctx.now)
              .split('\n')
              .filter((line) => !line.startsWith('More: call again'))
              .map((line) => {
                const at = line.indexOf('  ');
                return at < 0 ? ['', line] : [line.slice(0, at), line.slice(at + 2)];
              }),
            ctx.width,
          ),
        };
      }
      const read = await wilco.call('get_issue', { key });
      const issue = read.structured['issue'] as Issue;
      const page = (await wilco.call('list_comments', { key })).structured;
      const comments = page['comments'] as Comment[];
      const url = (await ctx.login()).url;
      const rows: [string, string | null][] = [
        ['Type', issue.type.name],
        [
          'Status',
          issue.resolution ? `${issue.status.name}, ${issue.resolution}` : issue.status.name,
        ],
        ['Assignee', issue.assignee?.name ?? 'Nobody'],
        ['Priority', capital(issue.priority)],
        ['Epic', issue.parent ? `${issue.parent.key} ${issue.parent.title}` : null],
        ['Sprint', issue.sprint?.name ?? null],
        ['Size', issue.size],
        ['Labels', issue.labels.join(', ') || null],
        // A date field's value is a day ("2026-12-12"): as the app writes one.
        ...Object.entries(issue.customValues).map(([name, value]): [string, string] => [
          name,
          /^\d{4}-\d{2}-\d{2}$/.test(value) ? dayOf(value, ctx.now) : value,
        ]),
        ['Reporter', issue.reporter.name],
        ['Updated', lastChange(new Date(issue.updatedAt), ctx.now)],
        ['Can move to', issue.transitions.map((t) => t.name).join(', ') || null],
      ];
      const description = plainText(issue.description);
      const latest = comments.slice(0, 3).reverse();
      return {
        data: read.structured,
        lines: [
          ...wrap(`${issue.key}  ${issue.title}`, ctx.width, issue.key.length + 2).map(
            ctx.style.bold,
          ),
          '',
          ...table(
            rows.flatMap(([label, value]) => (value === null ? [] : [[label, value]])),
            ctx.width,
          ),
          ...(description === '' ? [] : ['', ...paragraphs(description, ctx.width)]),
          ...(read.structured['descriptionNextCursor']
            ? ['', `The description goes on in the app: ${pageOf(url, key)}`]
            : []),
          ...(latest.length === 0
            ? []
            : [
                '',
                ctx.style.bold('Latest comments'),
                ...(comments.length > 3 || page['nextCursor']
                  ? [ctx.style.dim(`Older ones are in the app: ${pageOf(url, key)}`)]
                  : []),
                ...latest.flatMap((comment) => [
                  '',
                  `${ctx.style.bold(comment.author.name)}, ${lastChange(new Date(comment.occurredAt), ctx.now)}`,
                  ...paragraphs(plainText(comment.body), ctx.width, 2),
                  ...(comment.bodyCut ? ['  (The rest is in the app.)'] : []),
                ]),
              ]),
        ],
      };
    },
  },

  create: {
    usage:
      'wilco create --project KEY --title TEXT [--type NAME] [--assignee WHO] [--priority WORD] [--parent KEY] [--body TEXT | --body-file FILE]',
    about: 'Create an issue',
    options: {
      project: { type: 'string', help: 'The project', value: 'KEY' },
      ...fieldsHelp,
      parent: { type: 'string', help: 'The epic it belongs to', value: 'KEY' },
    },
    async run(ctx) {
      const project = str(ctx, 'project');
      const title = str(ctx, 'title');
      if (project === undefined || title === undefined)
        throw usage('wilco create needs --project and --title.');
      const parent = str(ctx, 'parent');
      // Everything that can be refused before the editor opens is: no text is written for nothing.
      const fields = {
        project: projectKey(project),
        title,
        type: str(ctx, 'type'),
        assignee: assignee(str(ctx, 'assignee')),
        priority: priority(str(ctx, 'priority')),
        parent: parent === undefined ? undefined : issueKey(parent),
      };
      const wilco = await ctx.wilco();
      const description = await bodyOf(ctx, true);
      const { structured } = await wilco.call('create_issue', {
        ...fields,
        description: description === '' ? undefined : description,
      });
      const issue = structured['issue'] as Issue;
      return {
        data: structured,
        lines: [`Created ${issue.key}: ${issue.title}`, pageOf((await ctx.login()).url, issue.key)],
      };
    },
  },

  edit: {
    usage:
      'wilco edit KEY [--title TEXT] [--type NAME] [--assignee WHO] [--priority WORD] [--body TEXT | --body-file FILE]',
    about: 'Change an issue',
    args: ['KEY'],
    options: fieldsHelp,
    async run(ctx) {
      const key = issueKey(ctx.args[0]);
      const changes: Record<string, unknown> = {
        title: str(ctx, 'title'),
        type: str(ctx, 'type'),
        assignee: assignee(str(ctx, 'assignee')),
        priority: priority(str(ctx, 'priority')),
        description: await bodyOf(ctx, false),
      };
      const sent = Object.keys(changes).filter((field) => changes[field] !== undefined);
      if (sent.length === 0)
        throw usage(
          'Say what to change: --title, --type, --assignee, --priority, --body or --body-file.',
        );
      const wilco = await ctx.wilco();
      const before = (await wilco.call('get_issue', { key })).structured['issue'] as Issue;
      const { structured } = await wilco.call('update_issue', {
        key,
        version: before.version,
        ...changes,
      });
      const after = structured['issue'] as Issue;
      return {
        data: structured,
        lines: [
          after.version === before.version
            ? `Nothing to change on ${key}.`
            : `Updated ${key}: ${sent.join(', ')}.`,
        ],
      };
    },
  },

  move: {
    usage: 'wilco move KEY STATUS [--resolution NAME] [--note TEXT]',
    about: 'Move an issue to another status',
    args: ['KEY', 'STATUS'],
    options: {
      resolution: {
        type: 'string',
        help: 'For a status that needs one, such as Done',
        value: 'NAME',
      },
      note: { type: 'string', help: 'A note kept in the history', value: 'TEXT' },
    },
    async run(ctx) {
      const key = issueKey(ctx.args[0]);
      const to = (ctx.args[1] ?? '').trim();
      const wilco = await ctx.wilco();
      const before = (await wilco.call('get_issue', { key })).structured['issue'] as Issue;
      const moved = await wilco
        .call('transition_issue', {
          key,
          version: before.version,
          to,
          resolution: str(ctx, 'resolution'),
          note: str(ctx, 'note'),
        })
        .catch((error: unknown) => {
          // Already there: what was asked for is so.
          if (error instanceof CliError && error.code === 'same_status')
            return { structured: { issue: before }, text: '' };
          // The workflow's own refusal names no other status; say where it can go.
          if (error instanceof CliError && error.code === 'transition_not_allowed')
            throw new CliError(
              `${error.message.replace(/\.?$/, '.')} It can move to: ${before.transitions.map((t) => t.name).join(', ') || 'no other status'}.`,
              REFUSED,
              error.code,
            );
          throw error;
        });
      const after = moved.structured['issue'] as Issue;
      return {
        data: moved.structured,
        lines: [
          after.version === before.version
            ? `${key} is already in ${after.status.name}.`
            : `Moved ${key} from ${before.status.name} to ${after.status.name}.`,
        ],
      };
    },
  },

  start: {
    usage: 'wilco start KEY',
    about: 'Take an issue: assign it to you and start it',
    args: ['KEY'],
    async run(ctx) {
      const key = issueKey(ctx.args[0]);
      const { structured } = await (await ctx.wilco()).call('start_issue', { key });
      const issue = structured['issue'] as Issue;
      return {
        data: structured,
        lines: [
          sentence(
            `Started ${key}: ${issue.status.name}, assigned to ${issue.assignee?.name ?? 'you'}`,
          ),
        ],
      };
    },
  },

  comment: {
    usage: 'wilco comment KEY [TEXT] [--body-file FILE]',
    about: 'Comment on an issue (TEXT, a file, stdin or your editor)',
    args: ['KEY', 'TEXT?'],
    options: { 'body-file': fieldsHelp['body-file'] },
    async run(ctx) {
      const key = issueKey(ctx.args[0]);
      const file = str(ctx, 'body-file');
      const body = (
        ctx.args[1] ??
        (file !== undefined
          ? await bodyOf(ctx, false)
          : ctx.stdinIsTTY
            ? ctx.interactive
              ? await ctx.editor()
              : ''
            : await ctx.readStdin())
      )?.trim();
      if (!body) throw usage('The comment is empty: nothing was sent.');
      const { structured } = await (await ctx.wilco()).call('add_comment', { key, body });
      return { data: structured, lines: [`Commented on ${key}.`] };
    },
  },

  open: {
    usage: 'wilco open KEY',
    about: 'Open an issue or a project in the browser',
    args: ['KEY'],
    async run(ctx) {
      const typed = (ctx.args[0] ?? '').trim().toUpperCase();
      const key = PROJECT_KEY.test(typed) ? typed : issueKey(typed);
      const url = pageOf((await ctx.login()).url, key);
      if (ctx.interactive) ctx.openBrowser(url);
      return { data: { url }, lines: [url] };
    },
  },

  board: {
    usage: 'wilco board PROJECT [--all]',
    about: "Show a project's board",
    args: ['PROJECT'],
    options: { all: { type: 'boolean', help: 'Every open issue, not only the running sprint' } },
    async run(ctx) {
      const project = projectKey(ctx.args[0]);
      const wilco = await ctx.wilco();
      const scope = ctx.values['all'] === true ? 'open' : undefined;
      // A long board comes in parts: the cards of each part join their status's column.
      // ponytail: every part is read; a --limit if boards of thousands of open cards turn up.
      const board = (await wilco.call('get_board', { project, scope })).structured as Board;
      for (let cursor = board.nextCursor; cursor !== null;) {
        const next = (await wilco.call('get_board', { project, scope, cursor }))
          .structured as Board;
        for (const column of next.columns)
          board.columns.find((each) => each.status === column.status)?.cards.push(...column.cards);
        cursor = next.nextCursor;
      }
      board.nextCursor = null;
      const rows = (columns: Column[]) =>
        columns.flatMap(({ status, cards }) =>
          cards.length === 0
            ? [[status, '', '', '']]
            : cards.map((card, i) => [
                i === 0 ? status : '',
                card.key,
                card.assignee ?? '-',
                card.title,
              ]),
        );
      const head = board.sprint
        ? `${board.sprint.name}, ${dayOf(board.sprint.startDate, ctx.now)} to ${dayOf(board.sprint.endDate, ctx.now)}`
        : board.scope === 'sprint'
          ? 'No sprint is running.'
          : 'Every open issue';
      return {
        data: board,
        lines: [
          ...(board.archived ? ['Archived: nothing on this board can be started or moved.'] : []),
          ctx.style.bold(head),
          '',
          ...table(
            [
              ['STATUS', 'KEY', 'ASSIGNEE', 'TITLE'],
              ...rows(board.columns),
              ...(board.done.length === 0 ? [] : [['', '', '', ''], ...rows(board.done)]),
            ],
            ctx.width,
            { header: true, style: ctx.style },
          ),
          ...(board.doneMore ? ['', 'More done issues are in the app.'] : []),
        ],
      };
    },
  },

  'for-you': {
    usage: 'wilco for-you',
    about: 'What needs you, and what moved on what you follow',
    async run(ctx) {
      const { structured, text } = await (await ctx.wilco()).call('get_for_you');
      return {
        data: structured,
        lines: localTimes(text, ctx.now)
          .split('\n')
          .flatMap((line) =>
            FOR_YOU_HEADINGS.has(line) ? [ctx.style.bold(line)] : wrap(line, ctx.width, 2),
          ),
      };
    },
  },
};

const GROUPS: [string, string[]][] = [
  ['Sign in', ['login', 'logout', 'whoami', 'auth status', 'auth switch']],
  ['Issues', ['issues', 'issue', 'create', 'edit', 'move', 'start', 'comment', 'open']],
  ['Projects', ['projects', 'board', 'for-you']],
];

// `wilco help`, or a command's own help.
export function helpText(name?: string): string {
  const command = name === undefined ? undefined : COMMANDS[name];
  if (command === undefined)
    return [
      'wilco: work on wilco issues from the terminal.',
      '',
      'Usage: wilco COMMAND [options]',
      ...GROUPS.flatMap(([group, names]) => [
        '',
        group,
        ...table(
          names.map((each) => [`  ${each}`, COMMANDS[each]?.about ?? '']),
          Number.POSITIVE_INFINITY,
        ),
      ]),
      '',
      'Every command takes --json for the raw answer of wilco, --url to pick one of the addresses you are signed in to, and --help for its options.',
      'WILCO_TOKEN, with WILCO_URL, is used instead of what wilco login keeps.',
    ].join('\n');
  const options = Object.entries({
    ...GLOBAL,
    ...command.options,
  });
  return [
    `${command.about}.`,
    '',
    `Usage: ${command.usage}`,
    '',
    'Options',
    ...table(
      options.map(([option, { help, value }]) => [
        `  --${option}${value ? ` ${value}` : ''}`,
        help,
      ]),
      Number.POSITIVE_INFINITY,
    ),
  ].join('\n');
}

// What every command takes.
const GLOBAL: Record<string, Option> = {
  url: { type: 'string', help: 'One of the addresses you are signed in to', value: 'ADDRESS' },
  json: { type: 'boolean', help: 'The raw answer of wilco, as JSON' },
};

export type Parsed =
  | { help: true; command?: string }
  | { help: false; version: true }
  | {
      help: false;
      version?: false;
      command: Command;
      values: Context['values'];
      args: string[];
    };

// The command line, read: help, the version, or a command with its options and arguments. A command used wrongly is a usage error that shows how to use it.
export function parse(argv: string[]): Parsed {
  const [first, ...after] = argv;
  if (first === undefined || first === 'help' || first === '--help' || first === '-h') {
    const asked = after.join(' ');
    return { help: true, ...(asked === '' ? {} : { command: asked }) };
  }
  if (first === '--version' || first === '-v') return { help: false, version: true };
  // A command of two words ("auth status") before one of one.
  const two = after[0] === undefined ? undefined : `${first} ${after[0]}`;
  const name = two !== undefined && COMMANDS[two] ? two : first;
  const rest = name === two ? after.slice(1) : after;
  const command = COMMANDS[name];
  if (command === undefined) {
    const subs = Object.keys(COMMANDS)
      .filter((each) => each.startsWith(`${first} `))
      .map((each) => each.slice(first.length + 1));
    throw usage(
      subs.length > 0
        ? `wilco ${first} takes one of: ${subs.join(', ')}. Run wilco help ${first} ${subs[0]} for one.`
        : `wilco has no command "${first}". Run wilco help to see them.`,
    );
  }
  let parsed;
  try {
    parsed = parseArgs({
      args: rest,
      allowPositionals: true,
      strict: true,
      options: {
        ...Object.fromEntries(
          Object.entries({ ...GLOBAL, ...command.options }).map(([option, { type }]) => [
            option,
            { type },
          ]),
        ),
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    const option = /'(-[^' ]+)/.exec(error instanceof Error ? error.message : '')?.[1];
    const code = (error as { code?: string }).code;
    throw usage(
      `${
        code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE' && option
          ? `${option} needs a value.`
          : option
            ? `wilco ${name} has no option ${option}.`
            : `wilco ${name} was not used right.`
      }\nUsage: ${command.usage}`,
    );
  }
  if (parsed.values.help === true) return { help: true, command: name };
  const wanted = command.args ?? [];
  const needed = wanted.filter((arg) => !arg.endsWith('?')).length;
  if (parsed.positionals.length < needed || parsed.positionals.length > wanted.length)
    throw usage(
      `wilco ${name} takes ${wanted.length === 0 ? 'no arguments' : wanted.map((arg) => arg.replace('?', ' (optional)')).join(' and ')}.\nUsage: ${command.usage}`,
    );
  return {
    help: false,
    command,
    values: parsed.values as Context['values'],
    args: parsed.positionals,
  };
}
