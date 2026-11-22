import type { McpServer, ServerContext } from '@modelcontextprotocol/server';
import type { Logger } from '@nestjs/common';
import {
  createIssueInput,
  findUsersInput,
  findUsersOutput,
  getIssueHistoryInput,
  getIssueHistoryOutput,
  getIssueInput,
  getIssueOutput,
  getProjectSchemaInput,
  getProjectSchemaOutput,
  type Issue,
  listProjectsInput,
  listProjectsOutput,
  moveIssuesToSprintInput,
  moveIssuesToSprintOutput,
  searchIssuesInput,
  searchIssuesOutput,
  transitionIssueInput,
  updateIssueInput,
  writeIssueOutput,
} from '@wilco/contracts';
import * as z from 'zod/mini';
import type { Access } from '../access/access.js';
import { apiError, validationFailed } from '../http/api-error.js';
import { RATE_LIMITED } from '../http/error-body.js';
import type { Limiter } from '../http/limiter.js';
import { assigneeIds, type IssueService, resolveMe, SEARCH_PAGE } from '../issues/issue.service.js';
import { parseIssueKey } from '../issues/issue-key.js';
import type { PlanningService } from '../issues/planning.service.js';
import type { MembershipService } from '../people/membership.service.js';
import type { ProjectService } from '../projects/project.service.js';
import { withJsonSchema } from './json-schema.js';
import {
  type CustomContext,
  cleanClientName,
  historyLines,
  issueLines,
  issueText,
  oneLine,
  personLines,
  placedLines,
  projectLines,
  schemaLines,
  sliceText,
} from './text.js';
import { runTool, type ToolOutcome } from './tool-result.js';

export type ToolContext = {
  access: Access; // the token's caller (clientName null), its ability and bindings, built once per request
  userAgent: string | null;
  projects: ProjectService;
  issues: IssueService;
  planning: PlanningService;
  people: MembershipService;
  calls: Limiter; // the handler's per-token limiter; each tool call counts under `call:<token id>` (decision 6 of this plan)
  logger: Logger;
};

// The 2026-07-28 envelope key a client names itself under; a 2025 client sends no envelope.
const CLIENT_INFO = 'io.modelcontextprotocol/clientInfo';

// The access of one call: the request's, with the client's name from the 2026-07-28 envelope or else the User-Agent (decision 10 of this plan). It counts the call first: past the limit it logs `{ msg: 'mcp rate limited', limiter: 'calls', tokenId, requestId }` at warn and throws the RATE_LIMITED body as an apiError, which runTool answers as a tool error.
export function callAccess(context: ToolContext, ctx: ServerContext): Access {
  const { caller } = context.access;
  const tokenId = caller.credential.id;
  if (!context.calls.hit(`call:${tokenId}`).allowed) {
    context.logger.warn({
      msg: 'mcp rate limited',
      limiter: 'calls',
      tokenId,
      requestId: caller.requestId,
    });
    throw apiError(RATE_LIMITED.statusCode, RATE_LIMITED.code, RATE_LIMITED.message);
  }
  // The envelope's declared type is `{}`, so it is read as a record.
  const info = (ctx.mcpReq.envelope as Record<string, unknown> | undefined)?.[CLIENT_INFO] as
    { name?: unknown } | undefined;
  const clientName = cleanClientName(info?.name) ?? cleanClientName(context.userAgent);
  return { ...context.access, caller: { ...caller, clientName } };
}

// An issue as every tool answers it, its description cut by sliceText (decision 14 of this plan): the text get_issue shows, and the structured result parsed through its contract, which keeps only its own keys. update_issue and transition_issue replace the text with their one sentence.
function shown(issue: Issue, descriptionCursor?: string, custom?: CustomContext): ToolOutcome {
  const description = sliceText(issue.description, descriptionCursor);
  return {
    text: issueText(issue, description, custom),
    structured: z.parse(getIssueOutput, {
      issue: { ...issue, description: description.text },
      descriptionNextCursor: description.next,
    }),
  };
}

