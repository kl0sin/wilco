import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import { attachmentSchema } from './attachments.js';
import { codeIssueSchema } from './code.js';
import { boardScopeSchema, boardSprintSchema } from './boards.js';
import {
  commentBodySchema,
  editCommentSchema,
  commentSchema,
  ideaHealthSchema,
  updateBodySchema,
} from './comments.js';
import {
  descriptionSchema,
  historyEntrySchema,
  ISSUE_KEY,
  issueListItemSchema,
  issueSchema,
  labelsSchema,
  linkAsSchema,
  prioritySchema,
  sizeSchema,
  titleSchema,
  versionSchema,
} from './issues.js';
import { ideaRowSchema, ideaStateSchema, statusUpdateSchema } from './ideas.js';
import { blockerSchema, issueLinkSchema } from './links.js';
import { PROJECT_KEY, projectDetailSchema, statusCategorySchema, storable } from './projects.js';
import {
  dbDateTime,
  eachOnce,
  PLACE_KEYS_CAP,
  placedIssuesSchema,
  SPRINT_NUMBER,
  sprintNameSchema,
  sprintSchema,
} from './sprints.js';

// Inputs and structured outputs of the MCP tools. Keys are taken in any case and with spaces around them ("flt-1" is FLT-1); types and statuses by name, people by id or "me".
export const issueKeyInput = z.string().check(z.trim(), z.toUpperCase(), z.regex(ISSUE_KEY));
const projectInput = z.string().check(z.trim(), z.toUpperCase(), z.regex(PROJECT_KEY));
const nameInput = z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable());
const cursorInput = z.string().check(z.minLength(1), z.maxLength(200));
const personInput = z.union([z.literal('me'), z.uuid().check(z.toLowerCase())]);
const labelInput = z.string().check(z.trim(), z.minLength(1), z.maxLength(50), storable());
const textInput = z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable());
// A sprint as people and assistants name it: "current", "next", "backlog" or its name, in any case (decision 26).
const sprintWord = sprintNameSchema;

// One filter value of the issue list, per URL key (decision 42): the web drops a value that fails its schema, the API refuses the request.
export const FILTER_VALUE = {
  status: nameInput,
  type: nameInput,
  assignee: z.union([personInput, z.literal('none')]),
  priority: prioritySchema,
  label: labelInput,
  // An epic's key, or `none` for a standard issue with no live epic (epics design, "Contracts").
  epic: z.union([issueKeyInput, z.literal('none')]),
} as const;
export const FILTER_TEXT = textInput;
export const FILTER_VALUES_CAP = 20;

// A repeated query key as Express's `simple` parser hands it over: one value as a string, several as an array (decision 43).
const repeated = <T extends z.core.SomeType>(value: T) =>
  z.optional(
    z.pipe(
      z.transform((sent: unknown) => [sent].flat()),
      z.array(value).check(z.minLength(1), z.maxLength(FILTER_VALUES_CAP)),
    ),
  );

// `GET /api/v1/projects/:key/issues`: the list's filters, OR within a key, AND across keys (decision 42). Unknown keys are refused.
export const issueListQuery = z.strictObject({
  text: z.optional(textInput),
  status: repeated(FILTER_VALUE.status),
  type: repeated(FILTER_VALUE.type),
  assignee: repeated(FILTER_VALUE.assignee),
  priority: repeated(FILTER_VALUE.priority),
  label: repeated(FILTER_VALUE.label),
  epic: repeated(FILTER_VALUE.epic),
  // The backlog (decision 18), or one sprint by its number.
  sprint: z.optional(
    z.union([
      z.literal('backlog'),
      z.pipe(z.string().check(z.regex(SPRINT_NUMBER)), z.transform(Number)),
    ]),
  ),
  cursor: z.optional(cursorInput),
  limit: z._default(z.coerce.number().check(z.int(), z.minimum(1), z.maximum(100)), 50),
});
export type IssueListQuery = z.infer<typeof issueListQuery>;

// `GET /api/v1/projects/:key/deleted-issues`: a project's deleted issues for its Admins, newest first, paged (deleted issues design).
export const deletedIssueListQuery = z.strictObject({
  cursor: z.optional(cursorInput),
  limit: z._default(z.coerce.number().check(z.int(), z.minimum(1), z.maximum(100)), 50),
});
export type DeletedIssueListQuery = z.infer<typeof deletedIssueListQuery>;

