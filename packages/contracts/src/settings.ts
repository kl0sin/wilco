import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import { versionSchema } from './issues.js';
import {
  customFieldSchema,
  customFieldTypeSchema,
  projectDescriptionSchema,
  projectDetailSchema,
  projectNameSchema,
  statusCategorySchema,
  statusColourSchema,
  storable,
  typeIconSchema,
  typeLevelSchema,
  visibilitySchema,
} from './projects.js';

// Ids in a body are compared with the lower-case ids the database answers.
const id = z.uuid().check(z.toLowerCase());
// A status, type, resolution or option name (decision 12).
export const configNameSchema = z
  .string()
  .check(z.trim(), z.minLength(1), z.maxLength(50), storable());
export const fieldNameSchema = z
  .string()
  .check(z.trim(), z.minLength(1), z.maxLength(60), storable());
export const resolutionsSchema = z.array(configNameSchema).check(z.maxLength(20));

// Every settings command sends the configuration version it was based on (decision 3).
export const versionedSchema = z.strictObject({ version: versionSchema });
export type Versioned = z.infer<typeof versionedSchema>;

export const updateProjectSchema = z.strictObject({
  version: versionSchema,
  name: z.optional(projectNameSchema),
  description: z.optional(projectDescriptionSchema), // '' clears it
  visibility: z.optional(visibilitySchema),
  // The sprints switch (sprints switch design): its own entry; off is refused while a sprint runs.
  sprints: z.optional(z.boolean()),
});
export type UpdateProject = z.infer<typeof updateProjectSchema>;

export const addTypeSchema = z.strictObject({
  version: versionSchema,
  name: configNameSchema,
  icon: typeIconSchema,
  level: typeLevelSchema,
});
export type AddType = z.infer<typeof addTypeSchema>;
export const changeTypeSchema = z.strictObject({
  version: versionSchema,
  name: z.optional(configNameSchema),
  icon: z.optional(typeIconSchema),
  level: z.optional(typeLevelSchema),
});
export type ChangeType = z.infer<typeof changeTypeSchema>;

export const addStatusSchema = z.strictObject({
  version: versionSchema,
  name: configNameSchema,
  category: statusCategorySchema,
  color: statusColourSchema,
  resolutions: z.optional(resolutionsSchema),
});
export type AddStatus = z.infer<typeof addStatusSchema>;
export const changeStatusSchema = z.strictObject({
  version: versionSchema,
  name: z.optional(configNameSchema),
  category: z.optional(statusCategorySchema),
  color: z.optional(statusColourSchema),
  resolutions: z.optional(resolutionsSchema), // the whole list
});
export type ChangeStatus = z.infer<typeof changeStatusSchema>;

// Retiring a status or type (decision 7): where its issues go, and for a status with resolutions which one.
export const retireSchema = z.strictObject({
  version: versionSchema,
  moveTo: z.optional(id),
  resolution: z.optional(configNameSchema),
});
export type Retire = z.infer<typeof retireSchema>;
// The whole active order (decision 13).
export const reorderSchema = z.strictObject({
  version: versionSchema,
  ids: z.array(id).check(z.minLength(1), z.maxLength(100)),
});
export type Reorder = z.infer<typeof reorderSchema>;

// Per target status: reachable from any status, or from these (decision 11). Every active status once.
export const workflowTargetSchema = z.strictObject({
  toStatusId: id,
  from: z.union([z.literal('any'), z.array(id).check(z.maxLength(100))]),
});
export type WorkflowTarget = z.infer<typeof workflowTargetSchema>;
export const workflowSchema = z.strictObject({
  version: versionSchema,
  targets: z.array(workflowTargetSchema).check(z.minLength(1), z.maxLength(100)),
});
export type Workflow = z.infer<typeof workflowSchema>;

// A project's switch for one organisation field (decision 20).
export const setProjectFieldSchema = z.strictObject({
  version: versionSchema,
  enabled: z.boolean(),
  required: z.boolean(),
  typeIds: z.nullable(z.array(id).check(z.minLength(1), z.maxLength(50))),
});
export type SetProjectField = z.infer<typeof setProjectFieldSchema>;
export const fieldSwitchSchema = z.object({
  field: customFieldSchema,
  enabled: z.boolean(),
  required: z.boolean(),
  typeIds: z.nullable(z.array(z.uuid())),
});
export type FieldSwitch = z.infer<typeof fieldSwitchSchema>;

// What the settings screens read, and what every settings command answers (decision 25).
export const projectSettingsSchema = z.object({
  project: projectDetailSchema,
  inUse: z.object({ statuses: z.array(z.uuid()), types: z.array(z.uuid()) }),
  fields: z.array(fieldSwitchSchema),
});
export type ProjectSettings = z.infer<typeof projectSettingsSchema>;

