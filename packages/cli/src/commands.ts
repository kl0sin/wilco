import { parseArgs } from 'node:util';
import {
  type Board,
  type Column,
  type Command,
  type Comment,
  all,
  customFields,
  since,
  size,
  type Context,
  FOR_YOU_HEADINGS,
  type Issue,
  type IssueRow,
  type Option,
  PROJECT_KEY,
  assignee,
  bodyOf,
  capital,
  fieldsHelp,
  issueKey,
  ownerOf,
  pageOf,
  priority,
  projectKey,
  search,
  sentence,
  str,
  unseen,
  who,
} from './command.js';
import {
  type Login,
  baseUrl,
  configPath,
  keepClient,
  readConfig,
  removeHost,
  saveLogin,
  switchHost,
  UNOPENABLE,
} from './config.js';
import { completion } from './completion.js';
import { GROUP_COMMANDS } from './groups.js';
import { AS_TEXT, withMentions } from './mentions.js';
import { browserSignIn } from './oauth.js';
import { CliError, REFUSED, usage } from './errors.js';
import { dayOf, lastChange, localTimes, paragraphs, plainText, table, wrap } from './format.js';

export type { Context, Result } from './command.js';

export const COMMANDS: Record<string, Command> = {
  ...GROUP_COMMANDS,

  completion: {
    usage: 'wilco completion bash|zsh|fish',
    about: 'Print the shell completion script',
    args: ['SHELL'],
    async run(ctx) {
      const script = completion(ctx.args[0] ?? '', {
        commands: COMMANDS,
        aliases: ALIASES,
        global: Object.keys(GLOBAL),
        defaults: DEFAULTS,
      });
      if (script === null) throw usage('wilco completion takes bash, zsh or fish.');
      return { lines: [script.trimEnd()] };
    },
  },

  login: {
    usage:
      'wilco login [--url ADDRESS] [--with-token] [--web] [--no-browser] [--insecure-storage] [--insecure]',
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
      // The address only from --url or the person: never WILCO_URL, which a folder's .envrc may set.
      const typed = str(ctx, 'url');
      const env = ctx.env['WILCO_URL'];
      if (typed === undefined && env !== undefined) {
        if (!ctx.stdinIsTTY)
          throw usage(
            `WILCO_URL is ${env}, but wilco login takes the address only from --url: wilco login --url ${env}.`,
          );
        ctx.say(`WILCO_URL is ${env}; wilco login takes the address only from --url or from you.`);
      }
      if (typed === undefined && !ctx.stdinIsTTY)
        throw usage('Give the address with --url when wilco login cannot ask for it.');
      // A token piped in with no flag is yesterday's way (wilco login --url X < token.txt), and still works.
      const withToken =
        ctx.values['with-token'] === true || (!ctx.stdinIsTTY && ctx.values['web'] !== true);
      const insecure = ctx.values['insecure'] === true || ctx.env['WILCO_ALLOW_HTTP'] === '1';
      const url = baseUrl(typed ?? (await ctx.ask("wilco's address: ")), insecure);
      // A file that cannot be opened is refused before a token is asked for or a connection made in wilco; one that cannot be read is kept aside later (saveLogin).
      const before = await readConfig(ctx.env).catch((error: unknown) => {
        if (error instanceof CliError && error.code === UNOPENABLE) throw error;
        return null;
      });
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
        const kept = before?.hosts[url]?.clientId;
        // A wilco that no longer knows the kept client shows the person a page saying the link is not valid, and nothing comes back here: they stop the command (Ctrl-C), or the five minutes run out. So the id is dropped before the browser opens, and the next sign-in registers anew; any answer from wilco shows it knows the client, and puts the id back.
        if (kept) await keepClient(url, undefined, ctx.env);
        let answered = true;
        let granted: Awaited<ReturnType<typeof browserSignIn>>;
        try {
          granted = await browserSignIn({
            url,
            ...(kept ? { clientId: kept } : {}),
            ...(ctx.values['no-browser'] === true ? {} : { open: ctx.openBrowser }),
            say: ctx.say,
          });
        } catch (error) {
          answered = !(error instanceof CliError && error.code === 'timeout');
          throw error;
        } finally {
          if (kept && answered) await keepClient(url, kept, ctx.env);
        }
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
          ...(kept.aside === undefined ? {} : { aside: kept.aside, signedOut: kept.lost ?? [] }),
        },
        lines: [
          // A file that could not be read is kept, never written over (config.ts, forLogin).
          ...(kept.aside === undefined
            ? []
            : [`${kept.path} could not be read, so it is kept as ${kept.aside}.`]),
          ...(kept.lost?.length
            ? [
                `It held ${new Intl.ListFormat('en').format(kept.lost)} as well: sign in to ${kept.lost.length === 1 ? 'it' : 'each'} again with wilco login --url ${kept.lost.length === 1 ? kept.lost[0] : 'ADDRESS'}.`,
              ]
            : []),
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

  'project list': {
    usage: 'wilco project list',
    about: 'The projects you can see',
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

  'issue list': {
    usage:
      'wilco issue list [--project KEY] [--status NAME] [--assignee WHO] [--search TEXT] [--type NAME] [--priority WORD] [--label NAME] [--epic KEY] [--sprint NAME] [--release NAME] [--updated-since DAY] [--resolved-since DAY] [--resolved-before DAY] [--all] [--limit N]',
    about: 'List issues: by default the open ones assigned to you',
    options: {
      project: { type: 'string', help: 'Only this project', value: 'KEY' },
      status: { type: 'string', help: 'Only this status, such as "In progress"', value: 'NAME' },
      assignee: {
        type: 'string',
        help: 'me (the default), a whole name, an email, none, or anyone',
        value: 'WHO',
      },
      search: { type: 'string', help: 'Part of the title, or the start of a key', value: 'TEXT' },
      type: { type: 'string', help: 'Only this type, such as Bug', value: 'NAME' },
      priority: { type: 'string', help: 'Only this priority', value: 'WORD' },
      label: { type: 'string', help: 'Only issues with this label', value: 'NAME' },
      epic: { type: 'string', help: 'Only the issues of this epic, or none', value: 'KEY' },
      sprint: {
        type: 'string',
        help: 'current, next, backlog or a sprint’s name (needs --project)',
        value: 'NAME',
      },
      release: {
        type: 'string',
        help: 'A release’s name, next or none (needs --project)',
        value: 'NAME',
      },
      'updated-since': { type: 'string', help: 'Changed on or after this day', value: 'DAY' },
      'resolved-since': { type: 'string', help: 'Done on or after this day', value: 'DAY' },
      'resolved-before': { type: 'string', help: 'Done before this day', value: 'DAY' },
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
      const epic = str(ctx, 'epic');
      const resolved = str(ctx, 'resolved-since') ?? str(ctx, 'resolved-before');
      const filter = {
        project: project === undefined ? undefined : projectKey(project),
        status,
        assignee: person.toLowerCase() === 'anyone' ? undefined : person,
        text: str(ctx, 'search'),
        type: str(ctx, 'type'),
        priority: priority(str(ctx, 'priority')),
        label: str(ctx, 'label'),
        parent:
          epic === undefined || epic.toLowerCase() === 'none'
            ? epic?.toLowerCase()
            : issueKey(epic),
        sprint: str(ctx, 'sprint'),
        release: str(ctx, 'release'),
        updatedSince: since(str(ctx, 'updated-since'), 'updated-since'),
        resolvedSince: since(str(ctx, 'resolved-since'), 'resolved-since'),
        resolvedBefore: since(str(ctx, 'resolved-before'), 'resolved-before'),
      };
      const wilco = await ctx.wilco();
      // Open is to do or in progress: search_issues takes one category, so two searches, newest change first.
      // ponytail: two searches of up to `limit` each, merged; a search with several categories if the tool ever takes them.
      const open = !all && status === undefined && resolved === undefined;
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

  'issue view': {
    usage: 'wilco issue view KEY [--comments] [--history]',
    about: 'Read an issue and its latest comments',
    args: ['KEY'],
    options: {
      comments: { type: 'boolean', help: 'Every comment, not only the latest three' },
      history: { type: 'boolean', help: 'What changed on it, newest first' },
    },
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
      // Newest first; with --comments every page, else the first.
      const every = ctx.values['comments'] === true;
      const page = (await wilco.call('list_comments', { key })).structured;
      const comments = page['comments'] as Comment[];
      for (let cursor = page['nextCursor'] as string | null; every && cursor !== null;) {
        const next = (await wilco.call('list_comments', { key, cursor })).structured;
        comments.push(...(next['comments'] as Comment[]));
        cursor = next['nextCursor'] as string | null;
      }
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
      // A customer's request: its own lines (who raised it, due times, whose message it waits on, follow-ups), as get_issue says them.
      const said =
        (read.structured['request'] as { said?: string[] } | null | undefined)?.said ?? [];
      const latest = (every ? comments : comments.slice(0, 3)).reverse();
      return {
        data: every ? { comments, ...read.structured } : read.structured,
        lines: [
          ...wrap(`${issue.key}  ${issue.title}`, ctx.width, issue.key.length + 2).map(
            ctx.style.bold,
          ),
          '',
          ...table(
            rows.flatMap(([label, value]) => (value === null ? [] : [[label, value]])),
            ctx.width,
          ),
          ...(said.length === 0 ? [] : ['', ...said.flatMap((line) => wrap(line, ctx.width))]),
          ...(description === '' ? [] : ['', ...paragraphs(description, ctx.width)]),
          ...(read.structured['descriptionNextCursor']
            ? ['', `The description goes on in the app: ${pageOf(url, key)}`]
            : []),
          ...(latest.length === 0
            ? []
            : [
                '',
                ctx.style.bold(every ? 'Comments' : 'Latest comments'),
                ...(!every && (comments.length > 3 || page['nextCursor'])
                  ? [ctx.style.dim(`Older ones: wilco issue view ${key} --comments`)]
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

  'issue history': {
    usage: 'wilco issue history KEY',
    about: 'What changed on an issue, newest first',
    args: ['KEY'],
    // The same answer as wilco issue view KEY --history.
    run: (ctx) =>
      (COMMANDS['issue view'] as Command).run({
        ...ctx,
        values: { ...ctx.values, history: true },
      }),
  },

  'issue create': {
    usage:
      'wilco issue create --project KEY --title TEXT [--type NAME] [--assignee WHO] [--priority WORD] [--parent KEY] [--label NAME]... [--size SIZE] [--sprint NAME] [--field NAME=VALUE]... [--body TEXT | --body-file FILE]',
    about: 'Create an issue',
    options: {
      project: { type: 'string', help: 'The project', value: 'KEY' },
      ...fieldsHelp,
      parent: { type: 'string', help: 'The epic it belongs to', value: 'KEY' },
      label: {
        type: 'string',
        help: 'A label; give it again for more',
        value: 'NAME',
        multiple: true,
      },
      size: { type: 'string', help: 'XS, S, M, L or XL', value: 'SIZE' },
      sprint: { type: 'string', help: 'current, next, backlog or a sprint’s name', value: 'NAME' },
      field: {
        type: 'string',
        help: 'A custom field, such as "Customer=Oakline"; give it again for more',
        value: 'NAME=VALUE',
        multiple: true,
      },
    },
    async run(ctx) {
      const project = str(ctx, 'project');
      const title = str(ctx, 'title');
      if (project === undefined || title === undefined)
        throw usage('wilco issue create needs --project and --title.');
      const parent = str(ctx, 'parent');
      // Everything that can be refused before the editor opens is: no text is written for nothing.
      const fields = {
        project: projectKey(project),
        title,
        type: str(ctx, 'type'),
        assignee: assignee(str(ctx, 'assignee')),
        priority: priority(str(ctx, 'priority')),
        parent: parent === undefined ? undefined : issueKey(parent),
        labels: all(ctx, 'label').length === 0 ? undefined : all(ctx, 'label'),
        size: size(str(ctx, 'size')),
        sprint: str(ctx, 'sprint'),
      };
      const wilco = await ctx.wilco();
      const custom = await customFields(wilco, fields.project, all(ctx, 'field'));
      const description = await bodyOf(ctx, true);
      const { structured } = await wilco.call('create_issue', {
        ...fields,
        fields: custom,
        description: description === '' ? undefined : description,
      });
      const issue = structured['issue'] as Issue;
      return {
        data: structured,
        lines: [`Created ${issue.key}: ${issue.title}`, pageOf((await ctx.login()).url, issue.key)],
      };
    },
  },

  'issue edit': {
    usage:
      'wilco issue edit KEY [--title TEXT] [--type NAME] [--assignee WHO] [--priority WORD] [--add-label NAME]... [--remove-label NAME]... [--size SIZE] [--field NAME=VALUE]... [--body TEXT | --body-file FILE]',
    about: 'Change an issue',
    args: ['KEY'],
    options: {
      ...fieldsHelp,
      'add-label': { type: 'string', help: 'Add a label', value: 'NAME', multiple: true },
      'remove-label': { type: 'string', help: 'Remove a label', value: 'NAME', multiple: true },
      size: { type: 'string', help: 'XS, S, M, L, XL or none', value: 'SIZE' },
      field: {
        type: 'string',
        help: 'A custom field, such as "Customer=Oakline"; NAME= clears it',
        value: 'NAME=VALUE',
        multiple: true,
      },
    },
    async run(ctx) {
      const key = issueKey(ctx.args[0]);
      const adding = all(ctx, 'add-label');
      const removing = all(ctx, 'remove-label').map((each) => each.trim().toLowerCase());
      const given = all(ctx, 'field');
      const changes: Record<string, unknown> = {
        title: str(ctx, 'title'),
        type: str(ctx, 'type'),
        assignee: assignee(str(ctx, 'assignee')),
        priority: priority(str(ctx, 'priority')),
        size: size(str(ctx, 'size')),
        description: await bodyOf(ctx, false),
      };
      const said = Object.keys(changes).filter((field) => changes[field] !== undefined);
      const sent = [
        ...said,
        ...(adding.length + removing.length > 0 ? ['labels'] : []),
        ...(given.length > 0 ? ['fields'] : []),
      ];
      if (sent.length === 0)
        throw usage(
          'Say what to change: --title, --type, --assignee, --priority, --size, --add-label, --remove-label, --field, --body or --body-file.',
        );
      const wilco = await ctx.wilco();
      const before = (await wilco.call('get_issue', { key })).structured['issue'] as Issue;
      // Labels are sent whole: the issue's own, with those added and without those removed.
      if (adding.length + removing.length > 0)
        changes['labels'] = [
          ...new Set([
            ...before.labels.filter((label) => !removing.includes(label.toLowerCase())),
            ...adding.map((each) => each.trim()),
          ]),
        ];
      changes['fields'] = await customFields(wilco, key.split('-')[0] ?? '', given);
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

  'issue move': {
    usage: 'wilco issue move KEY STATUS [--resolution NAME] [--note TEXT]',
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
      // On a customer's request moved into done: who hears it is solved, and when.
      const { hears } = moved.structured as { hears?: unknown };
      return {
        data: moved.structured,
        lines: [
          after.version === before.version
            ? `${key} is already in ${after.status.name}.`
            : `Moved ${key} from ${before.status.name} to ${after.status.name}.`,
          ...(typeof hears === 'string' ? [hears] : []),
        ],
      };
    },
  },

  'issue start': {
    usage: 'wilco issue start KEY',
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

  'issue comment': {
    usage: 'wilco issue comment KEY [TEXT] [--body-file FILE] [--as-text]',
    about: 'Comment on an issue (TEXT, a file, stdin or your editor)',
    args: ['KEY', 'TEXT?'],
    options: { 'body-file': fieldsHelp['body-file'], 'as-text': AS_TEXT },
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
      const wilco = await ctx.wilco();
      const { structured } = await wilco.call('add_comment', {
        key,
        body: await withMentions(ctx, wilco, key.split('-')[0]!, body),
      });
      const note = unseen(structured);
      return {
        data: structured,
        lines: [note ? `Added an internal note on ${key}. ${note}` : `Commented on ${key}.`],
      };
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
    about: 'What needs you, your work, and what is coming',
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

// The commands of help, in the order it lists them; completion and the docs' command map read it too.
export const GROUPS: [string, string[]][] = [
  ['Sign in', ['login', 'logout', 'whoami', 'auth status', 'auth switch']],
  [
    'Issues',
    [
      'issue list',
      'issue view',
      'issue create',
      'issue edit',
      'issue move',
      'issue start',
      'issue comment',
      'issue history',
      'issue link',
      'issue unlink',
      'issue parent',
      'issue delete',
      'open',
    ],
  ],
  [
    'Comments and files',
    [
      'comment view',
      'comment edit',
      'comment delete',
      'attachment list',
      'attachment add',
      'attachment get',
      'attachment delete',
      'attachment restore',
    ],
  ],
  [
    'Plan',
    [
      'board',
      'sprint move',
      'release list',
      'release view',
      'release create',
      'release edit',
      'release set',
      'release notes',
      'release ship',
      'release suggestions',
      'release answer',
    ],
  ],
  ['Ideas', ['idea list', 'idea update']],
  ['Projects and people', ['project list', 'project view', 'user find', 'for-you']],
  ['Help', ['docs search', 'docs view', 'completion']],
];

// The first version's short commands, kept so what was written about them stays true; `auth login` and `auth logout` as gh has them.
export const ALIASES: Record<string, string> = {
  issues: 'issue list',
  create: 'issue create',
  edit: 'issue edit',
  move: 'issue move',
  start: 'issue start',
  projects: 'project list',
  'auth login': 'login',
  'auth logout': 'logout',
};
// A group word followed by something that is not one of its commands: `wilco issue DSP-12` is issue view, `wilco comment DSP-12 TEXT` is issue comment.
export const DEFAULTS: Record<string, string> = {
  issue: 'issue view',
  comment: 'issue comment',
};

// `wilco help`, a group's commands, or a command's own help.
export function helpText(name?: string): string {
  const command = name === undefined ? undefined : COMMANDS[ALIASES[name] ?? name];
  const subs =
    name === undefined
      ? []
      : GROUPS.flatMap(([, names]) => names).filter((each) => each.startsWith(`${name} `));
  if (command === undefined && subs.length > 0)
    return [
      `Usage: wilco ${name ?? ''} COMMAND [options]`,
      '',
      ...table(
        subs.map((each) => [`  ${each}`, COMMANDS[each]?.about ?? '']),
        Number.POSITIVE_INFINITY,
      ),
    ].join('\n');
  if (command === undefined)
    return [
      'wilco: work on wilco from the terminal.',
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
      'Short forms: wilco issues, wilco issue KEY, wilco create, wilco edit, wilco move, wilco start, wilco comment KEY, wilco projects.',
      'Every command takes --json for wilco’s answer (--json=key,title for some fields), --url to pick one of the addresses you are signed in to, and --help for its options.',
      'WILCO_TOKEN, with WILCO_URL, is used instead of what wilco login keeps.',
    ].join('\n');
  const options = Object.entries({ ...GLOBAL, ...command.options });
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
export const GLOBAL: Record<string, Option> = {
  url: { type: 'string', help: 'One of the addresses you are signed in to', value: 'ADDRESS' },
  json: {
    type: 'boolean',
    help: 'wilco’s answer as JSON; --json=key,title keeps those fields',
    value: '[FIELDS]',
  },
};

export type Parsed =
  | { help: true; command?: string }
  | { help: false; version: true }
  | {
      help: false;
      version?: false;
      name: string;
      command: Command;
      values: Context['values'];
      args: string[];
      fields?: string[];
    };

// Field names for --json: words, with dots for a field inside another (status.name), separated by commas.
const FIELDS = /^[A-Za-z_]\w*(\.\w+)*(,[A-Za-z_]\w*(\.\w+)*)*$/;

// The command line, read: help, the version, or a command with its options and arguments. A command used wrongly is a usage error that shows how to use it.
export function parse(argv: string[]): Parsed {
  const [first, ...after] = argv;
  if (first === undefined || first === 'help' || first === '--help' || first === '-h') {
    const asked = after.join(' ');
    return { help: true, ...(asked === '' ? {} : { command: asked }) };
  }
  if (first === '--version' || first === '-v') return { help: false, version: true };
  // A command of two words ("auth status") before one of one; then the short forms.
  const two = after[0] === undefined ? undefined : `${first} ${after[0]}`;
  let typed = first;
  let rest = after;
  if (two !== undefined && (COMMANDS[two] || ALIASES[two])) {
    typed = two;
    rest = after.slice(1);
  }
  let name = ALIASES[typed] ?? typed;
  const fallback = DEFAULTS[first];
  if (
    !COMMANDS[name] &&
    typed === first &&
    fallback &&
    after[0] !== undefined &&
    !after[0].startsWith('-')
  )
    name = fallback;
  const command = COMMANDS[name];
  if (command === undefined) {
    const subs = GROUPS.flatMap(([, names]) => names)
      .filter((each) => each.startsWith(`${first} `))
      .map((each) => each.slice(first.length + 1));
    if (subs.length > 0 && (after.includes('--help') || after.includes('-h')))
      return { help: true, command: first };
    throw usage(
      subs.length > 0
        ? `wilco ${first} takes one of: ${subs.join(', ')}. Run wilco help ${first} for what each does.`
        : `wilco has no command "${first}". Run wilco help to see them.`,
    );
  }
  // --json=FIELDS: the fields kept, and --json as it is.
  let fields: string[] | undefined;
  const pick = (list: string) => {
    if (!FIELDS.test(list)) throw usage('--json takes field names, such as --json=key,title.');
    fields = list.split(',');
  };
  const args = rest.map((token) => {
    const value = /^--json=(.*)$/.exec(token)?.[1];
    if (value === undefined) return token;
    pick(value);
    return '--json';
  });
  const options = { ...GLOBAL, ...command.options };
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      strict: true,
      tokens: true,
      options: {
        ...Object.fromEntries(
          Object.entries(options).map(([option, { type, multiple }]) => [
            option,
            { type, ...(multiple ? { multiple } : {}) },
          ]),
        ),
        yes: { type: 'boolean', short: 'y' },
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
            ? `wilco ${typed} has no option ${option}.`
            : `wilco ${typed} was not used right.`
      }\nUsage: ${command.usage}`,
    );
  }
  if (parsed.values.help === true) return { help: true, command: name };
  // -y/--yes only where the command asks before it acts.
  if (parsed.values.yes !== undefined && !('yes' in (command.options ?? {})))
    throw usage(`wilco ${typed} has no option --yes.\nUsage: ${command.usage}`);
  const wanted = command.args ?? [];
  const variadic = wanted.at(-1)?.endsWith('...') === true;
  const most = variadic ? Number.POSITIVE_INFINITY : wanted.length;
  let positionals = parsed.positionals;
  // --json FIELDS, as gh writes it: the word after --json is its fields when it reads as field names and the command has every argument it takes without it.
  const at = parsed.tokens.findIndex(
    (token) => token.kind === 'option' && (token.name as string) === 'json',
  );
  const next = parsed.tokens[at + 1];
  if (
    fields === undefined &&
    at >= 0 &&
    next?.kind === 'positional' &&
    FIELDS.test(next.value) &&
    positionals.length - 1 >= wanted.length &&
    !variadic
  ) {
    pick(next.value);
    positionals = positionals.filter((_, index) => index !== positionals.indexOf(next.value));
  }
  const needed = wanted.filter((arg) => !arg.endsWith('?')).length;
  if (positionals.length < needed || positionals.length > most)
    throw usage(
      `wilco ${typed} takes ${wanted.length === 0 ? 'no arguments' : wanted.map((arg) => arg.replace('?', ' (optional)')).join(' and ')}.\nUsage: ${command.usage}`,
    );
  return {
    help: false,
    name,
    command,
    values: parsed.values as Context['values'],
    args: positionals,
    ...(fields === undefined ? {} : { fields }),
  };
}
