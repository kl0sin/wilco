import * as z from 'zod/mini';

// Two to ten upper-case letters and digits, starting with a letter. The database checks the same pattern.
export const PROJECT_KEY = /^[A-Z][A-Z0-9]{1,9}$/;
export const projectKeySchema = z.string().check(z.regex(PROJECT_KEY));

export const templateNameSchema = z.enum(['software', 'simple']);
export type TemplateName = z.infer<typeof templateNameSchema>;

export const statusCategorySchema = z.enum(['todo', 'in_progress', 'done']);
export type StatusCategory = z.infer<typeof statusCategorySchema>;

export const createProjectSchema = z.strictObject({
  key: projectKeySchema,
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(100)),
  template: templateNameSchema,
});
export type CreateProject = z.infer<typeof createProjectSchema>;

export const projectSchema = z.object({ id: z.uuid(), key: projectKeySchema, name: z.string() });
export type Project = z.infer<typeof projectSchema>;

export const projectListItemSchema = z.extend(projectSchema, {
  openIssueCount: z.int().check(z.minimum(0)),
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
});
export type ProjectDetail = z.infer<typeof projectDetailSchema>;