// `GET /api/v1/issues`: the command menu's search across every project the caller can see, by part of the title or the start of a key, as `search_issues` takes `text`. One short page, newest change first, no cursor.
export const issueSearchQuery = z.strictObject({
  text: textInput,
  limit: z._default(z.coerce.number().check(z.int(), z.minimum(1), z.maximum(20)), 7),
});
export type IssueSearchQuery = z.infer<typeof issueSearchQuery>;
export const issueSearchSchema = z.object({
  items: z.array(
    z.extend(issueListItemSchema, {
      project: z.object({ key: z.string(), name: z.string() }),
    }),
  ),
});
export type IssueSearch = z.infer<typeof issueSearchSchema>;

// `GET /api/v1/projects/:key/board`: the issue list's filters without `status` (the columns are the statuses), the scope, the visit the marks compare with (decisions 18, 28), and the cards' cursor.
export const boardQuery = z.strictObject({
  scope: z.optional(boardScopeSchema),
  text: z.optional(textInput),
  type: repeated(FILTER_VALUE.type),
  assignee: repeated(FILTER_VALUE.assignee),
  priority: repeated(FILTER_VALUE.priority),
  label: repeated(FILTER_VALUE.label),
  epic: repeated(FILTER_VALUE.epic),
  since: z.optional(dbDateTime),
  cursor: z.optional(cursorInput),
});
export type BoardQuery = z.infer<typeof boardQuery>;

export const listProjectsInput = z.strictObject({});
// get_for_you takes nothing: it reads for the token's person (For you design, "MCP").
export const getForYouInput = z.strictObject({});
export const getProjectSchemaInput = z.strictObject({ project: projectInput });
export const searchIssuesInput = z.strictObject({
  project: z.optional(projectInput),
  status: z.optional(nameInput),
  category: z.optional(statusCategorySchema),
  assignee: z.optional(z.union([personInput, z.literal('none')])),
  type: z.optional(nameInput),
  priority: z.optional(prioritySchema),
  label: z.optional(labelInput),
  parent: z.optional(FILTER_VALUE.epic), // an epic's key, or `none`
  // PostgreSQL has no year 0000; the rule reaches the model's JSON Schema as a pattern. Written out here, not as dbDateTime: scripts/initial-bundle.mjs looks for this pattern to find mcp.js in the build.
  updatedSince: z.optional(z.iso.datetime().check(z.regex(/^(?!0000)/))),
  text: z.optional(textInput),
  sprint: z.optional(sprintWord), // needs project
  cursor: z.optional(cursorInput),
});
export type SearchIssuesInput = z.infer<typeof searchIssuesInput>;
export const getIssueInput = z.strictObject({
  key: issueKeyInput,
  descriptionCursor: z.optional(cursorInput),
});
export const getIssueHistoryInput = z.strictObject({
  key: issueKeyInput,
  cursor: z.optional(cursorInput),
});
export const findUsersInput = z.strictObject({
  query: z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable()),
  limit: z.optional(z.int().check(z.minimum(1), z.maximum(20))),
});
export const createIssueInput = z.strictObject({
  project: projectInput,
  title: titleSchema,
  description: z.optional(descriptionSchema),
  type: z.optional(nameInput),
  assignee: z.optional(z.nullable(personInput)),
  priority: z.optional(prioritySchema),
  labels: z.optional(labelsSchema),
  size: z.optional(z.nullable(sizeSchema)),
  parent: z.optional(issueKeyInput), // an epic of the project, by its key
  id: z.optional(z.uuidv7().check(z.toLowerCase())),
});
export const updateIssueInput = z.strictObject({
  key: issueKeyInput,
  version: versionSchema,
  title: z.optional(titleSchema),
  description: z.optional(descriptionSchema),
  type: z.optional(nameInput),
  assignee: z.optional(z.nullable(personInput)),
  priority: z.optional(prioritySchema),
  labels: z.optional(labelsSchema),
  size: z.optional(z.nullable(sizeSchema)),
});
export const transitionIssueInput = z.strictObject({
  key: issueKeyInput,
  version: versionSchema,
  to: nameInput,
  resolution: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable())),
  note: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(2000), storable())),
});
export const moveIssuesToSprintInput = z
  .strictObject({
    // issueKeyInput upper-cases, and the refine runs on the parsed output, so 'flt-1' and 'FLT-1' are one key twice (decision 41).
    keys: z
      .array(issueKeyInput)
      .check(
        z.minLength(1),
        z.maxLength(PLACE_KEYS_CAP),
        z.refine(eachOnce, { message: 'Each key once.' }),
      ),
    sprint: sprintWord,
    position: z.optional(z.enum(['top', 'bottom'])),
    before: z.optional(issueKeyInput),
    after: z.optional(issueKeyInput),
  })
  .check(
    z.refine(
      (body) => [body.position, body.before, body.after].filter((p) => p !== undefined).length <= 1,
      { message: 'Give position, before or after, not two of them.', path: ['position'] },
    ),
  );