// The organisation's own settings: its name and the time zone its days ("today", sprint days, the board's days) are counted in. Read by every person with an organisation role, changed by Owners.
// The runtime's spelling of an IANA zone, or undefined when it knows none of that name. The API also asks PostgreSQL, which reads the days, whether it knows the zone.
const runtimeZone = (zone: string): string | undefined => {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
};
export const timeZoneSchema = z.string().check(
  z.maxLength(64),
  z.refine((zone) => runtimeZone(zone) !== undefined),
  z.overwrite((zone) => runtimeZone(zone) ?? zone),
);
export const organisationSchema = z.object({
  name: z.string(),
  timeZone: z.string(), // the zone in use: UTC until one is set
  version: z.number(),
});
export type Organisation = z.infer<typeof organisationSchema>;
export const updateOrganisationSchema = z.strictObject({
  version: versionSchema,
  name: z.optional(projectNameSchema), // the rule a project's name follows
  timeZone: z.optional(timeZoneSchema),
});
export type UpdateOrganisation = z.infer<typeof updateOrganisationSchema>;

// The version wilco runs and the newest release on GitHub, for Owners and Admins (update notice design). `newest` is null when this is the newest, when the check is off or has not succeeded yet; `kind` patch is in the running X.Y line, minor is a newer line. `pinned`: WILCO_IMAGE names a full version (`…:0.1.1`, a digest after it or not), so a pull gets nothing until its tag changes; false when it names a line or another tag; absent when it is unknown (not handed on by 0.1.0's compose.yml, or a bare digest).
export const wilcoVersionSchema = z.object({
  current: z.string(),
  checkedAt: z.nullable(z.iso.datetime()),
  newest: z.nullable(
    z.object({
      version: z.string(),
      url: z.string(),
      publishedAt: z.iso.datetime(),
      kind: z.enum(['patch', 'minor']),
    }),
  ),
  pinned: z.optional(z.boolean()),
});
export type WilcoVersion = z.infer<typeof wilcoVersionSchema>;

// The organisation's field definitions (decision 19).
export const newOptionSchema = z.strictObject({
  label: configNameSchema,
  color: statusColourSchema,
});
export const optionChangeSchema = z.strictObject({
  id: z.optional(id), // absent: a new option
  label: configNameSchema,
  color: statusColourSchema,
  retired: z.boolean(),
});
export const createFieldSchema = z.strictObject({
  name: fieldNameSchema,
  type: customFieldTypeSchema,
  options: z.optional(z.array(newOptionSchema).check(z.maxLength(50))),
});
export type CreateField = z.infer<typeof createFieldSchema>;
export const changeFieldSchema = z.strictObject({
  version: versionSchema,
  name: z.optional(fieldNameSchema),
  options: z.optional(z.array(optionChangeSchema).check(z.maxLength(50))), // every option the field has, in the new order
});
export type ChangeField = z.infer<typeof changeFieldSchema>;
export const customFieldListSchema = z.array(customFieldSchema);

// The changes list (decision 27). Names are looked up when it is read; a subject that is gone reads null.
export const CONFIG_ACTIONS = [
  'project_created',
  'project_updated',
  'project_visibility_changed',
  'project_archived',
  'project_unarchived',
  'issue_type_added',
  'issue_type_changed',
  'issue_type_retired',
  'issue_types_reordered',
  'status_added',
  'status_changed',
  'status_retired',
  'statuses_reordered',
  'workflow_changed',
  'project_field_changed',
  'board_view_default_changed',
  'view_created',
  'view_changed',
  'views_reordered',
  'view_removed',
  'view_restored',
  // Rules that move issues with their code (code rules design, decision 10): a rule changes issues, so a team sees who set it up.
  'code_rule_added',
  'code_rule_changed',
  'code_rule_removed',
  'code_rules_reordered',
  // Customer Service (Customer Service design): who switched it and changed what customers see.
  'customer_service_changed',
  'customer_service_switched',
  // The sprints switch (sprints switch design): `enabled` is the switch after it.
  'project_sprints_changed',
] as const;
export const configActionSchema = z.enum(CONFIG_ACTIONS);
export type ConfigAction = z.infer<typeof configActionSchema>;
export const configChangeSchema = z.object({
  id: z.string(),
  occurredAt: z.iso.datetime(),
  actor: z.nullable(personRefSchema),
  action: configActionSchema,
  subject: z.nullable(z.string()), // the type, status, field, view or code rule it is about, as named now
  movedTo: z.nullable(z.string()), // where a retire moved the issues, as named now
  fields: z.array(z.string()), // which parts changed: name, description, icon, level, color, category, resolutions, enabled, required, typeIds
  from: z.nullable(visibilitySchema),
  to: z.nullable(visibilitySchema),
  enabled: z.nullable(z.boolean()),
  required: z.nullable(z.boolean()), // a field switch's Required after it (project_field_changed); null on every other action
  // The view made the Ideas board's default: column, group and sort ids as stored, and the fields they name, as named now (Ideas design, "API"). Null on every other action.
  view: z.nullable(
    z.object({
      columns: z.array(z.string()),
      group: z.string(),
      sort: z.string(),
      fields: z.record(
        z.string(),
        z.object({ name: z.string(), type: customFieldTypeSchema, scale: z.boolean() }),
      ),
    }),
  ),
});
export type ConfigChange = z.infer<typeof configChangeSchema>;
export const configChangePageSchema = z.object({
  items: z.array(configChangeSchema),
  nextCursor: z.nullable(z.string()),
});
export type ConfigChangePage = z.infer<typeof configChangePageSchema>;
