// What every command shares: what it is given, what it answers, and the checks and words of its arguments.
import { readFile } from 'node:fs/promises';
import type { Login } from './config.js';
import { usage } from './errors.js';
import type { Style } from './format.js';
import type { Keychain } from './keychain.js';
import type { Wilco } from './wilco.js';

export type Env = Record<string, string | undefined>;

// What a command is given: its options and arguments, the terminal, and the ways to reach wilco and the person.
export type Context = {
  values: Record<string, string | boolean | string[] | undefined>;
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

export type Option = {
  type: 'string' | 'boolean';
  help: string;
  value?: string;
  multiple?: true;
};
export type Command = {
  usage: string;
  about: string;
  options?: Record<string, Option>;
  args?: string[]; // the positionals it takes, in order; "?" marks one that may be left out, "..." the last, which takes one or more
  run(ctx: Context): Promise<Result>;
};

// The shapes the commands read from the tools' structured answers (packages/contracts/src/mcp.ts), as far as they read them.
export type Person = { id: string; name: string };
export type IssueRow = {
  key: string;
  title: string;
  status: { name: string; category: string };
  assignee: Person | null;
  updatedAt: string;
};
export type Issue = IssueRow & {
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
export type Comment = { author: Person; occurredAt: string; body: string; bodyCut: boolean };
export type Card = { key: string; title: string; assignee: string | null };
export type Column = { status: string; cards: Card[] };
export type Board = {
  scope: 'sprint' | 'open';
  sprint: { name: string; startDate: string; endDate: string } | null;
  columns: Column[];
  done: Column[];
  doneMore: boolean;
  nextCursor: string | null;
  archived: boolean;
};

// The headings of get_for_you's text.
export const FOR_YOU_HEADINGS = new Set([
  'Needs you:',
  'Coming:',
  'In progress:',
  'Next:',
  'Waiting on someone else:',
  'Blocked:',
  'Done lately:',
  'Moved on what you follow:',
]);
export const ISSUE_KEY = /^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$/;
export const PROJECT_KEY = /^[A-Z][A-Z0-9]{1,9}$/;
export const PRIORITIES = ['highest', 'high', 'medium', 'low', 'lowest'];

export const str = (ctx: Context, name: string) => {
  const value = ctx.values[name];
  return typeof value === 'string' ? value : undefined;
};

export function issueKey(value: string | undefined): string {
  const key = (value ?? '').trim().toUpperCase();
  if (!ISSUE_KEY.test(key)) throw usage(`"${value ?? ''}" is not an issue key, such as DSP-12.`);
  return key;
}

export function projectKey(value: string | undefined): string {
  const key = (value ?? '').trim().toUpperCase();
  if (!PROJECT_KEY.test(key)) throw usage(`"${value ?? ''}" is not a project key, such as DSP.`);
  return key;
}

export function priority(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const word = value.trim().toLowerCase();
  if (!PRIORITIES.includes(word)) throw usage(`The priority is one of ${PRIORITIES.join(', ')}.`);
  return word;
}

// "none" for nobody; any other value as the tools take it ("me", a whole name, an email).
// me and none in any case; anyone else as typed.
export const who = (value: string) =>
  ['me', 'none'].includes(value.trim().toLowerCase()) ? value.trim().toLowerCase() : value.trim();
export const assignee = (value: string | undefined) =>
  value === undefined ? undefined : who(value) === 'none' ? null : who(value);

// A full stop at the end, but not a second one after a name that has its own ("Tom R.").
export const sentence = (text: string) => text.replace(/\.?$/, '.');

export const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

// A comment of the team on a customer's request is an internal note (Customer Service design: no tool writes to the customer). wilco answers `hiddenFrom`, the customer who does not see it; null on a team issue, and an older wilco says nothing.
export const unseen = (structured: Record<string, unknown>): string | null =>
  typeof structured['hiddenFrom'] === 'string'
    ? `${structured['hiddenFrom']} (the customer) does not see it.`
    : null;

// The text of --body, of the file --body-file names (- for stdin), or of the editor when `edit` allows it and both ends are a terminal; undefined when none of them.
export async function bodyOf(ctx: Context, edit: boolean): Promise<string | undefined> {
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
export const pageOf = (url: string, key: string) =>
  `${url}/${ISSUE_KEY.test(key) ? 'issues' : 'projects'}/${key}`;

// Pages of search_issues until `limit` rows or the last page.
export async function search(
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
export const ownerOf = (instructions: string) =>
  /You work as (.+?), who owns this token/.exec(instructions)?.[1] ?? null;

export const fieldsHelp = {
  title: { type: 'string', help: 'The title', value: 'TEXT' },
  type: { type: 'string', help: 'A type of the project, such as Bug', value: 'NAME' },
  assignee: { type: 'string', help: 'me, a whole name, an email, or none', value: 'WHO' },
  priority: { type: 'string', help: PRIORITIES.join(', '), value: 'WORD' },
  body: { type: 'string', help: 'The description', value: 'TEXT' },
  'body-file': { type: 'string', help: 'The description from a file, - for stdin', value: 'FILE' },
} as const satisfies Record<string, Option>;

// Every value of an option given more than once (--label a --label b).
export const all = (ctx: Context, name: string): string[] => {
  const value = ctx.values[name];
  return Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
};

export const SIZES = ['XS', 'S', 'M', 'L', 'XL'];
export function size(value: string | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value.trim().toLowerCase() === 'none') return null;
  const word = value.trim().toUpperCase();
  if (!SIZES.includes(word)) throw usage(`The size is one of ${SIZES.join(', ')}, or none.`);
  return word;
}

// A day (2026-12-01) as the start of that day in UTC, or a whole time as given: what the search tools compare with.
export function since(value: string | undefined, option: string): string | undefined {
  if (value === undefined) return undefined;
  const typed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(typed)) return `${typed}T00:00:00Z`;
  if (!Number.isNaN(Date.parse(typed)) && /^\d{4}-\d{2}-\d{2}T/.test(typed)) return typed;
  throw usage(`--${option} takes a day, such as 2026-12-01.`);
}

// The custom values of --field NAME=VALUE, typed as the project's schema says each field takes them: a number, true or false, a list split at commas, or text; an empty value clears. Unknown names go to wilco as typed, so its refusal names the fields there are.
export async function customFields(
  wilco: Wilco,
  project: string,
  given: string[],
): Promise<Record<string, unknown> | undefined> {
  if (given.length === 0) return undefined;
  const { structured } = await wilco.call('get_project_schema', { project });
  const kinds = new Map(
    ((structured['fields'] ?? []) as { name: string; type: string }[]).map((field) => [
      field.name.toLowerCase(),
      field.type,
    ]),
  );
  return Object.fromEntries(
    given.map((pair) => {
      const at = pair.indexOf('=');
      if (at < 1) throw usage(`--field takes NAME=VALUE, such as --field "Customer=Oakline".`);
      const name = pair.slice(0, at).trim();
      const value = pair.slice(at + 1).trim();
      if (value === '') return [name, null];
      const kind = kinds.get(name.toLowerCase());
      if (kind === 'number' && !Number.isNaN(Number(value))) return [name, Number(value)];
      if (kind === 'checkbox' && /^(true|false)$/i.test(value))
        return [name, value.toLowerCase() === 'true'];
      if (kind === 'multi_select') return [name, value.split(',').map((each) => each.trim())];
      return [name, value];
    }),
  );
}

// Asks before something that cannot be undone from here: --yes, or typing the thing's name on a terminal; a script must give --yes.
export async function confirm(ctx: Context, what: string, name: string): Promise<void> {
  if (ctx.values['yes'] === true) return;
  if (!ctx.interactive) throw usage(`Add --yes to ${what} without a question.`);
  const typed = (await ctx.ask(`Type ${name} to ${what}: `)).trim();
  if (typed.toUpperCase() !== name.toUpperCase()) throw usage('Nothing was changed.');
}
export const yes: Option = { type: 'boolean', help: 'Do it without asking' };

// The keys of a command that takes several, checked.
export const keysOf = (values: string[]) => values.map((each) => issueKey(each));
