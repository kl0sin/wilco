import * as z from 'zod/mini';
import {
  issueTypeSchema,
  projectKeySchema,
  statusSchema,
  storable,
  transitionSchema,
} from './projects.js';
import { personRefSchema } from './access.js';

// A project key, a dash and a number without leading zeros.
export const ISSUE_KEY = /^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$/;

export const prioritySchema = z.enum(['highest', 'high', 'medium', 'low', 'lowest']);
export type Priority = z.infer<typeof prioritySchema>;
export const sizeSchema = z.enum(['XS', 'S', 'M', 'L', 'XL']);
export type Size = z.infer<typeof sizeSchema>;
export const viaSchema = z.enum(['web', 'api', 'mcp', 'email', 'form', 'automation', 'import']);
export type Via = z.infer<typeof viaSchema>;

// Ids in a body are compared with the lower-case ids the database answers.
const idSchema = z.uuid().check(z.toLowerCase());
export const titleSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(255), storable());
export const descriptionSchema = z.string().check(z.maxLength(50_000), storable());
export const labelsSchema = z
  .array(z.string().check(z.trim(), z.minLength(1), z.maxLength(50), storable()))
  .check(z.maxLength(20));
export const versionSchema = z.int().check(z.positive());

export const createIssueSchema = z.strictObject({
  id: z.optional(z.uuidv7().check(z.toLowerCase())),
  title: titleSchema,
  description: z.optional(descriptionSchema),
  typeId: z.optional(idSchema),
  assigneeId: z.optional(z.nullable(idSchema)),
  priority: z.optional(prioritySchema),
  labels: z.optional(labelsSchema),
  size: z.optional(z.nullable(sizeSchema)),
});
export type CreateIssue = z.infer<typeof createIssueSchema>;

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
// Field ids to values, null clears; at most 50 at once. Unlike the `id` of settings.ts, the keys are not lower-cased here (a record's key schema checks, it does not rewrite keys): IssueService.update lower-cases them and refuses a key repeated after that (Task 12).
export const customValuesPatchSchema = z
  .record(z.uuid(), z.nullable(customValueSchema))
  .check(z.refine((values) => Object.keys(values).length <= 50, { message: 'too_big' }));

export const updateIssueSchema = z.extend(z.partial(z.omit(createIssueSchema, { id: true })), {
  version: versionSchema,
  customValues: z.optional(customValuesPatchSchema),
});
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
  parentId: z.nullable(z.uuid()),
  // Optional only while the web's fixtures are older than this field; the API always sends it (decision 24).
  sprint: z.optional(z.nullable(sprintRefSchema)),
  version: z.int(),
  createdVia: viaSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  resolvedAt: z.nullable(z.iso.datetime()),
  transitions: z.array(transitionSchema), // the moves allowed from the current status, by the position of their target
  customValues: z.record(z.uuid(), customValueSchema), // the values of the fields shown for this issue (decision 24)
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
});
export type IssueListItem = z.infer<typeof issueListItemSchema>;
export const issueListSchema = z.object({
  items: z.array(issueListItemSchema),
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
});
export type HistoryChange = z.infer<typeof historyChangeSchema>;
export const historyEntrySchema = z.object({
  requestId: z.uuid(),
  occurredAt: z.iso.datetime(),
  actor: z.nullable(personRefSchema),
  via: viaSchema,
  clientName: z.nullable(z.string()),
  changes: z.array(historyChangeSchema),
});
export type HistoryEntry = z.infer<typeof historyEntrySchema>;
export const historyPageSchema = z.object({
  items: z.array(historyEntrySchema),
  nextCursor: z.nullable(z.string()),
});
export type HistoryPage = z.infer<typeof historyPageSchema>;