// What the text of an issue with custom values needs: its project's fields and the names of the people it holds. Read only when it has values.
async function customOf(
  context: ToolContext,
  access: Access,
  issue: Issue,
): Promise<CustomContext | undefined> {
  const values = Object.values(issue.customValues);
  if (values.length === 0) return undefined;
  const { fields } = await context.projects.getSchema(access, issue.projectKey);
  const ids = fields.flatMap((field) => {
    const value = issue.customValues[field.id];
    return field.type === 'user' && typeof value === 'string' ? [value] : [];
  });
  return { fields, people: await context.issues.peopleNames(ids) };
}

const READ = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

// Registers the read tools for every token and the write tools for issues:write only (decision 31). One registerTool call per tool, so each handler's arguments are typed from its own schema. Each structured result is built from its output contract, never by spreading a service object: the SDK neither strips nor refuses keys beyond the outputSchema.
export function registerTools(server: McpServer, context: ToolContext): void {
  const { projects, issues, planning, people, logger } = context;

  server.registerTool(
    'list_projects',
    {
      title: 'List projects',
      description:
        'The projects you can see, with their keys. Start here: every other tool takes a project or issue key. Archived projects are left out.',
      inputSchema: withJsonSchema(listProjectsInput),
      outputSchema: withJsonSchema(listProjectsOutput),
      annotations: READ,
    },
    (_args, ctx) =>
      runTool(async () => {
        const list = (
          await projects.list(callAccess(context, ctx), { includeArchived: false })
        ).map(({ key, name, description }) => ({ key, name, description }));
        return { text: projectLines(list), structured: { projects: list } };
      }, logger),
  );

  server.registerTool(
    'get_project_schema',
    {
      title: "Get a project's schema",
      description:
        "A project's issue types, statuses (with their category and resolutions), open sprints, allowed moves, priorities and sizes, and the project's fields. Types and statuses differ per project: read this before creating or moving issues. Says Archived. for an archived project, which takes no change.",
      inputSchema: withJsonSchema(getProjectSchemaInput),
      outputSchema: withJsonSchema(getProjectSchemaOutput),
      annotations: READ,
    },
    ({ project }, ctx) =>
      runTool(async () => {
        const access = callAccess(context, ctx);
        const schema = await projects.getSchema(access, project);
        // Parsed through the contract, which keeps only its own keys at every level: no version, no tally.
        const detail = z.parse(getProjectSchemaOutput, {
          ...schema,
          sprints: (await planning.sprints(access, schema.key)).sprints,
        });
        return { text: schemaLines(detail), structured: detail };
      }, logger),
  );

  server.registerTool(
    'find_users',
    {
      title: 'Find people',
      description:
        'People by part of their name, or by their whole email address, to assign issues. Answers names and ids, never email addresses. Use "me" for yourself instead.',
      inputSchema: withJsonSchema(findUsersInput),
      outputSchema: withJsonSchema(findUsersOutput),
      annotations: READ,
    },
    ({ query, limit }, ctx) =>
      runTool(async () => {
        const users = await people.find(callAccess(context, ctx), query, limit ?? 10);
        return { text: personLines(users, query), structured: { users } };
      }, logger),
  );

  server.registerTool(
    'search_issues',
    {
      title: 'Search issues',
      description:
        'Issues matching typed filters (all optional, combined with AND): project key, status name or category, assignee ("me", "none" or an id from find_users), type, priority, label, parent key, sprint ("current", "next", "backlog" or a sprint\'s name; needs project), updatedSince (ISO time), text (part of the title, or the start of a key). 25 a page, most recently changed first; pass nextCursor for more. No query language. Archived projects are searched only when named.',
      inputSchema: withJsonSchema(searchIssuesInput),
      outputSchema: withJsonSchema(searchIssuesOutput),
      annotations: READ,
    },
    (
      { project, status, assignee, type, priority, label, parent, sprint, cursor, ...filter },
      ctx,
    ) =>
      runTool(async () => {
        const access = callAccess(context, ctx);
        if (sprint !== undefined && project === undefined)
          throw apiError(422, 'sprint_needs_project', 'Name the project to search a sprint.');
        // The tool keeps its one-value arguments; the shared search takes lists (decision 44).
        const one = <T>(value: T | undefined) => (value === undefined ? undefined : [value]);
        const list = await issues.search(
          access,
          {
            ...filter,
            projectKey: project,
            parentKey: parent,
            statuses: one(status),
            types: one(type),
            priorities: one(priority),
            labels: one(label),
            assignees: assignee === undefined ? undefined : assigneeIds(access, [assignee]),
            sprint:
              sprint === undefined || project === undefined
                ? undefined
                : await sprintNumberOf(planning, access, project, sprint),
          },
          'updated',
          cursor,
          SEARCH_PAGE,
        );
        return {
          text: issueLines(list),
          structured: z.parse(searchIssuesOutput, {
            issues: list.items,
            nextCursor: list.nextCursor,
          }),
        };
      }, logger),
  );

  server.registerTool(
    'get_issue',
    {
      title: 'Get an issue',
      description:
        'One issue by key: its fields and custom field values, its version (needed to change it) and the statuses it can move to, then its description. A long description comes in parts: pass descriptionCursor for the next.',
      inputSchema: withJsonSchema(getIssueInput),
      outputSchema: withJsonSchema(getIssueOutput),
      annotations: READ,
    },
    ({ key, descriptionCursor }, ctx) =>
      runTool(async () => {
        const access = callAccess(context, ctx);
        const issue = await issues.get(access, key);
        return shown(issue, descriptionCursor, await customOf(context, access, issue));
      }, logger),
  );

  server.registerTool(
    'get_issue_history',
    {
      title: "Get an issue's history",
      description:
        "What changed on an issue, newest first, 50 entries a page: who, how (web or over MCP, with the client's name), when, and what. Description changes are named, not quoted.",
      inputSchema: withJsonSchema(getIssueHistoryInput),
      outputSchema: withJsonSchema(getIssueHistoryOutput),
      annotations: READ,
    },
    ({ key, cursor }, ctx) =>
      runTool(async () => {
        const page = await issues.history(callAccess(context, ctx), key, cursor);
        return { text: historyLines(page), structured: z.parse(getIssueHistoryOutput, page) };
      }, logger),
  );

  // The write tools, for issues:write only (decision 31): a read token is never offered them, and its narrowed ability refuses them anyway (decision 22). They resolve names through reads and call IssueService, the one write path.
  const { credential } = context.access.caller;
  if (credential.kind === 'token' && credential.scope === 'issues:write') {
    server.registerTool(
      'create_issue',
      {
        title: 'Create an issue',
        description:
          'Create an issue in a project. type is a type name from get_project_schema (default: the project\'s first standard type); assignee is "me", an id from find_users, or null. Pass a new UUIDv7 as id to make a retry safe: the same id answers the issue the first call created.',
        inputSchema: withJsonSchema(createIssueInput),
        outputSchema: withJsonSchema(writeIssueOutput),
        annotations: { ...WRITE, idempotentHint: false },
      },
      ({ project, type, assignee, ...fields }, ctx) =>
        runTool(async () => {
          const access = callAccess(context, ctx);
          const { issue, created } = await issues.create(access, project, {
            ...fields,
            typeId: await typeIdOf(projects, access, project, type),
            assigneeId: resolveMe(access, assignee),
          });
          // A repeat answers the issue as it is now, its custom values included.
          const { text, structured } = shown(
            issue,
            undefined,
            await customOf(context, access, issue),
          );
          const first = created
            ? `Created ${issue.key}: ${oneLine(issue.title)} (version ${issue.version}).`
            : `${issue.key} already exists: your earlier call with this id created it.`;
          return { text: `${first}\n\n${text}`, structured };
        }, logger),
    );

    server.registerTool(
      'update_issue',
      {
        title: 'Update an issue',
        description:
          'Change fields of an issue. version is the version you read (get_issue); if someone changed the issue since, nothing is saved and the answer says the current version. The description is replaced whole.',
        inputSchema: withJsonSchema(updateIssueInput),
        outputSchema: withJsonSchema(writeIssueOutput),
        annotations: { ...WRITE, idempotentHint: true },
      },
      (args, ctx) =>
        runTool(async () => {
          const { key, version, type, assignee, ...fields } = args;
          const access = callAccess(context, ctx);
          // The key's project is read only for a type name, through `get`: a hidden or missing key answers issue_not_found either way.
          const typeId =
            type === undefined
              ? undefined
              : await typeIdOf(projects, access, (await issues.get(access, key)).projectKey, type);
          const issue = await issues.update(access, key, {
            ...fields,
            version,
            typeId,
            assigneeId: resolveMe(access, assignee),
          });
          const sent = UPDATE_FIELDS.filter((field) => args[field] !== undefined);
          return {
            text:
              issue.version === version
                ? `Nothing to change on ${issue.key} (version ${version}).`
                : `Updated ${issue.key} to version ${issue.version}: ${sent.join(', ')}.`,
            structured: shown(issue).structured,
          };
        }, logger),
    );

    server.registerTool(
      'transition_issue',
      {
        title: 'Move an issue',
        description:
          'Move an issue to another status by name (get_issue lists where it can go). version is the version you read. A status that needs a resolution lists the ones it takes; note is kept in the history.',
        inputSchema: withJsonSchema(transitionIssueInput),
        outputSchema: withJsonSchema(writeIssueOutput),
        annotations: { ...WRITE, idempotentHint: true },
      },
      ({ key, to, resolution, ...fields }, ctx) =>
        runTool(async () => {
          const access = callAccess(context, ctx);
          const issue = await issues.get(access, key);
          const target = await moveTarget(projects, access, issue, to, resolution);
          const moved = await issues.transition(access, key, { ...fields, ...target });
          return {
            text: `Moved ${moved.key} from ${oneLine(issue.status.name)} to ${oneLine(moved.status.name)} (version ${moved.version}).`,
            structured: shown(moved).structured,
          };
        }, logger),
    );

    server.registerTool(
      'move_issues_to_sprint',
      {
        title: 'Move issues to a sprint or in the backlog',
        description:
          'Plan issues: put them in a sprint ("current", "next" or its name) or the backlog ("backlog"), and optionally at a place: position "top" or "bottom" of that list, or right before or after one issue. The issues keep their order among themselves as listed. With the same sprint and a place, this reorders. Repeating a call changes nothing.',
        inputSchema: withJsonSchema(moveIssuesToSprintInput),
        outputSchema: withJsonSchema(moveIssuesToSprintOutput),
        annotations: { ...WRITE, idempotentHint: true },
      },
      ({ keys, sprint, position, before, after }, ctx) =>
        runTool(async () => {
          const access = callAccess(context, ctx);
          // The first key names the project; place() answers a key of any other as unknown, and so is a key the one parser refuses.
          const projectKey = parseIssueKey(keys[0] ?? '')?.projectKey;
          if (projectKey === undefined) throw validationFailed({ keys: 'unknown' });
          const number = await sprintNumberOf(planning, access, projectKey, sprint);
          const placed = await planning.place(access, projectKey, {
            keys,
            sprint: number === 'backlog' ? null : number,
            ...(before === undefined ? {} : { before }),
            ...(after === undefined ? {} : { after }),
            ...(position === undefined ? {} : { at: position }),
          });
          const words =
            before !== undefined
              ? `before ${before}`
              : after !== undefined
                ? `after ${after}`
                : position !== undefined
                  ? `at the ${position}`
                  : '';
          return {
            text: placedLines(placed, words),
            structured: z.parse(moveIssuesToSprintOutput, placed),
          };
        }, logger),
    );
  }
}

