// The commands beyond everyday issue work: comments and files, links and epics, sprints and releases, ideas, projects, people and wilco's own help. Each is one MCP tool (or two, where the tool needs a version read first), mapped to its input schema (packages/contracts/src/mcp.ts) and printed from its structured answer.
import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import {
  type Command,
  type Comment,
  type Context,
  type Issue,
  type Option,
  type Person,
  bodyOf,
  capital,
  confirm,
  issueKey,
  keysOf,
  projectKey,
  sentence,
  str,
  unseen,
  yes,
} from './command.js';
import { CliError, usage } from './errors.js';
import { AS_TEXT, withMentions } from './mentions.js';
import { dayOf, lastChange, paragraphs, plainText, table, wrap } from './format.js';

// Shapes read from the structured answers, as far as they are read.
type Attachment = {
  id: string;
  name: string;
  size: number;
  uploader: Person;
  addedAt: string;
  download?: { url: string };
};
type Share = { done: number; inProgress: number } | null;
type ReleaseLine = {
  name: string;
  state: string;
  target: string | null;
  share: Share;
  shippedAt: string | null;
};
type Suggestion = {
  issue: { key: string; title: string };
  from: string;
  to: string;
  strength: string;
  answer: string | null;
};

// Inline up to this many bytes (MCP_INLINE_MAX_BYTES); a larger file goes through request_upload.
const INLINE_MAX = 256 * 1024;

const RELATIONS = [
  'blocks',
  'blocked-by',
  'duplicates',
  'duplicated-by',
  'relates',
  'delivers',
  'delivered-by',
];
const HEALTH = ['on-track', 'at-risk', 'off-track'];

// A word of a fixed list, in any case, with - or _ or a space between its words; as the tool takes it (with _).
function oneOf(value: string | undefined, words: string[], what: string): string {
  const typed = (value ?? '').trim().toLowerCase().replace(/[_ ]/g, '-');
  if (!words.includes(typed)) throw usage(`${capital(what)} is one of ${words.join(', ')}.`);
  return typed.replace(/-/g, '_');
}

const bytes = (size: number) =>
  size < 1024
    ? `${size} B`
    : size < 1024 * 1024
      ? `${Math.round(size / 1024)} KB`
      : `${(size / 1024 / 1024).toFixed(1)} MB`;

const share = (line: { share: Share }) =>
  line.share === null ? '' : `${line.share.done}% done, ${line.share.inProgress}% in progress`;

const listed = (keys: string[]) => keys.join(', ');

// The comment's text: the argument, --body-file (- for stdin), piped stdin, or the editor on a terminal.
async function textOf(ctx: Context, given: string | undefined): Promise<string> {
  const file = str(ctx, 'body-file');
  const text = (
    given ??
    (file !== undefined
      ? await bodyOf(ctx, false)
      : ctx.stdinIsTTY
        ? ctx.interactive
          ? await ctx.editor()
          : ''
        : await ctx.readStdin())
  )?.trim();
  if (!text) throw usage('The text is empty: nothing was sent.');
  return text;
}

// A link wilco answered for a file: it must be on the address signed in to, so nothing is sent elsewhere.
// A file's name as a name in this folder: its last part, no leading dots, so nothing wilco answers is a path.
const fileName = (name: string) => basename(name).replace(/^\.+/, '');

// A file link of wilco's, fetched without following a redirect: what is sent or saved stays on the signed-in address.
async function fileFetch(link: URL, init: RequestInit = {}): Promise<Response | 'redirect' | null> {
  return fetch(link, { ...init, redirect: 'error' }).catch(
    (error: { cause?: { message?: string } }) =>
      error.cause?.message === 'unexpected redirect' ? 'redirect' : null,
  );
}
const answered = (sent: Response | 'redirect' | null) =>
  sent === 'redirect'
    ? ' (it answered with a redirect)'
    : sent
      ? ` (it answered ${sent.status})`
      : '';

async function sameOrigin(ctx: Context, link: string): Promise<URL> {
  const { url } = await ctx.login();
  const at = new URL(link, url);
  if (at.origin !== new URL(url).origin)
    throw new CliError(`wilco answered a file link that is not on ${url}. Nothing was sent.`);
  return at;
}

const bodyFile: Option = {
  type: 'string',
  help: 'The text from a file, - for stdin',
  value: 'FILE',
};

