import * as z from 'zod/mini';
import { personRefSchema } from './access.js';

// Two to ten upper-case letters and digits, starting with a letter. The database checks the same pattern.
export const PROJECT_KEY = /^[A-Z][A-Z0-9]{1,9}$/;
export const projectKeySchema = z.string().check(z.regex(PROJECT_KEY));

// PostgreSQL stores neither U+0000 nor a lone UTF-16 surrogate (`String.prototype.isWellFormed` false), so free text that carries either is refused here, as `invalid_format`, not by the database.
export const storable = () => z.regex(/^[^\u0000\p{Cs}]*$/u);

export const templateNameSchema = z.enum(['software', 'simple', 'ideas']);
export type TemplateName = z.infer<typeof templateNameSchema>;

export const projectRoleSchema = z.enum(['Viewer', 'Member', 'Admin']);
export type ProjectRole = z.infer<typeof projectRoleSchema>;
// One of a person's projects on People (connect and people design, "Projects"), for an Owner or Admin: where they were active last first.
export const personProjectSchema = z.object({
  key: z.string(),
  name: z.string(),
  role: projectRoleSchema,
});
export type PersonProject = z.infer<typeof personProjectSchema>;
export const personProjectsSchema = z.array(personProjectSchema);
// `organisation_read`: everyone in the organisation reads it; only the people bound to it change it (the Ideas board's, offered for any project).
export const visibilitySchema = z.enum(['organisation', 'organisation_read', 'private']);
export type Visibility = z.infer<typeof visibilitySchema>;
// What a project is for: delivery, as every project before the Ideas board, or the organisation's one Ideas board.
export const projectKindSchema = z.enum(['delivery', 'ideas']);
export type ProjectKind = z.infer<typeof projectKindSchema>;

export const statusCategorySchema = z.enum(['todo', 'in_progress', 'done']);
export type StatusCategory = z.infer<typeof statusCategorySchema>;

export const projectNameSchema = z
  .string()
  .check(z.trim(), z.minLength(1), z.maxLength(100), storable());
// One sentence under the name. The API stores an empty one as null.
export const projectDescriptionSchema = z.string().check(z.trim(), z.maxLength(200), storable());

export const createProjectSchema = z.strictObject({
  key: projectKeySchema,
  name: projectNameSchema,
  template: templateNameSchema,
  description: z.optional(projectDescriptionSchema),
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
  kind: projectKindSchema,
  archivedAt: z.nullable(z.iso.datetime()),
  // The project plans in sprints (sprints switch design): off hides every sprint part and never deletes one. Ideas never has sprints.
  sprints: z.boolean(),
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
  // Customer Service is on: the sidebar shows "Customer requests" without a read of its own. The API always sends it; optional so the web's older fixtures still parse.
  customerService: z.optional(z.boolean()),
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

// The eight palette tokens a status or a select option is drawn with; the glyph's shape is tied to the token (design system 5.1).
export const STATUS_COLOURS = [
  'st-todo',
  'st-reopened',
  'st-progress',
  'st-review',
  'st-readyqa',
  'st-inqa',
  'st-done',
  'st-closed',
] as const;
export const statusColourSchema = z.enum(STATUS_COLOURS);
export type StatusColour = z.infer<typeof statusColourSchema>;
// The tokens whose glyph fits each category (decision 14): rings for to do, partly filled for in progress, checks for done. The first is the default.
export const STATUS_COLOURS_BY_CATEGORY = {
  todo: ['st-todo', 'st-reopened'],
  in_progress: ['st-progress', 'st-review', 'st-readyqa', 'st-inqa'],
  done: ['st-done', 'st-closed'],
} as const satisfies Record<StatusCategory, readonly StatusColour[]>;
// The icons the interface draws.
export const TYPE_ICONS = ['task', 'bug', 'epic', 'idea'] as const;
export const typeIconSchema = z.enum(TYPE_ICONS);
export type TypeIcon = z.infer<typeof typeIconSchema>;
export const typeLevelSchema = z.enum(['epic', 'standard']);

export const CUSTOM_FIELD_TYPES = [
  'text',
  'number',
  'date',
  'checkbox',
  'select',
  'multi_select',
  'user',
] as const;
export const customFieldTypeSchema = z.enum(CUSTOM_FIELD_TYPES);
export type CustomFieldType = z.infer<typeof customFieldTypeSchema>;
export const fieldOptionSchema = z.object({
  id: z.uuid(),
  label: z.string(),
  color: statusColourSchema,
  retired: z.boolean(),
});
export type FieldOption = z.infer<typeof fieldOptionSchema>;
// An organisation's field definition (decision 19).
export const customFieldSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  type: customFieldTypeSchema,
  options: z.array(fieldOptionSchema),
  version: z.int().check(z.positive()),
  retiredAt: z.nullable(z.iso.datetime()),
});
export type CustomField = z.infer<typeof customFieldSchema>;
// A field switched on in a project, as issues show it (decision 24): options include retired ones, flagged; typeIds null for every type.
export const projectFieldSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  type: customFieldTypeSchema,
  options: z.array(fieldOptionSchema),
  required: z.boolean(),
  typeIds: z.nullable(z.array(z.uuid())),
});
export type ProjectField = z.infer<typeof projectFieldSchema>;

export const projectDetailSchema = z.extend(projectSchema, {
  types: z.array(issueTypeSchema),
  statuses: z.array(statusSchema),
  transitions: z.array(transitionSchema),
  fields: z.array(projectFieldSchema),
  configVersion: z.int().check(z.positive()),
  role: projectRoleSchema,
  // Customer Service is on (Customer Service design): the project's "Customer requests" queue shows. Optional while the web's fixtures are older; the API always sends it.
  customerService: z.optional(z.boolean()),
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
// A person of `GET /projects/:key/people`; `disabled` only with `?holders=1`, for a disabled person who still holds live issues here, so a filter finds their issues (flow fixes 2026-12-18).
export const projectPersonSchema = z.extend(personRefSchema, {
  disabled: z.optional(z.literal(true)),
});
export type ProjectPerson = z.infer<typeof projectPersonSchema>;
export const projectPeopleSchema = z.array(projectPersonSchema);
// The distinct labels of a project's live issues, in their most common spelling, sorted, at most LABELS_CAP (decision 46).
export const LABELS_CAP = 200;
export const projectLabelsSchema = z.array(z.string()).check(z.maxLength(LABELS_CAP));