const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

// The fields update_issue may change, in the order of its input schema, for its answer.
const UPDATE_FIELDS = Object.keys(updateIssueInput.shape).filter(
  (field): field is keyof typeof updateIssueInput.shape => field !== 'key' && field !== 'version',
);

// The one matching rule for type, status and resolution names: trimmed, and in any case (decision 12 of this plan).
function byName<T extends { name: string }>(list: readonly T[], name: string): T | undefined {
  const wanted = name.trim().toLocaleLowerCase('en');
  return list.find((item) => item.name.trim().toLocaleLowerCase('en') === wanted);
}

const names = (list: readonly { name: string }[]) =>
  list.map(({ name }) => oneLine(name)).join(', ');

// A sprint word of an assistant as the number the services take (decision 26): "backlog", "current" (the running sprint), "next" (the first planned one), or a name in any case. Settles first, through `sprints`.
async function sprintNumberOf(
  planning: PlanningService,
  access: Access,
  projectKey: string,
  word: string,
): Promise<'backlog' | number> {
  const wanted = word.trim().toLocaleLowerCase('en');
  if (wanted === 'backlog') return 'backlog';
  const { sprints } = await planning.sprints(access, projectKey);
  if (wanted === 'current' || wanted === 'next') {
    const found = sprints.find((s) => s.state === (wanted === 'current' ? 'active' : 'planned'));
    if (found) return found.number;
    throw apiError(
      422,
      'unknown_sprint',
      `${projectKey} has no ${wanted === 'current' ? 'running' : 'planned'} sprint.${sprints.length === 0 ? '' : ` Its sprints: ${names(sprints)}.`}`,
    );
  }
  // Names are not unique: a name two open sprints share is never resolved to the first (decision 26).
  const same = sprints.filter((s) => s.name.trim().toLocaleLowerCase('en') === wanted);
  const [found] = same;
  if (same.length > 1)
    throw apiError(
      422,
      'ambiguous_sprint',
      `${projectKey} has ${same.length} sprints named ${JSON.stringify(oneLine(found?.name ?? word))}: Sprint numbers ${same.map((s) => s.number).join(' and ')}. Use current or next, or rename one of them.`,
    );
  if (found) return found.number;
  throw apiError(
    422,
    'unknown_sprint',
    `${projectKey} has no sprint ${JSON.stringify(oneLine(word.trim()))}. Its sprints: ${names(sprints) || 'none'}.`,
  );
}