export const moveIssuesToSprintOutput = placedIssuesSchema;

// `set_parent`: puts issues into an epic, or takes them out with null; their ranks and sprints are kept (epics design, "MCP and personal tokens").
export const setParentInput = z.strictObject({
  keys: z
    .array(issueKeyInput)
    .check(
      z.minLength(1),
      z.maxLength(PLACE_KEYS_CAP),
      z.refine(eachOnce, { message: 'Each key once.' }),
    ),
  parent: z.nullable(issueKeyInput),
});
export const setParentOutput = placedIssuesSchema;

// `GET /api/v1/projects/:key/epics`: the epics by part of the title or the start of a key, as the issue list's `text`, paged over the one order.
export const epicListQuery = z.strictObject({
  text: z.optional(textInput),
  // The backlog's Epic filter (backlog filters design, "One change to the epics list"): only the named epics; a key that is no live epic of the project matches nothing.
  epic: repeated(FILTER_VALUE.epic),
  cursor: z.optional(cursorInput),
  limit: z._default(z.coerce.number().check(z.int(), z.minimum(1), z.maximum(100)), 100),
});
export type EpicListQuery = z.infer<typeof epicListQuery>;

export const listProjectsOutput = z.object({
  projects: z.array(
    z.object({ key: z.string(), name: z.string(), description: z.nullable(z.string()) }),
  ),
});
// The caller's role is the web's hint; an assistant learns its rights from the tools it is offered. The configuration version is for the settings screens only.
export const getProjectSchemaOutput = z.extend(
  z.omit(projectDetailSchema, { role: true, configVersion: true }),
  { sprints: z.array(z.omit(sprintSchema, { version: true, tally: true })) },
);
export const searchIssuesOutput = z.object({
  issues: z.array(issueListItemSchema),
  nextCursor: z.nullable(z.string()),
});
export const getIssueOutput = z.object({
  issue: issueSchema,
  descriptionNextCursor: z.nullable(z.string()),
  links: z.array(issueLinkSchema),
  idea: z.nullable(ideaStateSchema), // an idea's state, with the transparency exception; null on any other issue
  code: z.optional(codeIssueSchema), // a delivery issue's code, as GET /issues/:key/code answers it; absent on an idea
  attachments: z.optional(z.array(attachmentSchema)), // the issue's files, newest first, held ones left out (attachments design, "MCP")
});
export const getIssueHistoryOutput = z.object({
  items: z.array(historyEntrySchema),
  nextCursor: z.nullable(z.string()),
});
export const findUsersOutput = z.object({
  users: z.array(z.pick(personRefSchema, { id: true, name: true })),
});
export const writeIssueOutput = z.object({
  issue: issueSchema,
  descriptionNextCursor: z.nullable(z.string()),
});

export const getBoardInput = z.strictObject({
  project: projectInput,
  scope: z.optional(boardScopeSchema),
  cursor: z.optional(cursorInput),
});
const boardToolCard = z.object({
  key: z.string(),
  title: z.string(),
  assignee: z.nullable(z.string()),
  size: z.nullable(sizeSchema),
  resolution: z.nullable(z.string()),
  stuckDays: z.nullable(z.int()),
  // The card's open blockers the token may see, oldest link first, as the board answers them (links design, "MCP and personal tokens"); the text does not name them.
  blockedBy: z.array(blockerSchema),
  epic: z.nullable(z.string()), // the epic's key (epics design, "MCP and personal tokens")
});
const boardToolColumn = z.object({ status: z.string(), cards: z.array(boardToolCard) });
export const getBoardOutput = z.object({
  scope: boardScopeSchema,
  sprint: z.nullable(z.omit(boardSprintSchema, { goal: true })),
  columns: z.array(boardToolColumn),
  done: z.array(boardToolColumn),
  // The done panel holds more than it shows (the board's own flag); false on a later page, which carries no panel.
  doneMore: z.boolean(),
  nextCursor: z.nullable(z.string()),
});
// The start action (decision 23): the tool assigns and moves; the prompt only reads. Prompt arguments are strings.
export const startIssueInput = z.strictObject({ key: issueKeyInput });
export const startIssueOutput = writeIssueOutput;
export const startPromptArgs = z.strictObject({ key: issueKeyInput });