export const GROUP_COMMANDS: Record<string, Command> = {
  'issue delete': {
    usage: 'wilco issue delete KEY [--yes]',
    about: 'Delete an issue',
    args: ['KEY'],
    options: { yes },
    async run(ctx) {
      const key = issueKey(ctx.args[0]);
      await confirm(ctx, 'delete it', key);
      const wilco = await ctx.wilco();
      const issue = (await wilco.call('get_issue', { key })).structured['issue'] as Issue;
      const { structured } = await wilco.call('delete_issue', { key, version: issue.version });
      return {
        data: structured,
        lines: [`Deleted ${key}: ${issue.title}`, 'A project Admin can restore it in the app.'],
      };
    },
  },

  'issue link': {
    usage: `wilco issue link KEY RELATION OTHER`,
    about: `Link two issues: RELATION is ${RELATIONS.join(', ')}`,
    args: ['KEY', 'RELATION', 'OTHER'],
    async run(ctx) {
      const key = issueKey(ctx.args[0]);
      const as = oneOf(ctx.args[1], RELATIONS, 'the relation');
      const other = issueKey(ctx.args[2]);
      const { structured } = await (await ctx.wilco()).call('link_issues', { key, as, other });
      return {
        data: structured,
        lines: [
          structured['created'] === false
            ? `${key} already ${as.replace(/_/g, ' ')} ${other}.`
            : `Linked: ${key} ${as.replace(/_/g, ' ')} ${other}.`,
        ],
      };
    },
  },

  'issue unlink': {
    usage: 'wilco issue unlink KEY OTHER',
    about: 'Remove the link between two issues',
    args: ['KEY', 'OTHER'],
    async run(ctx) {
      const key = issueKey(ctx.args[0]);
      const other = issueKey(ctx.args[1]);
      const { structured } = await (await ctx.wilco()).call('unlink_issues', { key, other });
      return {
        data: structured,
        lines: [
          structured['removed'] === true
            ? `Unlinked ${key} and ${other}.`
            : `${key} and ${other} were not linked.`,
        ],
      };
    },
  },

  'issue parent': {
    usage: 'wilco issue parent EPIC KEY...',
    about: 'Put issues into an epic, or take them out with none',
    args: ['EPIC', 'KEY...'],
    async run(ctx) {
      const [epic = '', ...rest] = ctx.args;
      const parent = epic.trim().toLowerCase() === 'none' ? null : issueKey(epic);
      const keys = keysOf(rest);
      const { structured } = await (await ctx.wilco()).call('set_parent', { keys, parent });
      return {
        data: structured,
        lines: [
          parent === null
            ? `${listed(keys)} ${keys.length === 1 ? 'is' : 'are'} in no epic now.`
            : `${listed(keys)} ${keys.length === 1 ? 'is' : 'are'} in the epic ${parent} now.`,
        ],
      };
    },
  },

  'comment view': {
    usage: 'wilco comment view ID',
    about: 'Read one comment by its id (wilco issue view KEY --comments --json shows the ids)',
    args: ['ID'],
    async run(ctx) {
      const wilco = await ctx.wilco();
      const { structured } = await wilco.call('get_comment', { id: ctx.args[0] });
      const comment = structured['comment'] as Comment & { issueKey: string; id: string };
      // A long comment comes in parts.
      let body = comment.body;
      for (let cursor = structured['bodyNextCursor'] as string | null; cursor !== null;) {
        const next = (await wilco.call('get_comment', { id: ctx.args[0], bodyCursor: cursor }))
          .structured;
        body += (next['comment'] as Comment).body;
        cursor = next['bodyNextCursor'] as string | null;
      }
      return {
        data: structured,
        lines: [
          `${ctx.style.bold(comment.author.name)} on ${comment.issueKey}, ${lastChange(new Date(comment.occurredAt), ctx.now)}`,
          '',
          ...paragraphs(plainText(body), ctx.width),
        ],
      };
    },
  },

  'comment edit': {
    usage: 'wilco comment edit ID [TEXT] [--body-file FILE] [--as-text]',
    about: 'Change the text of your comment',
    args: ['ID', 'TEXT?'],
    options: { 'body-file': bodyFile, 'as-text': AS_TEXT },
    async run(ctx) {
      const id = ctx.args[0] ?? '';
      const body = await textOf(ctx, ctx.args[1]);
      const wilco = await ctx.wilco();
      const before = (await wilco.call('get_comment', { id })).structured['comment'] as Comment & {
        version: number;
        issueKey: string;
        visibility?: string;
      };
      const { structured } = await wilco.call('edit_comment', {
        id,
        // A reply the customer sees mentions nobody (Customer Service design): its @ stays words, as in the web's reply box.
        body:
          before.visibility === 'public'
            ? body
            : await withMentions(ctx, wilco, before.issueKey.split('-')[0]!, body),
        version: before.version,
      });
      return { data: structured, lines: [`Changed your comment on ${before.issueKey}.`] };
    },
  },

  'comment delete': {
    usage: 'wilco comment delete ID [--yes]',
    about: 'Delete your comment',
    args: ['ID'],
    options: { yes },
    async run(ctx) {
      const id = ctx.args[0] ?? '';
      await confirm(ctx, 'delete the comment', 'delete');
      const { structured } = await (await ctx.wilco()).call('delete_comment', { id });
      return { data: structured, lines: ['Deleted the comment.'] };
    },
  },

  'attachment list': {
    usage: 'wilco attachment list KEY',
    about: "An issue's files, newest first",
    args: ['KEY'],
    async run(ctx) {
      const key = issueKey(ctx.args[0]);
      const { structured } = await (await ctx.wilco()).call('get_issue', { key });
      const files = (structured['attachments'] ?? []) as Attachment[];
      return {
        data: { attachments: files },
        lines:
          files.length === 0
            ? [`${key} has no files.`]
            : table(
                [
                  ['ID', 'SIZE', 'ADDED', 'BY', 'NAME'],
                  ...files.map((file) => [
                    file.id,
                    bytes(file.size),
                    lastChange(new Date(file.addedAt), ctx.now),
                    file.uploader.name,
                    file.name,
                  ]),
                ],
                ctx.width,
                { header: true, style: ctx.style },
              ),
      };
    },
  },

  'attachment add': {
    usage:
      'wilco attachment add KEY FILE [--name NAME] [--to issue|comment|description] [--comment TEXT]',
    about: 'Put a file from disk on an issue, a new comment or its description',
    args: ['KEY', 'FILE'],
    options: {
      name: {
        type: 'string',
        help: 'The name in wilco (the file’s own by default)',
        value: 'NAME',
      },
      to: {
        type: 'string',
        help: 'issue (the files under the description), comment or description',
        value: 'PLACE',
      },
      comment: {
        type: 'string',
        help: 'The text of the comment, with --to comment',
        value: 'TEXT',
      },
    },
    async run(ctx) {
      const key = issueKey(ctx.args[0]);
      const path = ctx.args[1] ?? '';
      const to = oneOf(str(ctx, 'to') ?? 'issue', ['issue', 'comment', 'description'], '--to');
      const comment = str(ctx, 'comment');
      if ((to === 'comment') !== (comment !== undefined))
        throw usage('--comment goes with --to comment, and --to comment needs it.');
      const name = str(ctx, 'name') ?? basename(path);
      const size = await stat(path).then(
        (found) => (found.isFile() ? found.size : -1),
        () => -1,
      );
      if (size < 0) throw usage(`Cannot read ${path}.`);
      if (size === 0) throw usage(`${path} is empty.`);
      const wilco = await ctx.wilco();
      if (size <= INLINE_MAX) {
        const content = (await readFile(path)).toString('base64');
        const { structured } = await wilco.call('add_attachment', {
          key,
          name,
          content,
          encoding: 'base64',
          to,
          comment,
        });
        const file = structured['attachment'] as Attachment;
        const note = unseen(structured);
        return {
          data: structured,
          lines: [
            note === null
              ? `Added ${file.name} to ${key} (id ${file.id}).`
              : to === 'comment'
                ? `Added ${file.name} to ${key} (id ${file.id}) in an internal note. ${note}`
                : `Added ${file.name} to ${key} (id ${file.id}). ${note}`,
          ],
        };
      }
      // Larger: a link that takes the file, sent here; then the comment or the description takes it.
      const { structured } = await wilco.call('request_upload', { key, name, size, to });
      const link = await sameOrigin(ctx, structured['url'] as string);
      const sent = await fileFetch(link, {
        method: 'PUT',
        body: await readFile(path),
        headers: { 'Content-Type': 'application/octet-stream' },
      });
      if (sent === null || sent === 'redirect' || !sent.ok)
        throw new CliError(`wilco did not take ${name}${answered(sent)}. Nothing was added.`);
      const markdown = structured['markdown'] as string;
      // Who does not see it: the comment's answer, else the link's (an older wilco's link names no one).
      const said =
        to === 'comment'
          ? (await wilco.call('add_comment', { key, body: `${comment ?? ''}\n\n${markdown}` }))
              .structured
          : structured;
      const note = unseen(said);
      if (to === 'description') {
        // The whole description, every part get_issue answers, so nothing past the first part is lost.
        const read = await wilco.call('get_issue', { key });
        const issue = read.structured['issue'] as Issue;
        let description = issue.description;
        for (let next = read.structured['descriptionNextCursor']; typeof next === 'string';) {
          const part = await wilco.call('get_issue', { key, descriptionCursor: next });
          description += (part.structured['issue'] as Issue).description;
          next = part.structured['descriptionNextCursor'];
        }
        await wilco.call('update_issue', {
          key,
          version: issue.version,
          description:
            description.trim() === '' ? markdown : `${description.trimEnd()}\n\n${markdown}`,
        });
      }
      const added = `Added ${name} to ${key} (id ${String(structured['id'])})`;
      return {
        data: { id: structured['id'], name, markdown, to, hiddenFrom: said['hiddenFrom'] ?? null },
        lines: [
          note === null
            ? `${added}.`
            : to === 'comment'
              ? `${added} in an internal note. ${note}`
              : `${added}. ${note}`,
        ],
      };
    },
  },

  'attachment get': {
    usage: 'wilco attachment get ID [--output PATH] [--clobber]',
    about: 'Download a file of an issue (wilco attachment list KEY names the ids)',
    args: ['ID'],
    options: {
      output: {
        type: 'string',
        help: 'Where to write it (its own name here by default)',
        value: 'PATH',
      },
      clobber: { type: 'boolean', help: 'Write over a file that is there' },
    },
    async run(ctx) {
      const { structured } = await (await ctx.wilco()).call('get_attachment', { id: ctx.args[0] });
      const file = structured['attachment'] as Attachment;
      if (file.download === undefined)
        throw new CliError(`wilco gives no download of ${file.name} to this token.`);
      const link = await sameOrigin(ctx, file.download.url);
      // Its own name, never a path: nothing from wilco (nor the id typed) writes outside this folder.
      const path =
        str(ctx, 'output') ?? (fileName(file.name) || fileName(ctx.args[0] ?? '') || 'download');
      const answer = await fileFetch(link);
      if (answer === null || answer === 'redirect' || !answer.ok)
        throw new CliError(`wilco did not send ${file.name}${answered(answer)}.`);
      await writeFile(path, Buffer.from(await answer.arrayBuffer()), {
        flag: ctx.values['clobber'] === true ? 'w' : 'wx',
      }).catch((error: NodeJS.ErrnoException) => {
        throw usage(
          error.code === 'EEXIST'
            ? `${path} is already there. Add --clobber to write over it, or --output for another name.`
            : `Cannot write ${path}.`,
        );
      });
      return {
        data: { ...structured, path },
        lines: [`Saved ${file.name} (${bytes(file.size)}) as ${path}.`],
      };
    },
  },

  'attachment delete': {
    usage: 'wilco attachment delete ID',
    about: 'Remove a file; it can be put back for a while',
    args: ['ID'],
    async run(ctx) {
      const id = ctx.args[0] ?? '';
      const { structured } = await (await ctx.wilco()).call('delete_attachment', { id });
      const until = new Date(structured['until'] as string);
      return {
        data: structured,
        lines: [
          `Removed ${String(structured['name'])}.`,
          `Until ${lastChange(until, ctx.now)} it can be put back: wilco attachment restore ${id} ${String(structured['removal'])}`,
        ],
      };
    },
  },

  'attachment restore': {
    usage: 'wilco attachment restore ID REMOVAL',
    about: 'Put back a file removed a moment ago',
    args: ['ID', 'REMOVAL'],
    async run(ctx) {
      const { structured } = await (
        await ctx.wilco()
      ).call('restore_attachment', {
        id: ctx.args[0],
        removal: ctx.args[1],
      });
      const file = structured['attachment'] as Attachment;
      return { data: structured, lines: [`Put back ${file.name}.`] };
    },
  },

  'sprint move': {
    usage: 'wilco sprint move SPRINT KEY... [--top | --bottom | --before KEY | --after KEY]',
    about: 'Move issues to a sprint (current, next, backlog or its name)',
    args: ['SPRINT', 'KEY...'],
    options: {
      top: { type: 'boolean', help: 'At the top of the sprint' },
      bottom: { type: 'boolean', help: 'At the bottom' },
      before: { type: 'string', help: 'Just before this issue', value: 'KEY' },
      after: { type: 'string', help: 'Just after this issue', value: 'KEY' },
    },
    async run(ctx) {
      const [sprint = '', ...rest] = ctx.args;
      const keys = keysOf(rest);
      const before = str(ctx, 'before');
      const after = str(ctx, 'after');
      const places = [ctx.values['top'], ctx.values['bottom'], before, after].filter(
        (each) => each !== undefined,
      );
      if (places.length > 1) throw usage('Give --top, --bottom, --before or --after, not two.');
      const { structured } = await (
        await ctx.wilco()
      ).call('move_issues_to_sprint', {
        keys,
        sprint,
        position:
          ctx.values['top'] === true ? 'top' : ctx.values['bottom'] === true ? 'bottom' : undefined,
        before: before === undefined ? undefined : issueKey(before),
        after: after === undefined ? undefined : issueKey(after),
      });
      const placed = (structured['issues'] ?? []) as {
        key: string;
        sprint: { name: string } | null;
      }[];
      const where = placed[0]?.sprint?.name ?? 'the backlog';
      return { data: structured, lines: [`Moved ${listed(keys)} to ${where}.`] };
    },
  },

  'release list': {
    usage: 'wilco release list PROJECT',
    about: "A project's releases: the next, those planned after it, and the shipped",
    args: ['PROJECT'],
    async run(ctx) {
      const project = projectKey(ctx.args[0]);
      const { structured } = await (await ctx.wilco()).call('list_releases', { project });
      const next = structured['next'] as ReleaseLine;
      const rows = [
        next,
        ...(structured['later'] as ReleaseLine[]),
        ...(structured['releases'] as ReleaseLine[]),
      ].filter((line, at, every) => every.findIndex((each) => each.name === line.name) === at);
      return {
        data: structured,
        lines: table(
          [
            ['NAME', 'STATE', 'TARGET', 'PROGRESS'],
            ...rows.map((line) => [
              line.name === next.name ? `${line.name} (next)` : line.name,
              line.shippedAt
                ? `shipped ${dayOf(line.shippedAt.slice(0, 10), ctx.now)}`
                : line.state,
              line.target ? dayOf(line.target, ctx.now) : '-',
              share(line),
            ]),
          ],
          ctx.width,
          { header: true, style: ctx.style },
        ),
      };
    },
  },

  'release view': {
    usage: 'wilco release view PROJECT NAME',
    about: 'One release (NAME, or next): its issues, the suggestions and its notes',
    args: ['PROJECT', 'NAME'],
    async run(ctx) {
      const project = projectKey(ctx.args[0]);
      const { structured } = await (
        await ctx.wilco()
      ).call('get_release', {
        project,
        name: ctx.args[1],
      });
      const release = structured['release'] as ReleaseLine;
      const issues = structured['issues'] as { key: string; title: string; status: string }[];
      const suggestions = structured['suggestions'] as Suggestion[];
      const notes = plainText(structured['notes'] as string);
      const customers = (structured['customers'] ?? []) as { line: string }[];
      const hidden = structured['customersHidden'] === true;
      const reached = release.state === 'shipped';
      return {
        data: structured,
        lines: [
          ctx.style.bold(
            [
              release.name,
              release.state,
              release.target ? `target ${dayOf(release.target, ctx.now)}` : '',
              share(release),
            ]
              .filter(Boolean)
              .join(', '),
          ),
          '',
          ...(issues.length === 0
            ? ['No issues yet.']
            : table(
                [
                  ['KEY', 'STATUS', 'TITLE'],
                  ...issues.map((issue) => [issue.key, issue.status, issue.title]),
                ],
                ctx.width,
                { header: true, style: ctx.style },
              )),
          ...(suggestions.some((each) => each.answer === null)
            ? ['', `The code suggests moves: wilco release suggestions ${project} ${release.name}`]
            : []),
          // The customers it names (solved-when-shipped design, "What MCP and the CLI show").
          ...(customers.length === 0 && !hidden
            ? []
            : [
                '',
                ctx.style.bold(reached ? 'Customers it reached' : 'Customers waiting for it'),
                '',
                ...customers.flatMap((each) => wrap(each.line, ctx.width, 2)),
                ...(hidden
                  ? wrap(
                      reached
                        ? 'It reached customers of requests you cannot see too.'
                        : 'Customers of requests you cannot see wait for it too.',
                      ctx.width,
                    )
                  : []),
              ]),
          ...(notes === ''
            ? []
            : ['', ctx.style.bold('Notes'), '', ...paragraphs(notes, ctx.width)]),
        ],
      };
    },
  },

  'release create': {
    usage: 'wilco release create PROJECT [--name NAME] [--target DAY]',
    about: 'Plan a release (wilco names it when --name is left out)',
    args: ['PROJECT'],
    options: {
      name: { type: 'string', help: 'Its name, such as 2.5', value: 'NAME' },
      target: { type: 'string', help: 'The day it should ship, such as 2027-01-15', value: 'DAY' },
    },
    async run(ctx) {
      const { structured } = await (
        await ctx.wilco()
      ).call('create_release', {
        project: projectKey(ctx.args[0]),
        name: str(ctx, 'name'),
        target: str(ctx, 'target'),
      });
      const release = structured['release'] as ReleaseLine;
      return {
        data: structured,
        lines: [
          sentence(
            `Planned ${release.name}${release.target ? `, target ${dayOf(release.target, ctx.now)}` : ''}`,
          ),
        ],
      };
    },
  },

  'release edit': {
    usage: 'wilco release edit PROJECT NAME [--name NEW] [--target DAY|none]',
    about: 'Rename a release, or change its target',
    args: ['PROJECT', 'NAME'],
    options: {
      name: { type: 'string', help: 'Its new name', value: 'NEW' },
      target: { type: 'string', help: 'A day such as 2027-01-15, or none', value: 'DAY' },
    },
    async run(ctx) {
      const target = str(ctx, 'target');
      if (str(ctx, 'name') === undefined && target === undefined)
        throw usage('Say what to change: --name or --target.');
      const { structured } = await (
        await ctx.wilco()
      ).call('update_release', {
        project: projectKey(ctx.args[0]),
        name: ctx.args[1],
        newName: str(ctx, 'name'),
        target: target === undefined ? undefined : target.toLowerCase() === 'none' ? null : target,
      });
      const release = structured['release'] as ReleaseLine;
      return {
        data: structured,
        lines: [
          sentence(
            `Updated ${release.name}: target ${release.target ? dayOf(release.target, ctx.now) : 'none'}`,
          ),
        ],
      };
    },
  },

  'release set': {
    usage: 'wilco release set RELEASE KEY...',
    about: 'Plan issues into a release, or take them out with none',
    args: ['RELEASE', 'KEY...'],
    async run(ctx) {
      const [name = '', ...rest] = ctx.args;
      const keys = keysOf(rest);
      const release = name.trim().toLowerCase() === 'none' ? null : name;
      const { structured } = await (await ctx.wilco()).call('set_release', { keys, release });
      const moved = structured['moved'] as string[];
      return {
        data: structured,
        lines: [
          moved.length === 0
            ? 'Nothing to change.'
            : release === null
              ? `${listed(moved)} ${moved.length === 1 ? 'is' : 'are'} in no release now.`
              : `${listed(moved)} ${moved.length === 1 ? 'is' : 'are'} planned for ${String(structured['release'])}.`,
        ],
      };
    },
  },

  'release notes': {
    usage: 'wilco release notes PROJECT NAME [--body TEXT | --body-file FILE]',
    about: "Read a release's notes, or write them",
    args: ['PROJECT', 'NAME'],
    options: {
      body: { type: 'string', help: 'The notes, Markdown', value: 'TEXT' },
      'body-file': bodyFile,
    },
    async run(ctx) {
      const project = projectKey(ctx.args[0]);
      const name = ctx.args[1];
      const wilco = await ctx.wilco();
      const markdown = await bodyOf(ctx, false);
      if (markdown === undefined) {
        const { structured } = await wilco.call('get_release', { project, name });
        const notes = structured['notes'] as string;
        return {
          data: { notes },
          lines: notes.trim() === '' ? ['No notes yet.'] : paragraphs(plainText(notes), ctx.width),
        };
      }
      const { structured } = await wilco.call('set_release_notes', { project, name, markdown });
      return { data: structured, lines: [`Wrote the notes of ${name}.`] };
    },
  },

  'release ship': {
    usage: 'wilco release ship PROJECT NAME --unfinished move|out [--yes]',
    about: 'Ship a release: its unfinished issues move to the next one, or out',
    args: ['PROJECT', 'NAME'],
    options: {
      unfinished: { type: 'string', help: 'move (to the next release) or out', value: 'WHERE' },
      yes,
    },
    async run(ctx) {
      const unfinished = oneOf(str(ctx, 'unfinished'), ['move', 'out'], '--unfinished');
      const project = projectKey(ctx.args[0]);
      const name = ctx.args[1] ?? '';
      await confirm(ctx, 'ship it', name);
      const { structured } = await (
        await ctx.wilco()
      ).call('ship_release', {
        project,
        name,
        unfinished,
      });
      const left = structured['unfinished'] as string[];
      // Who the ship told that their request is solved, in the tool's words.
      const told = typeof structured['toldLine'] === 'string' ? structured['toldLine'] : '';
      return {
        data: structured,
        lines: [
          `Shipped ${name}.`,
          ...(left.length === 0
            ? []
            : [
                structured['movedTo']
                  ? `${listed(left)} moved to ${String(structured['movedTo'])}.`
                  : `${listed(left)} left the release.`,
              ]),
          ...(told === '' ? [] : wrap(told, ctx.width, 2)),
          ...wrap(String(structured['next'] ?? ''), ctx.width).filter(Boolean),
        ],
      };
    },
  },

  'release suggestions': {
    usage: 'wilco release suggestions PROJECT [NAME]',
    about: "The code's suggestions to move issues between releases (NAME: next by default)",
    args: ['PROJECT', 'NAME?'],
    async run(ctx) {
      const { structured } = await (
        await ctx.wilco()
      ).call('get_release', {
        project: projectKey(ctx.args[0]),
        name: ctx.args[1] ?? 'next',
      });
      const open = (structured['suggestions'] as Suggestion[]).filter(
        (each) => each.answer === null,
      );
      return {
        data: { suggestions: open },
        lines:
          open.length === 0
            ? ['No suggestions wait for an answer.']
            : [
                ...table(
                  [
                    ['KEY', 'MOVE', 'HOW SURE', 'TITLE'],
                    ...open.map((each) => [
                      each.issue.key,
                      `${each.from} to ${each.to}`,
                      each.strength,
                      each.issue.title,
                    ]),
                  ],
                  ctx.width,
                  { header: true, style: ctx.style },
                ),
                '',
                'Answer one: wilco release answer KEY move|keep',
              ],
      };
    },
  },

  'release answer': {
    usage: 'wilco release answer KEY move|keep',
    about: "Answer the code's suggestion for an issue",
    args: ['KEY', 'ANSWER'],
    async run(ctx) {
      const key = issueKey(ctx.args[0]);
      const answer = oneOf(ctx.args[1], ['move', 'keep'], 'the answer');
      const { structured } = await (
        await ctx.wilco()
      ).call('answer_release_suggestion', {
        key,
        answer,
      });
      const suggestion = structured['suggestion'] as Suggestion;
      return {
        data: structured,
        lines: [
          answer === 'move'
            ? `${key} moves from ${suggestion.from} to ${suggestion.to}.`
            : `${key} stays in ${suggestion.from}.`,
        ],
      };
    },
  },

  'idea list': {
    usage:
      'wilco idea list [--project KEY] [--search TEXT] [--health WORD]... [--owner WHO]... [--stage NAME]... [--field NAME=VALUE]... [--group NAME] [--sort NAME]',
    about: 'The Ideas board, or a project’s ideas, in its groups',
    options: {
      project: { type: 'string', help: "A project's own ideas", value: 'KEY' },
      search: { type: 'string', help: 'Part of the title', value: 'TEXT' },
      health: {
        type: 'string',
        help: `${HEALTH.join(', ')} or none`,
        value: 'WORD',
        multiple: true,
      },
      owner: { type: 'string', help: 'me, none or an id', value: 'WHO', multiple: true },
      stage: { type: 'string', help: 'A stage, such as Exploring', value: 'NAME', multiple: true },
      field: {
        type: 'string',
        help: 'A field and one of its options or none, such as "Area=Depot floor"; give it again for more',
        value: 'NAME=VALUE',
        multiple: true,
      },
      group: { type: 'string', help: 'stage, owner, health, none or a field', value: 'NAME' },
      sort: {
        type: 'string',
        help: 'our order, health, delivery, latest update, title or a field',
        value: 'NAME',
      },
    },
    async run(ctx) {
      const project = str(ctx, 'project');
      const many = (name: string) => {
        const value = ctx.values[name];
        return Array.isArray(value) && value.length > 0 ? value : undefined;
      };
      const health = many('health')?.map((each) =>
        each.trim().toLowerCase() === 'none' ? 'none' : oneOf(each, HEALTH, 'the health'),
      );
      // As list_ideas takes them: the values of one field together (any of them), the fields each (all of them); a name in any case.
      const fields: Record<string, string[]> = {};
      for (const pair of many('field') ?? []) {
        const at = pair.indexOf('=');
        const name = pair.slice(0, at).trim();
        const value = pair.slice(at + 1).trim();
        if (at < 1 || name === '' || value === '')
          throw usage('--field takes NAME=VALUE, such as --field "Area=Depot floor".');
        const same = Object.keys(fields).find((each) => each.toLowerCase() === name.toLowerCase());
        (fields[same ?? name] ??= []).push(value);
      }
      const { structured } = await (
        await ctx.wilco()
      ).call('list_ideas', {
        project: project === undefined ? undefined : projectKey(project),
        text: str(ctx, 'search'),
        health,
        owner: many('owner'),
        stage: many('stage'),
        fields: Object.keys(fields).length === 0 ? undefined : fields,
        group: str(ctx, 'group'),
        sort: str(ctx, 'sort'),
      });
      type Idea = {
        key: string;
        title: string;
        status: { name: string };
        owner: Person | null;
        latestUpdate: { health: string } | null;
      };
      const groups = structured['groups'] as { name: string; ideas: Idea[] }[];
      return {
        data: structured,
        lines: groups.every((group) => group.ideas.length === 0)
          ? ['No ideas match.']
          : groups
              .filter((group) => group.ideas.length > 0)
              .flatMap((group, at) => [
                ...(at === 0 ? [] : ['']),
                ctx.style.bold(group.name),
                ...table(
                  group.ideas.map((idea) => [
                    `  ${idea.key}`,
                    idea.status.name,
                    idea.latestUpdate?.health.replace(/_/g, ' ') ?? '-',
                    idea.owner?.name ?? '-',
                    idea.title,
                  ]),
                  ctx.width,
                ),
              ]),
      };
    },
  },

  'idea update': {
    usage: 'wilco idea update KEY HEALTH [TEXT]',
    about: `Post a status update on an idea: HEALTH is ${HEALTH.join(', ')}`,
    args: ['KEY', 'HEALTH', 'TEXT?'],
    async run(ctx) {
      const key = issueKey(ctx.args[0]);
      const health = oneOf(ctx.args[1], HEALTH, 'the health');
      const { structured } = await (
        await ctx.wilco()
      ).call('post_status_update', {
        key,
        health,
        text: ctx.args[2],
      });
      return {
        data: structured,
        lines: [`Posted on ${key}: ${health.replace(/_/g, ' ')}.`],
      };
    },
  },

  'project view': {
    usage: 'wilco project view KEY',
    about: "A project's statuses, types, fields and sprints",
    args: ['KEY'],
    async run(ctx) {
      const project = projectKey(ctx.args[0]);
      const { structured } = await (await ctx.wilco()).call('get_project_schema', { project });
      type Named = { name: string };
      const statuses = structured['statuses'] as (Named & { category: string })[];
      const types = structured['types'] as (Named & { level: string })[];
      const fields = structured['fields'] as (Named & {
        type: string;
        options: { label: string; retired?: boolean }[];
      })[];
      const sprints = structured['sprints'] as (Named & {
        state: string;
        startDate: string;
        endDate: string;
      })[];
      const category = { todo: 'to do', in_progress: 'in progress', done: 'done' } as Record<
        string,
        string
      >;
      const section = (title: string, rows: string[][]) =>
        rows.length === 0 ? [] : ['', ctx.style.bold(title), ...table(rows, ctx.width)];
      return {
        data: structured,
        lines: [
          ctx.style.bold(`${String(structured['key'])}  ${String(structured['name'])}`),
          ...(structured['description'] ? wrap(String(structured['description']), ctx.width) : []),
          ...section(
            'Statuses',
            statuses.map((each) => [`  ${each.name}`, category[each.category] ?? each.category]),
          ),
          ...section(
            'Types',
            types.map((each) => [`  ${each.name}`, each.level === 'epic' ? 'epic' : '']),
          ),
          ...section(
            'Fields',
            fields.map((each) => [
              `  ${each.name}`,
              [
                each.type.replace(/_/g, ' '),
                each.options
                  .filter((option) => !option.retired)
                  .map((option) => option.label)
                  .join(', '),
              ]
                .filter(Boolean)
                .join(': '),
            ]),
          ),
          // A project with sprints off says so (sprints switch design); an older server sends no flag.
          ...(structured['usesSprints'] === false
            ? ['', 'Sprints: off']
            : section(
                'Sprints',
                sprints.map((each) => [
                  `  ${each.name}`,
                  `${each.state === 'active' ? 'running' : 'planned'}, ${dayOf(each.startDate, ctx.now)} to ${dayOf(each.endDate, ctx.now)}`,
                ]),
              )),
        ],
      };
    },
  },

  'user find': {
    usage: 'wilco user find QUERY [--limit N]',
    about: 'People by part of their name or email, with the id other commands take',
    args: ['QUERY'],
    options: { limit: { type: 'string', help: 'At most this many (1 to 20)', value: 'N' } },
    async run(ctx) {
      const limit = str(ctx, 'limit');
      if (limit !== undefined && !/^\d+$/.test(limit)) throw usage('--limit takes a whole number.');
      const { structured } = await (
        await ctx.wilco()
      ).call('find_users', {
        query: ctx.args[0],
        limit: limit === undefined ? undefined : Number(limit),
      });
      const users = structured['users'] as Person[];
      return {
        data: structured,
        lines:
          users.length === 0
            ? ['Nobody matches.']
            : table(
                [['NAME', 'ID'], ...users.map((user) => [user.name, user.id])],
                Number.POSITIVE_INFINITY,
                { header: true, style: ctx.style },
              ),
      };
    },
  },

  'docs search': {
    usage: 'wilco docs search QUERY [--category NAME]',
    about: "Search wilco's own guide",
    args: ['QUERY'],
    options: {
      category: {
        type: 'string',
        help: 'start, issues, views, plan, ideas, assistants or admin',
        value: 'NAME',
      },
    },
    async run(ctx) {
      const { structured } = await (
        await ctx.wilco()
      ).call('search_help', {
        query: ctx.args[0],
        category: str(ctx, 'category'),
      });
      const pages = structured['pages'] as { path: string; title: string; summary: string }[];
      return {
        data: structured,
        lines:
          pages.length === 0
            ? ['Nothing in the guide matches. Try other words.']
            : [
                ...pages.flatMap((page) => [
                  `${ctx.style.bold(page.title)}  ${ctx.style.dim(page.path)}`,
                  ...wrap(page.summary, ctx.width - 2).map((line) => `  ${line}`),
                ]),
                '',
                'Read one: wilco docs view PATH',
              ],
      };
    },
  },

  'docs view': {
    usage: 'wilco docs view PATH',
    about: "Read a page of wilco's own guide",
    args: ['PATH'],
    async run(ctx) {
      const { structured } = await (await ctx.wilco()).call('get_help_page', { path: ctx.args[0] });
      const markdown = String(structured['markdown']).replace(
        /!\[([^\]]*)\]\([^)]*\)/g,
        (_, alt: string) => `[picture: ${alt}]`,
      );
      return {
        data: structured,
        lines: [
          ctx.style.bold(String(structured['title'])),
          '',
          ...paragraphs(plainText(markdown.replace(/^# .*\n+/, '')), ctx.width),
          '',
          ctx.style.dim(`${(await ctx.login()).url}/help/${String(structured['path'])}`),
        ],
      };
    },
  },
};
