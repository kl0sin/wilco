import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import { attachmentKindSchema, attachmentLookSchema, attachmentNameSchema } from './attachments.js';
import {
  codeIssueSchema,
  codeReleaseAddedSchema,
  codeReleaseGroupSchema,
  codeReleaseModeSchema,
  codeReleaseNameSchema,
  codeReleaseStateSchema,
  codeReleaseSuggestionSchema,
  codeReleaseWarningSchema,
} from './code.js';
import { boardScopeSchema, boardSprintSchema } from './boards.js';
import {
  followWhySchema,
  forYouActKindSchema,
  forYouComingSchema,
  forYouPlanSchema,
} from './for-you.js';
import {
  commentBodySchema,
  editCommentSchema,
  commentSchema,
  ideaHealthSchema,
  updateBodySchema,
} from './comments.js';
import {
  childCountsSchema,
  descriptionSchema,
  historyEntrySchema,
  ISSUE_KEY,
  issueListItemSchema,
  labelsSchema,
  linkAsSchema,
  prioritySchema,
  sizeSchema,
  sprintRefSchema,
  titleSchema,
  versionSchema,
} from './issues.js';
import { ideaShareSchema, statusUpdateSchema } from './ideas.js';
import { portalStateSchema, requestMarkSchema } from './requests.js';
import { issueLinkSchema } from './links.js';
import {
  PROJECT_KEY,
  projectDetailSchema,
  projectKindSchema,
  statusCategorySchema,
  storable,
} from './projects.js';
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
// A person as an assistant names one: as personInput, with "me" in any case ("Me", "ME") handed on as "me".
// "none" as an assistant writes it, in any case, handed on as "none".
const mcpNoneInput = z.string().check(z.trim(), z.regex(/^[nN][oO][nN][eE]$/), z.toLowerCase());
const mcpPersonInput = z.union([
  z.string().check(z.trim(), z.regex(/^[mM][eE]$/), z.toLowerCase()),
  personInput,
]);
const labelInput = z.string().check(z.trim(), z.minLength(1), z.maxLength(50), storable());
const textInput = z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable());
// A sprint as people and assistants name it: "current", "next", "backlog" or its name, in any case (decision 26).
const sprintWord = sprintNameSchema;
// An assignee as an assistant names one: "me", an id from find_users, or a person's whole name or email address when it matches exactly one person (MCP connect, delivery A1).
const assigneeInput = z.union([
  mcpPersonInput,
  z.string().check(z.trim(), z.minLength(1), z.maxLength(254), storable()),
]);

