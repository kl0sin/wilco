import * as z from 'zod/mini';
import {
  issueTypeSchema,
  projectKeySchema,
  projectKindSchema,
  statusSchema,
  storable,
  transitionSchema,
} from './projects.js';
import { personRefSchema } from './access.js';
import { issueRequestSchema, requestMarkSchema } from './requests.js';
import { lowerMentionIds } from './mentions.js';

// A project key, a dash and a number without leading zeros.
export const ISSUE_KEY = /^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$/;

export const prioritySchema = z.enum(['highest', 'high', 'medium', 'low', 'lowest']);
export type Priority = z.infer<typeof prioritySchema>;
export const sizeSchema = z.enum(['XS', 'S', 'M', 'L', 'XL']);
export type Size = z.infer<typeof sizeSchema>;
export const viaSchema = z.enum([
  'web',
  'api',
  'mcp',
  'email',
  'form',
  'automation',
  'import',
  'portal',
]);
export type Via = z.infer<typeof viaSchema>;

// Ids in a body are compared with the lower-case ids the database answers.
const idSchema = z.uuid().check(z.toLowerCase());
export const titleSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(255), storable());
// A mention's id is stored in lower case, as every reader looks for it (mentions.ts).
export const descriptionSchema = z
  .string()
  .check(z.maxLength(50_000), storable(), z.overwrite(lowerMentionIds));
export const labelsSchema = z
  .array(z.string().check(z.trim(), z.minLength(1), z.maxLength(50), storable()))
  .check(z.maxLength(20));
export const versionSchema = z.int().check(z.positive());

// The five epic colours, in the order they are given (design 2026-11-26-wilco-epics).
export const EPIC_COLORS = ['indigo', 'violet', 'plum', 'olive', 'moss'] as const;
export const epicColorSchema = z.enum(EPIC_COLORS);
export type EpicColor = z.infer<typeof epicColorSchema>;

// An issue's epic as every row, card and page draws it: the tag's key, name and colour.
export const epicRefSchema = z.object({
  key: z.string().check(z.regex(ISSUE_KEY)),
  title: z.string(),
  color: epicColorSchema,
});
export type EpicRef = z.infer<typeof epicRefSchema>;

// An epic's live children by status category: counts, which the web draws as shares only.
export const childCountsSchema = z.object({ todo: z.int(), inProgress: z.int(), done: z.int() });
export type ChildCounts = z.infer<typeof childCountsSchema>;

// A stored custom value; its shape per field type is the API's to check (decision 21).
const customText = z.string().check(z.maxLength(2000), storable());
export const customValueSchema = z.union([
  customText,
  z.number(),
  z.boolean(),
  // Option ids of a multi-select; each one storable too, so a NUL never reaches the jsonb column (a 500).
  z.array(customText).check(z.maxLength(20)),
]);
export type CustomValue = z.infer<typeof customValueSchema>;
// Field ids to values, null clears; at most 50 at once. Unlike the `id` of settings.ts, the keys are not lower-cased here (a record's key schema checks, it does not rewrite keys): IssueService lower-cases them and refuses a key repeated after that (Task 12).
export const customValuesPatchSchema = z
  .record(z.uuid(), z.nullable(customValueSchema))
  .check(z.refine((values) => Object.keys(values).length <= 50, { message: 'too_big' }));

export const createIssueSchema = z.strictObject({
  id: z.optional(z.uuidv7().check(z.toLowerCase())),
  title: titleSchema,
  description: z.optional(descriptionSchema),
  typeId: z.optional(idSchema),
  assigneeId: z.optional(z.nullable(idSchema)),
  priority: z.optional(prioritySchema),
  labels: z.optional(labelsSchema),
  size: z.optional(z.nullable(sizeSchema)),
  parentId: z.optional(idSchema), // an epic of the project (epics design, "The rule")
  customValues: z.optional(customValuesPatchSchema), // checked as an update's against the type it is made with (MCP fields and delete design)
});
export type CreateIssue = z.infer<typeof createIssueSchema>;

// A parent is never changed by an update: it moves through the order (epics design, "Where a parent change is written").
export const updateIssueSchema = z.extend(
  z.partial(z.omit(createIssueSchema, { id: true, parentId: true })),
  {
    version: versionSchema,
    epicColor: z.optional(epicColorSchema),
  },
);
export type UpdateIssue = z.infer<typeof updateIssueSchema>;

export const transitionIssueSchema = z.strictObject({
  version: versionSchema,
  toStatusId: idSchema,
  resolution: z.optional(z.string().check(z.minLength(1))),
  note: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(2000), storable())),
});
export type TransitionIssue = z.infer<typeof transitionIssueSchema>;

