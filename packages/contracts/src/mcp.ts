import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import {
  descriptionSchema,
  historyEntrySchema,
  ISSUE_KEY,
  issueListItemSchema,
  issueSchema,
  labelsSchema,
  prioritySchema,
  sizeSchema,
  titleSchema,
  versionSchema,
} from './issues.js';
import { PROJECT_KEY, projectDetailSchema, statusCategorySchema, storable } from './projects.js';

// Inputs and structured outputs of the nine phase 1 MCP tools. Keys are taken in any case and with spaces around them ("flt-1" is FLT-1); types and statuses by name, people by id or "me".
export const issueKeyInput = z.string().check(z.trim(), z.toUpperCase(), z.regex(ISSUE_KEY));
const projectInput = z.string().check(z.trim(), z.toUpperCase(), z.regex(PROJECT_KEY));
const nameInput = z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable());
const cursorInput = z.string().check(z.minLength(1), z.maxLength(200));
const personInput = z.union([z.literal('me'), z.uuid().check(z.toLowerCase())]);

export const listProjectsInput = z.strictObject({});
export const getProjectSchemaInput = z.strictObject({ project: projectInput });
export const searchIssuesInput = z.strictObject({
  project: z.optional(projectInput),
  status: z.optional(nameInput),
  category: z.optional(statusCategorySchema),
  assignee: z.optional(z.union([personInput, z.literal('none')])),
  type: z.optional(nameInput),
  priority: z.optional(prioritySchema),
  label: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(50), storable())),
  parent: z.optional(issueKeyInput),
  // PostgreSQL has no year 0000; the rule reaches the model's JSON Schema as a pattern.
  updatedSince: z.optional(z.iso.datetime().check(z.regex(/^(?!0000)/))),
  text: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable())),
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

export const listProjectsOutput = z.object({
  projects: z.array(
    z.object({ key: z.string(), name: z.string(), description: z.nullable(z.string()) }),
  ),
});
// The caller's role is the web's hint; an assistant learns its rights from the tools it is offered.
export const getProjectSchemaOutput = z.omit(projectDetailSchema, { role: true });
export const searchIssuesOutput = z.object({
  issues: z.array(issueListItemSchema),
  nextCursor: z.nullable(z.string()),
});
export const getIssueOutput = z.object({
  issue: issueSchema,
  descriptionNextCursor: z.nullable(z.string()),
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