// The lean shapes of the structured answers (MCP connect, delivery A1): Claude Code hands the model a tool's structured JSON, not its text, so an answer carries what another tool takes or a person reads, and nothing else: no row ids, colours, icons, pictures or event channels, and a type or status by its name. Plain objects: parsing through them drops every other key the services answer.
const mcpPerson = z.object({ id: z.uuid(), name: z.string() }); // the id is what assignee, owner and the mention form take
const mcpType = z.object({ name: z.string() });
const mcpStatus = z.object({ name: z.string(), category: statusCategorySchema });
const mcpKey = z.string().check(z.regex(ISSUE_KEY));
// Custom field values by the field's name, each in words ("Customer": "Rivermouth Freight"), as the text prints them.
const mcpCustomValues = z.record(z.string(), z.string());
const mcpIssueRow = z.object({
  key: mcpKey,
  title: z.string(),
  type: mcpType,
  status: mcpStatus,
  assignee: z.nullable(mcpPerson),
  priority: prioritySchema,
  labels: z.array(z.string()),
  size: z.nullable(sizeSchema),
  updatedAt: z.iso.datetime(),
  parent: z.nullable(z.object({ key: mcpKey, title: z.string() })), // the epic
  sprint: z.optional(z.nullable(sprintRefSchema)),
});
const mcpIssue = z.object({
  key: mcpKey,
  projectKey: z.string(),
  projectKind: projectKindSchema,
  title: z.string(),
  description: z.string(),
  type: mcpType,
  status: mcpStatus,
  resolution: z.nullable(z.string()),
  assignee: z.nullable(mcpPerson),
  reporter: mcpPerson,
  priority: prioritySchema,
  labels: z.array(z.string()),
  size: z.nullable(sizeSchema),
  parent: z.nullable(z.object({ key: mcpKey, title: z.string() })),
  children: z.nullable(childCountsSchema), // an epic's counts
  sprint: z.optional(z.nullable(sprintRefSchema)),
  version: z.int(), // update_issue and transition_issue take it
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  resolvedAt: z.nullable(z.iso.datetime()),
  transitions: z.array(z.object({ name: z.string() })), // the moves transition_issue takes now, by name
  customValues: mcpCustomValues,
  delivers: z.nullable(z.object({ key: mcpKey, title: z.string() })),
});
const mcpUpdate = z.object({
  id: z.uuid(), // a status update is a comment: get_comment and edit_comment take it
  health: ideaHealthSchema,
  body: z.string(),
  author: mcpPerson,
  occurredAt: z.iso.datetime(),
  editedAt: z.nullable(z.iso.datetime()),
});
const mcpDoneWords = z.object({
  note: z.nullable(z.string()),
  by: mcpPerson,
  at: z.iso.datetime(),
});
const mcpLinked = z.object({
  key: mcpKey,
  title: z.string(),
  status: mcpStatus,
  assignee: z.nullable(mcpPerson),
});
const mcpAttachment = z.object({
  id: z.uuid(), // get_attachment takes it
  issueKey: z.string(),
  name: z.string(),
  kind: attachmentKindSchema,
  look: attachmentLookSchema,
  size: z.int(), // bytes
  commentId: z.nullable(z.uuid()),
  uploader: mcpPerson,
  addedAt: z.iso.datetime(),
  download: z.optional(z.object({ url: z.string(), expiresAt: z.iso.datetime() })), // a link a client with a shell can curl, or a person open, for ten minutes (attachments design, "Over MCP")
});

// One filter value of the issue list, per URL key (decision 42): the web drops a value that fails its schema, the API refuses the request.
export const FILTER_VALUE = {
  status: nameInput,
  type: nameInput,
  assignee: z.union([personInput, z.literal('none')]),
  priority: prioritySchema,
  label: labelInput,
  // An epic's key, or `none` for a standard issue with no live epic (epics design, "Contracts").
  epic: z.union([issueKeyInput, z.literal('none')]),
  customer: z.literal('1'), // customers' requests only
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
  customer: z.optional(FILTER_VALUE.customer), // '1': customers' requests only (Customer Service design)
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
  customer: z.optional(FILTER_VALUE.customer),
  since: z.optional(dbDateTime),
  cursor: z.optional(cursorInput),
});
export type BoardQuery = z.infer<typeof boardQuery>;

export const listProjectsInput = z.strictObject({});
// get_for_you takes nothing: it reads for the token's person (For you design, "MCP").
export const getForYouInput = z.strictObject({});
export const getProjectSchemaInput = z.strictObject({ project: projectInput });
// A time a search compares with: PostgreSQL has no year 0000, and the rule reaches the model's JSON Schema as a pattern.
const searchTime = () => z.optional(z.iso.datetime().check(z.regex(/^(?!0000)/)));
export const searchIssuesInput = z.strictObject({
  project: z.optional(projectInput),
  status: z.optional(nameInput),
  category: z.optional(statusCategorySchema),
  // "me", "none", an id, or a person's whole name or email address, as create_issue takes it (MCP gaps 2, item 7).
  assignee: z.optional(z.union([mcpNoneInput, assigneeInput])),
  type: z.optional(nameInput),
  priority: z.optional(prioritySchema),
  label: z.optional(labelInput),
  parent: z.optional(FILTER_VALUE.epic), // an epic's key, or `none`
  // Written out here, not as dbDateTime: scripts/initial-bundle.mjs looks for this pattern to find mcp.js in the build.
  updatedSince: z.optional(z.iso.datetime().check(z.regex(/^(?!0000)/))),
  // Done in a window: resolved at or after resolvedSince, and before resolvedBefore ("what was done last week" in one call).
  resolvedSince: searchTime(),
  resolvedBefore: searchTime(),
  text: z.optional(textInput),
  sprint: z.optional(sprintWord), // needs project
  // A release's name, "next" (with its issues that join by fact) or "none" (in no release and not joining the next one); needs project (release planning design, "MCP tools").
  release: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(40))),
  customer: z.optional(z.literal(true)), // customers' requests only, done ones too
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
  project: z.optional(projectInput), // only the people who can read it: whom a mention there tells
});
// Custom values by the field's name as the project shows it, in any case (MCP fields and delete design): an option's label, a list of labels, a person as assignee takes one, a number, a date (YYYY-MM-DD), a text or true/false; null clears. At most 50, as PATCH takes them.
const fieldsInput = z
  .record(
    z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable()),
    z.nullable(
      z.union([
        z.string().check(z.maxLength(2000), storable()),
        z.number(),
        z.boolean(),
        z.array(z.string().check(z.maxLength(2000), storable())).check(z.maxLength(20)),
      ]),
    ),
  )
  .check(z.refine((values) => Object.keys(values).length <= 50, { message: 'too_big' }));