// The open sprint an issue is in (decision 24). An ended sprint reads as none.
export const sprintRefSchema = z.object({ number: z.int().check(z.positive()), name: z.string() });
export type SprintRef = z.infer<typeof sprintRefSchema>;

export const issueSchema = z.object({
  id: z.uuid(),
  key: z.string().check(z.regex(ISSUE_KEY)),
  projectKey: projectKeySchema,
  title: z.string(),
  description: z.string(),
  type: issueTypeSchema,
  status: statusSchema,
  resolution: z.nullable(z.string()),
  assignee: z.nullable(personRefSchema),
  reporter: personRefSchema,
  priority: prioritySchema,
  labels: z.array(z.string()),
  size: z.nullable(sizeSchema),
  parentId: z.nullable(z.uuid()), // the live epic's id, by the read rule
  parent: z.nullable(epicRefSchema), // the live epic, by the read rule
  epicColor: z.nullable(epicColorSchema), // an epic's colour; null for a standard issue
  children: z.nullable(childCountsSchema), // an epic's counts; null for a standard issue
  // A live epic of a delivery project: how many of the repositories its project uses hold its branch (the rows of its Code card), so the page holds the card's room from the first paint; absent on any other issue.
  epicBranches: z.optional(z.int().check(z.nonnegative())),
  // Optional only while the web's fixtures are older than this field; the API always sends it (decision 24).
  sprint: z.optional(z.nullable(sprintRefSchema)),
  // The ended sprint the issue still points at, null otherwise: a done issue stays in the sprint it was finished in (P2A decision 38), and its Details name it with "· ended" (flow scan 2026-12-18); an open one there is in the backlog (decision 18). `sprint` keeps meaning the open sprint. Optional as `sprint` is: the API always sends it.
  endedSprint: z.optional(z.nullable(sprintRefSchema)),
  version: z.int(),
  createdVia: viaSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  resolvedAt: z.nullable(z.iso.datetime()),
  transitions: z.array(transitionSchema), // the moves allowed from the current status, by the position of their target
  customValues: z.record(z.uuid(), customValueSchema), // the values of the fields shown for this issue (decision 24)
  projectKind: projectKindSchema, // so the issue page knows an idea without another read (Ideas design, "Changed contracts")
  // The idea this issue's own counting delivers link builds (Ideas design, "The delivers link", rule 4); null on a child of an attached epic, and for a reader who may not read the board.
  delivers: z.nullable(z.object({ key: z.string().check(z.regex(ISSUE_KEY)), title: z.string() })),
  // A customer's request (Customer Service design): what they sent and its times; null on a team issue. Optional while the web's fixtures are older; the API always sends it.
  request: z.optional(z.nullable(issueRequestSchema)),
  // The request's mark, as list rows carry it; null on a team issue.
  customer: z.optional(z.nullable(requestMarkSchema)),
});
export type Issue = z.infer<typeof issueSchema>;

export const issueListItemSchema = z.pick(issueSchema, {
  id: true,
  key: true,
  title: true,
  type: true,
  status: true,
  assignee: true,
  priority: true,
  labels: true, // as the issue stores them, in its order: the board's cards and the backlog's rows draw them
  size: true,
  updatedAt: true,
  parent: true,
  sprint: true, // the open sprint the row is in, null in the backlog
  epicColor: true, // so an epic's own row draws its own tag
  customer: true, // a request's mark: the list, the board's cards and the backlog's rows
});
export type IssueListItem = z.infer<typeof issueListItemSchema>;

// Who deleted an issue and when, from the issue's own columns (deleted issues design).
export const deletionSchema = z.object({ at: z.iso.datetime(), by: personRefSchema });
export type Deletion = z.infer<typeof deletionSchema>;

// One deleted issue as an Admin reads it: the issue as `GET /issues/:key` would answer it, its deletion, and whether a restore can go ahead now (false only when its status or type was retired after the delete: `restore_retired`).
export const deletedIssueSchema = z.extend(issueSchema, {
  deleted: deletionSchema,
  restorable: z.boolean(),
});
export type DeletedIssue = z.infer<typeof deletedIssueSchema>;