// The comment tools (comments design, "MCP and personal tokens"). A comment id is any short string, not a UUID: a malformed id answers comment_not_found, as over REST (plan decision 8).
const commentIdInput = z.string().check(z.maxLength(100));
export const listCommentsInput = z.strictObject({
  key: issueKeyInput,
  cursor: z.optional(cursorInput),
});
export const getCommentInput = z.strictObject({
  id: commentIdInput,
  bodyCursor: z.optional(cursorInput),
});
export const addCommentInput = z.strictObject({
  key: issueKeyInput,
  body: commentBodySchema,
  id: z.optional(z.uuidv7().check(z.toLowerCase())),
});
// The body is checked by the comment's own rule once it is read, as PATCH /comments/:id checks it.
export const editCommentInput = z.strictObject({
  id: commentIdInput,
  body: editCommentSchema.shape.body,
  version: versionSchema,
});
export const deleteCommentInput = z.strictObject({ id: commentIdInput });
export const listCommentsOutput = z.object({
  comments: z.array(z.extend(commentSchema, { bodyCut: z.boolean() })),
  nextCursor: z.nullable(z.string()),
});
// get_attachment (attachments design, "MCP"): one file by id, read by its issue's rule; a malformed id is "not found", as a missing one.
export const getAttachmentInput = z.strictObject({ id: z.string().check(z.maxLength(100)) });
export const getAttachmentOutput = z.object({ attachment: attachmentSchema });
export const getCommentOutput = z.object({
  comment: commentSchema,
  bodyNextCursor: z.nullable(z.string()),
});
export const writeCommentOutput = z.object({ comment: commentSchema });
export const deleteCommentOutput = z.object({ id: z.string(), deleted: z.literal(true) });

// The link tools (links design, "MCP and personal tokens"). `created` tells the 200 repeat from a new link, as REST tells them by status (plan decision 20).
export const linkIssuesInput = z.strictObject({
  key: issueKeyInput,
  as: linkAsSchema,
  other: issueKeyInput,
});
export const unlinkIssuesInput = z.strictObject({ key: issueKeyInput, other: issueKeyInput });
export const linkIssuesOutput = z.object({ link: issueLinkSchema, created: z.boolean() });
export const unlinkIssuesOutput = z.object({ removed: z.boolean() });

// The board's two everyday acts over MCP (Ideas design, "MCP"). `text` is the update's sentence, by the post's rule.
export const postStatusUpdateInput = z.strictObject({
  key: issueKeyInput,
  health: ideaHealthSchema,
  text: z.optional(updateBodySchema),
  id: z.optional(z.uuidv7().check(z.toLowerCase())),
});
// Filters by name, as people say them; a group or sort by a field's name or a built-in word. No limit and no count: the board is one read.
export const listIdeasInput = z.strictObject({
  project: z.optional(projectInput), // a project's key for its own ideas; without it, the organisation's Ideas
  text: z.optional(textInput),
  health: z.optional(
    z.array(z.union([ideaHealthSchema, z.literal('none')])).check(z.maxLength(FILTER_VALUES_CAP)),
  ),
  owner: z.optional(
    z.array(z.union([personInput, z.literal('none')])).check(z.maxLength(FILTER_VALUES_CAP)),
  ),
  stage: z.optional(z.array(nameInput).check(z.maxLength(FILTER_VALUES_CAP))),
  fields: z.optional(z.record(nameInput, z.array(nameInput).check(z.maxLength(FILTER_VALUES_CAP)))),
  group: z.optional(nameInput), // a field's name, or "stage", "owner", "health", "none"
  sort: z.optional(nameInput), // "our order", "health", "delivery", "latest update", "title", or a field's name
});
export const postStatusUpdateOutput = z.object({ update: statusUpdateSchema });
// The board's groups in the list's order, each idea as a board row; no count anywhere (Ideas design, anti-goals).
export const listIdeasOutput = z.object({
  groups: z.array(
    z.object({
      name: z.string(),
      sentence: z.nullable(z.string()),
      done: z.boolean(),
      ideas: z.array(ideaRowSchema),
    }),
  ),
  truncated: z.boolean(),
});