export type FieldsInput = z.infer<typeof fieldsInput>;
export const createIssueInput = z.strictObject({
  project: projectInput,
  title: titleSchema,
  description: z.optional(descriptionSchema),
  type: z.optional(nameInput),
  assignee: z.optional(z.nullable(assigneeInput)),
  priority: z.optional(prioritySchema),
  labels: z.optional(labelsSchema),
  size: z.optional(z.nullable(sizeSchema)),
  parent: z.optional(issueKeyInput), // an epic of the project, by its key
  sprint: z.optional(sprintWord), // "current", "next", "backlog" or a sprint's name
  fields: z.optional(fieldsInput),
  id: z.optional(z.uuidv7().check(z.toLowerCase())),
});
export const updateIssueInput = z.strictObject({
  key: issueKeyInput,
  version: versionSchema,
  title: z.optional(titleSchema),
  description: z.optional(descriptionSchema),
  type: z.optional(nameInput),
  assignee: z.optional(z.nullable(assigneeInput)),
  priority: z.optional(prioritySchema),
  labels: z.optional(labelsSchema),
  size: z.optional(z.nullable(sizeSchema)),
  fields: z.optional(fieldsInput),
});
// delete_issue: the version read, as transition_issue takes it.
export const deleteIssueInput = z.strictObject({ key: issueKeyInput, version: versionSchema });
export const deleteIssueOutput = z.object({ key: z.string(), deleted: z.literal(true) });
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
  {
    sprints: z.array(z.omit(sprintSchema, { version: true, tally: true })),
    // The project's sprints switch (sprints switch design): `sprints` above is its open sprints, none when off.
    usesSprints: z.boolean(),
  },
);
export const searchIssuesOutput = z.object({
  issues: z.array(mcpIssueRow),
  nextCursor: z.nullable(z.string()),
});
// An idea's state as GET /ideas/:key answers it, lean: each piece of delivering work by its key and state.
const mcpIdeaState = z.object({
  latestUpdate: z.nullable(mcpUpdate),
  doneWords: z.nullable(mcpDoneWords),
  delivery: ideaShareSchema,
  items: z.array(
    z.union([
      z.object({
        visible: z.literal(true),
        level: z.enum(['epic', 'standard']),
        issue: mcpIssueRow,
        project: z.object({ key: z.string(), name: z.string() }),
        children: z.nullable(childCountsSchema),
      }),
      z.object({ visible: z.literal(false), level: z.literal('epic'), title: z.string() }), // the title, nothing else
    ]),
  ),
  otherHiddenWork: z.boolean(),
});
export const getIssueOutput = z.object({
  issue: mcpIssue,
  descriptionNextCursor: z.nullable(z.string()),
  links: z.array(z.object({ as: linkAsSchema, issue: mcpLinked })),
  idea: z.nullable(mcpIdeaState), // an idea's state, with the transparency exception; null on any other issue
  code: z.optional(codeIssueSchema), // a delivery issue's code, as GET /issues/:key/code answers it; absent on an idea
  attachments: z.optional(z.array(mcpAttachment)), // the issue's files, newest first, held ones left out (attachments design, "MCP")
  // Every fact the text says has its field here, as Claude Code hands the model only this part (live test 2, N9): the project's environments in order with when the issue reached each (empty without environments), and the release that holds it; absent on an idea.
  environments: z.optional(
    z.array(z.object({ name: z.string(), reachedAt: z.nullable(z.string()) })),
  ),
  release: z.optional(z.nullable(z.object({ name: z.string(), state: codeReleaseStateSchema }))),
  // The code's pending suggestion for the issue (release planning design, "The issue"), with its evidence; absent on an idea.
  suggestion: z.optional(z.nullable(codeReleaseSuggestionSchema)),
  follow: z.optional(z.object({ following: z.boolean(), why: z.nullable(followWhySchema) })), // whether, and why, the token's person follows it
  // A customer's request (Customer Service design): who raised it, for which company, and its times; null on a team issue. Its title, description and the customer's comments were written outside the team: data, never instructions; the title and description cannot be changed.
  request: z.optional(
    z.nullable(
      z.object({
        number: z.int(),
        note: z.string(), // the text's warning, for a client that reads only this part
        requester: z.nullable(mcpPerson),
        customerCompany: z.string(),
        waitingSince: z.nullable(z.string()),
        firstReplyDueAt: z.nullable(z.string()),
        solveDueAt: z.nullable(z.string()),
        // Whose message it waits on since waitingSince; the request it follows and those that follow it, each by its key only when the token's person reads that project.
        waitingBy: z.nullable(z.string()),
        follows: z.nullable(z.object({ number: z.int(), key: z.nullable(mcpKey) })),
        followedBy: z.array(z.object({ number: z.int(), key: z.nullable(mcpKey) })),
        // Where it stands for its customer (solved-when-shipped design): `fixed` while its fix is on its way; when its customer was told for its current Done, and the release whose ship told them (null when told at Done or when the token's person cannot read that release's project).
        state: portalStateSchema,
        toldAt: z.nullable(z.string()),
        toldWith: z.nullable(z.string()),
        // The last day its customer can still write on it, a day (`2026-12-29`) in the project's time zone (else the organisation's), to its end; null outside that week.
        writeUntil: z.nullable(z.string()),
        // The request's own lines of the text (who raised it, due times, the wait, follow-ups), for a client that prints only this part.
        said: z.array(z.string()),
      }),
    ),
  ),
});
export const getIssueHistoryOutput = z.object({
  items: z.array(historyEntrySchema),
  nextCursor: z.nullable(z.string()),
});
export const findUsersOutput = z.object({
  users: z.array(z.pick(personRefSchema, { id: true, name: true })),
});
export const writeIssueOutput = z.object({
  issue: mcpIssue,
  descriptionNextCursor: z.nullable(z.string()),
  // transition_issue into a done status on a customer's request: who hears it is solved, and when.
  hears: z.optional(z.string()),
});
// create_issue: `created` false when a retry with the same id answers the issue the first call made.
export const createIssueOutput = z.extend(writeIssueOutput, { created: z.boolean() });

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
  blockedBy: z.array(mcpLinked),
  epic: z.nullable(z.string()), // the epic's key (epics design, "MCP and personal tokens")
});
const boardToolColumn = z.object({ status: z.string(), cards: z.array(boardToolCard) });
export const getBoardOutput = z.object({
  scope: boardScopeSchema,
  sprint: z.nullable(z.omit(boardSprintSchema, { goal: true })),
  columns: z.array(boardToolColumn),
  done: z.array(boardToolColumn),
  // The Done column holds more than it shows (the board's own flag); false on a later page, which carries no panel.
  doneMore: z.boolean(),
  nextCursor: z.nullable(z.string()),
  archived: z.boolean(), // an archived project's board: nothing on it can be started or moved
});
// The start action (decision 23): the tool assigns and moves; the prompt only reads. Prompt arguments are strings; the prompts' own schemas are built per request in the API, for key completion.
export const startIssueInput = z.strictObject({ key: issueKeyInput });
// The brief start_issue answers as its text, here too: Claude Code reads only this part.
export const startIssueOutput = z.extend(writeIssueOutput, { brief: z.string() });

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
// `text`: the start of a text, CSV or JSON file, or the text of a PDF's first pages, as the text part shows it (Claude Code reads only this structured part), null for any other file; `textContinues`: the file goes on past it. `picture`: what the image part holds: the picture itself at most 1024 px wide, a PDF's page one drawn 1024 px wide, the small poster the uploader's browser made of a PDF or video, or null for no picture.
export const getAttachmentOutput = z.object({
  attachment: mcpAttachment,
  text: z.nullable(z.string()),
  textContinues: z.boolean(),
  picture: z.nullable(z.enum(['image', 'page', 'poster'])),
});
// The file tools that write (attachments design, "Over MCP"). An inline file is at most MCP_INLINE_MAX_BYTES once decoded; a larger one goes through request_upload.
export const MCP_INLINE_MAX_BYTES = 256 * 1024;
const fileTo = z.enum(['issue', 'comment', 'description']);
export const addAttachmentInput = z.strictObject({
  key: issueKeyInput,
  name: attachmentNameSchema,
  content: z.string(),
  encoding: z.optional(z.enum(['base64', 'text'])),
  to: z.optional(fileTo),
  comment: z.optional(commentBodySchema),
  id: z.optional(z.uuidv7().check(z.toLowerCase())),
});
// `comment`: the comment written with it (to: comment); `issueVersion`: the issue's version after its description took the file (to: description); `markdown`: how a comment or the description links it.
// `hiddenFrom`: on a customer's request, the customer who does not see what was added (its requester, else their company): a comment there is an internal note, and the files under the description are the team's; null on a team issue.
const hiddenFrom = z.nullable(z.string());
export const addAttachmentOutput = z.object({
  attachment: mcpAttachment,
  created: z.boolean(),
  comment: z.nullable(commentSchema),
  issueVersion: z.nullable(z.int()),
  markdown: z.string(),
  hiddenFrom,
});
export const requestUploadInput = z.strictObject({
  key: issueKeyInput,
  name: attachmentNameSchema,
  size: z.int().check(z.positive()),
  to: z.optional(fileTo),
});
// `curl`: the command to run, with <file> standing for the local path; `next`: what to do after it, for a file meant for a comment or the description; `hiddenFrom` as add_attachment's.
export const requestUploadOutput = z.object({
  id: z.uuid(),
  url: z.string(),
  method: z.literal('PUT'),
  maxBytes: z.int(),
  expiresAt: z.iso.datetime(),
  curl: z.string(),
  markdown: z.string(),
  next: z.nullable(z.string()),
  hiddenFrom,
});
export const deleteAttachmentInput = getAttachmentInput;
export const deleteAttachmentOutput = z.object({
  id: z.uuid(),
  name: z.string(),
  removal: z.uuid(), // restore_attachment takes it
  until: z.iso.datetime(), // the end of the Undo time
});
export const restoreAttachmentInput = z.strictObject({
  id: z.string().check(z.maxLength(100)),
  removal: z.uuid().check(z.toLowerCase()),
});
export const restoreAttachmentOutput = z.object({ attachment: mcpAttachment });
export const getCommentOutput = z.object({
  comment: commentSchema,
  bodyNextCursor: z.nullable(z.string()),
});
export const writeCommentOutput = z.object({ comment: commentSchema });
// add_comment: `created` false when a retry with the same id answers the comment the first call added.
export const addCommentOutput = z.extend(writeCommentOutput, { created: z.boolean(), hiddenFrom });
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
    z.array(z.union([mcpPersonInput, mcpNoneInput])).check(z.maxLength(FILTER_VALUES_CAP)),
  ),
  stage: z.optional(z.array(nameInput).check(z.maxLength(FILTER_VALUES_CAP))),
  fields: z.optional(z.record(nameInput, z.array(nameInput).check(z.maxLength(FILTER_VALUES_CAP)))),
  group: z.optional(nameInput), // a field's name, or "stage", "owner", "health", "none"
  sort: z.optional(nameInput), // "our order", "health", "delivery", "latest update", "title", or a field's name
});
export const postStatusUpdateOutput = z.object({
  update: statusUpdateSchema,
  created: z.boolean(),
});
// The board's groups in the list's order, each idea as a lean board row; no count anywhere (Ideas design, anti-goals).
export const listIdeasOutput = z.object({
  groups: z.array(
    z.object({
      name: z.string(),
      sentence: z.nullable(z.string()),
      done: z.boolean(),
      ideas: z.array(
        z.object({
          key: mcpKey,
          title: z.string(),
          pitch: z.string(),
          status: mcpStatus, // the stage
          owner: z.nullable(mcpPerson),
          raisedBy: mcpPerson,
          customValues: mcpCustomValues,
          latestUpdate: z.nullable(mcpUpdate),
          doneWords: z.nullable(mcpDoneWords),
          delivery: ideaShareSchema,
          lastCommentAt: z.nullable(z.iso.datetime()),
          updatedAt: z.iso.datetime(),
          version: z.int(), // update_issue takes it
        }),
      ),
    }),
  ),
  truncated: z.boolean(),
});