// A type name of the project as its id; undefined when none was sent. An unknown name lists the project's types.
async function typeIdOf(
  projects: ProjectService,
  access: Access,
  projectKey: string,
  type: string | undefined,
): Promise<string | undefined> {
  if (type === undefined) return undefined;
  const schema = await projects.getSchema(access, projectKey);
  const found = byName(schema.types, type);
  if (!found)
    throw apiError(
      422,
      'unknown_type',
      `${oneLine(schema.name)} has no type "${type}". Its types are: ${names(schema.types)}.`,
    );
  return found.id;
}

// The status id and the resolution, as stored, that transition_issue sends to the service. The current status passes its own id unchecked, so the service answers same_status; any other name must be one of the issue's moves, and its resolution one its target takes.
async function moveTarget(
  projects: ProjectService,
  access: Access,
  issue: Issue,
  to: string,
  resolution: string | undefined,
): Promise<{ toStatusId: string; resolution?: string }> {
  if (byName([issue.status], to)) return { toStatusId: issue.status.id };
  const move = byName(issue.transitions, to);
  if (!move)
    throw apiError(
      422,
      'unknown_status',
      `${issue.key} cannot move to "${to}". It can move to: ${names(issue.transitions) || 'no other status'}.`,
    );
  const status = (await projects.getSchema(access, issue.projectKey)).statuses.find(
    ({ id }) => id === move.toStatusId,
  );
  const offered = (status?.resolutions ?? []).map((name) => ({ name }));
  const target = oneLine(status?.name ?? move.name);
  if (resolution === undefined) {
    if (offered.length > 0)
      throw apiError(
        422,
        'resolution_required',
        `${target} needs a resolution: ${names(offered)}.`,
      );
    return { toStatusId: move.toStatusId };
  }
  if (offered.length === 0)
    throw apiError(422, 'resolution_invalid', `${target} takes no resolution.`);
  const match = byName(offered, resolution);
  if (!match)
    throw apiError(
      422,
      'resolution_invalid',
      `${target} takes these resolutions: ${names(offered)}.`,
    );
  return { toStatusId: move.toStatusId, resolution: match.name };
}