// A row of a project's deleted issues. It draws the type glyph as the issue list's row does, an epic's in its own colour, so it carries `epicColor`.
export const deletedIssueItemSchema = z.extend(
  z.pick(issueSchema, { id: true, key: true, title: true, type: true, epicColor: true }),
  { deleted: deletionSchema, restorable: z.boolean() },
);
export type DeletedIssueItem = z.infer<typeof deletedIssueItemSchema>;
export const deletedIssueListSchema = z.object({
  items: z.array(deletedIssueItemSchema),
  nextCursor: z.nullable(z.string()),
});
export type DeletedIssueList = z.infer<typeof deletedIssueListSchema>;
export const issueListSchema = z.object({
  items: z.array(
    z.extend(issueListItemSchema, {
      // An epic's counts, on the issue list's rows only (`GET /projects/:key/issues`), so the issue's loading picture draws the share its header will (minors round 5); absent on a standard issue's row. Nullable as the issue's own, so an issue stands for its row.
      children: z.optional(z.nullable(childCountsSchema)),
    }),
  ),
  nextCursor: z.nullable(z.string()),
});
export type IssueList = z.infer<typeof issueListSchema>;

// How a link reads from one of its issues (links design, "Data"): defined here because the history change names it, and re-exported from links.ts.
export const linkAsSchema = z.enum([
  'blocked_by',
  'blocks',
  'duplicates',
  'duplicated_by',
  'relates',
  // A delivery issue builds an idea; the idea reads it as delivered by (Ideas design, "The delivers link").
  'delivers',
  'delivered_by',
]);
export type LinkAs = z.infer<typeof linkAsSchema>;

export const historyChangeSchema = z.object({
  kind: z.enum([
    'created',
    'field_changed',
    'transitioned',
    'deleted',
    'restored',
    'link_added',
    'link_removed',
    'attachment_added', // newId the attachment's id, newDisplay its name (attachments design)
    'attachment_removed', // oldId the attachment's id, oldDisplay its name
    'request_told', // the customer was told the request is finished (`told`)
    'request_settled', // the team said a customer's message needs no answer
  ]),
  field: z.nullable(z.string()),
  oldId: z.nullable(z.string()),
  newId: z.nullable(z.string()),
  oldDisplay: z.nullable(z.string()),
  newDisplay: z.nullable(z.string()),
  note: z.optional(z.string()),
  fieldName: z.optional(z.string()), // the current name of a custom field, for a change whose field is a field id
  // Set on the two link kinds only: the wording from this issue's side and the other end's current key and title, read for a reader who may see it.
  link: z.optional(
    z.object({ as: linkAsSchema, issue: z.object({ key: z.string(), title: z.string() }) }),
  ),
  // Set on a `parent` change only: each epic as it is now while it is still a live epic, else absent (the key is in the display).
  oldEpic: z.optional(z.nullable(epicRefSchema)),
  newEpic: z.optional(z.nullable(epicRefSchema)),
  // Set on a `request_told` change only (solved-when-shipped design): the release whose ship told it while the reader may read its project, else null; who got the email; whether it was closed.
  told: z.optional(
    z.object({ release: z.nullable(z.string()), people: z.array(z.string()), closed: z.boolean() }),
  ),
  // Set on a `request_settled` change only: true when it took back an earlier "Nothing to answer".
  undo: z.optional(z.boolean()),
});
export type HistoryChange = z.infer<typeof historyChangeSchema>;
export const historyEntrySchema = z.object({
  requestId: z.uuid(),
  occurredAt: z.iso.datetime(),
  actor: z.nullable(personRefSchema),
  via: viaSchema,
  clientName: z.nullable(z.string()),
  changes: z.array(historyChangeSchema),
  // A rule's move (code rules design, decision 6): the rule by id and its short name, and what made it work, both as they were then. Absent on every other entry.
  rule: z.optional(z.object({ id: z.string(), name: z.string() })),
  cause: z.optional(
    z.object({
      trigger: z.string(),
      repository: z.nullable(z.string()),
      number: z.nullable(z.int()),
      title: z.nullable(z.string()),
      url: z.nullable(z.string()),
      login: z.nullable(z.string()),
      branch: z.nullable(z.string()),
      environment: z.nullable(z.string()),
      sha: z.nullable(z.string()),
    }),
  ),
});
export type HistoryEntry = z.infer<typeof historyEntrySchema>;
export const historyPageSchema = z.object({
  items: z.array(historyEntrySchema),
  nextCursor: z.nullable(z.string()),
});
export type HistoryPage = z.infer<typeof historyPageSchema>;

// `GET /projects/:key/epics`: the project's open epics, and done ones with an open child, in the one order, each with its counts.
export const epicSummarySchema = z.extend(epicRefSchema, {
  status: statusSchema,
  children: childCountsSchema,
});
export type EpicSummary = z.infer<typeof epicSummarySchema>;
export const epicListSchema = z.object({
  items: z.array(epicSummarySchema),
  nextCursor: z.nullable(z.string()),
});
export type EpicList = z.infer<typeof epicListSchema>;