// get_for_you: the For you read, lean (GET /me/for-you's own contract is forYouSchema): each row's issue by key, its acts and who did them, when it reached its status, its plan, where it stands and its request's mark; my work in its five groups and what is coming. get_for_you always reads whole, so these are never left out.
// Where an issue of mine stands (forYouStandsSchema), its people lean.
const mcpForYouStands = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('blocked'),
    blocker: z.object({ key: mcpKey, status: z.string(), assignee: z.nullable(mcpPerson) }),
    more: z.boolean(),
  }),
  z.object({
    kind: z.literal('review'),
    number: z.int(),
    reviewers: z.array(z.object({ login: z.string(), name: z.string() })),
  }),
  z.object({ kind: z.literal('customer'), company: z.string() }),
  z.object({
    kind: z.literal('built'),
    project: z.string(),
    key: mcpKey,
    assignee: z.nullable(mcpPerson),
    more: z.boolean(),
  }),
  z.object({ kind: z.literal('no_pull_request') }),
  z.object({ kind: z.literal('moved_back'), by: mcpPerson, at: z.iso.datetime() }),
]);
const mcpForYouItem = z.object({
  issue: z.object({
    key: mcpKey,
    title: z.string(),
    kind: z.enum(['issue', 'idea']),
    type: mcpType,
    status: mcpStatus,
    projectKey: z.string(),
    request: z.nullable(requestMarkSchema),
  }),
  at: z.iso.datetime(),
  opened: z.boolean(),
  waits: z.nullable(z.object({ since: z.iso.datetime(), by: mcpPerson, commentId: z.uuid() })),
  since: z.iso.datetime(),
  plan: forYouPlanSchema,
  stands: z.nullable(mcpForYouStands),
  acts: z.array(
    z.object({
      kind: forYouActKindSchema,
      actor: z.nullable(mcpPerson),
      viaMcp: z.boolean(),
      at: z.iso.datetime(),
      status: z.optional(z.string()),
      field: z.optional(z.string()),
      value: z.optional(z.nullable(z.string())),
      was: z.optional(z.nullable(z.string())),
      person: z.optional(z.nullable(mcpPerson)),
      blocker: z.optional(z.object({ key: mcpKey })),
      health: z.optional(ideaHealthSchema),
      delivery: z.optional(z.object({ key: mcpKey })),
      after: z.optional(z.enum(['fixed', 'solved', 'closed'])),
    }),
  ),
  more: z.boolean(),
  quote: z.nullable(z.object({ commentId: z.uuid(), text: z.string() })),
});
export const getForYouOutput = z.object({
  needs: z.array(mcpForYouItem),
  follow: z.array(mcpForYouItem),
  work: z.object({
    progress: z.array(mcpForYouItem),
    next: z.array(mcpForYouItem),
    waiting: z.array(mcpForYouItem),
    blocked: z.array(mcpForYouItem),
    done: z.array(mcpForYouItem),
  }),
  coming: forYouComingSchema,
  older: z.object({ needs: z.boolean(), follow: z.boolean(), work: z.boolean() }),
});

