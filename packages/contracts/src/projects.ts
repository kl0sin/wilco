import * as z from 'zod/mini';
import { personRefSchema } from './access.js';

// Two to ten upper-case letters and digits, starting with a letter. The database checks the same pattern.
export const PROJECT_KEY = /^[A-Z][A-Z0-9]{1,9}$/;
export const projectKeySchema = z.string().check(z.regex(PROJECT_KEY));

// PostgreSQL stores neither U+0000 nor a lone UTF-16 surrogate (`String.prototype.isWellFormed` false), so free text that carries either is refused here, as `invalid_format`, not by the database.
export const storable = () => z.regex(/^[^\u0000\p{Cs}]*$/u);

export const templateNameSchema = z.enum(['software', 'simple']);
export type TemplateName = z.infer<typeof templateNameSchema>;

export const projectRoleSchema = z.enum(['Viewer', 'Member', 'Admin']);
export type ProjectRole = z.infer<typeof projectRoleSchema>;
export const visibilitySchema = z.enum(['organisation', 'private']);
export type Visibility = z.infer<typeof visibilitySchema>;

export const statusCategorySchema = z.enum(['todo', 'in_progress', 'done']);
export type StatusCategory = z.infer<typeof statusCategorySchema>;

export const createProjectSchema = z.strictObject({
  key: projectKeySchema,
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable()),
  template: templateNameSchema,
  // One sentence under the name. The API stores an empty one as null.
  description: z.optional(z.string().check(z.trim(), z.maxLength(200), storable())),
  // Chosen once, here; changing it is project settings (milestone 7). The API takes a missing one as `organisation`.
  visibility: z.optional(visibilitySchema),
});
export type CreateProject = z.infer<typeof createProjectSchema>;

export const projectSchema = z.object({
  id: z.uuid(),
  key: projectKeySchema,
  name: z.string(),
  description: z.nullable(z.string()),
  visibility: visibilitySchema,
});
export type Project = z.infer<typeof projectSchema>;

const count = () => z.int().check(z.minimum(0));
export const ACTIVITY_DAYS = 14;
export const ASSIGNED_CAP = 100;

// No total that grows with the data: only the caller's open issues are counted, and only up to ASSIGNED_CAP (the web shows 99+ for it).
export const projectListItemSchema = z.extend(projectSchema, {
  assignedToMe: count().check(z.maximum(ASSIGNED_CAP)),
  // History rows per UTC day, oldest first; the last entry is today.
  activity: z.array(count()).check(z.length(ACTIVITY_DAYS)),
  lastChangeAt: z.nullable(z.iso.datetime()),
  // Distinct people who wrote history in the last 30 days, most recent first.
  recentActors: z.array(personRefSchema).check(z.maxLength(3)),
  // The caller's effective role here, so the web can hide what the server would refuse.
  role: projectRoleSchema,
});
export type ProjectListItem = z.infer<typeof projectListItemSchema>;
export const projectListSchema = z.array(projectListItemSchema);

export const issueTypeSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  icon: z.string(),
  level: z.enum(['epic', 'standard']),
});
export type IssueType = z.infer<typeof issueTypeSchema>;

// `color` is the name of a palette token, never a colour value.
export const statusSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  category: statusCategorySchema,
  color: z.string(),
  resolutions: z.array(z.string()),
});
export type Status = z.infer<typeof statusSchema>;

// A null `fromStatusId` means from any status.
export const transitionSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  fromStatusId: z.nullable(z.uuid()),
  toStatusId: z.uuid(),
});
export type Transition = z.infer<typeof transitionSchema>;

export const projectDetailSchema = z.extend(projectSchema, {
  types: z.array(issueTypeSchema),
  statuses: z.array(statusSchema),
  transitions: z.array(transitionSchema),
  role: projectRoleSchema,
});
export type ProjectDetail = z.infer<typeof projectDetailSchema>;

// A project's explicit role bindings (decision 40). `email` only for an organisation Owner or Admin (decision 35).
export const projectMemberSchema = z.object({
  person: personRefSchema,
  email: z.optional(z.email()),
  role: projectRoleSchema,
  disabledAt: z.nullable(z.iso.datetime()),
});
export type ProjectMember = z.infer<typeof projectMemberSchema>;
export const projectMemberListSchema = z.array(projectMemberSchema);
export const setProjectMemberSchema = z.strictObject({ role: projectRoleSchema });
export type SetProjectMember = z.infer<typeof setProjectMemberSchema>;

// The people who can read a project, for its assignee picker and filter (decision 20).
export const projectPeopleSchema = z.array(personRefSchema);
// The distinct labels of a project's live issues, in their most common spelling, sorted, at most LABELS_CAP (decision 46).
export const LABELS_CAP = 200;
export const projectLabelsSchema = z.array(z.string()).check(z.maxLength(LABELS_CAP));