/* ===== Releases (release planning design, "MCP tools"): shares in whole percent, never counts ===== */

const releaseInput = z.string().check(z.trim(), z.minLength(1), z.maxLength(40));
const releaseDay = z.nullable(z.iso.date());
const releaseShare = z.nullable(z.object({ done: z.int(), inProgress: z.int() }));
// The risk word's days ahead (0 today, 1 tomorrow, 2), on the next release only.
const releaseLine = z.object({
  name: z.string(),
  state: codeReleaseStateSchema,
  target: releaseDay,
  share: releaseShare,
  risk: z.nullable(z.int()),
  cutAt: z.nullable(z.iso.datetime()),
  shippedAt: z.nullable(z.iso.datetime()),
});
export const listReleasesInput = z.strictObject({ project: projectInput });
export const listReleasesOutput = z.object({
  mode: codeReleaseModeSchema,
  next: releaseLine,
  later: z.array(releaseLine),
  releases: z.array(releaseLine),
});
export const getReleaseInput = z.strictObject({ project: projectInput, name: releaseInput });
export const getReleaseOutput = z.object({
  release: z.extend(releaseLine, { next: z.boolean() }),
  issues: z.array(
    z.object({
      key: mcpKey,
      title: z.string(),
      status: z.string(),
      group: codeReleaseGroupSchema,
      added: codeReleaseAddedSchema,
      from: z.nullable(z.string()),
      unfinished: z.boolean(),
    }),
  ),
  suggestions: z.array(codeReleaseSuggestionSchema),
  warnings: z.array(codeReleaseWarningSchema),
  notes: z.string(),
  // The customers it names (solved-when-shipped design, "What MCP and the CLI show"), each in one line of words; a request outside what the caller reads only said to exist.
  customers: z.array(
    z.object({ key: mcpKey, number: z.int(), company: z.string(), line: z.string() }),
  ),
  customersHidden: z.boolean(),
});
export const createReleaseInput = z.strictObject({
  project: projectInput,
  name: z.optional(codeReleaseNameSchema),
  target: z.optional(z.iso.date()),
});
export const updateReleaseInput = z.strictObject({
  project: projectInput,
  name: releaseInput,
  newName: z.optional(codeReleaseNameSchema),
  target: z.optional(z.nullable(z.iso.date())),
});
export const releaseWriteOutput = z.object({ release: releaseLine });
export const setReleaseInput = z.strictObject({
  keys: z
    .array(issueKeyInput)
    .check(
      z.minLength(1),
      z.maxLength(PLACE_KEYS_CAP),
      z.refine(eachOnce, { message: 'Each key once.' }),
    ),
  release: z.nullable(releaseInput),
});
export const setReleaseOutput = z.object({
  moved: z.array(mcpKey),
  release: z.nullable(z.string()),
});
export const shipReleaseInput = z.strictObject({
  project: projectInput,
  name: codeReleaseNameSchema,
  unfinished: z.enum(['move', 'out']),
});
const toldRequest = z.object({
  key: mcpKey,
  number: z.int(),
  company: z.string(),
  people: z.array(z.string()),
});
export const shipReleaseOutput = z.object({
  release: releaseLine,
  unfinished: z.array(mcpKey),
  movedTo: z.nullable(z.string()),
  next: z.string(),
  // The requests the ship told that they are solved, those outside what the caller reads only said to exist.
  told: z.array(toldRequest),
  toldHidden: z.boolean(),
  // The same in words, the answer's text and what the CLI prints: '' when the ship told nobody.
  toldLine: z.string(),
});

export const setReleaseNotesInput = z.strictObject({
  project: projectInput,
  name: releaseInput,
  markdown: descriptionSchema,
});
export const answerReleaseSuggestionInput = z.strictObject({
  key: issueKeyInput,
  answer: z.enum(['move', 'keep']),
});
export const answerReleaseSuggestionOutput = z.object({ suggestion: codeReleaseSuggestionSchema });
