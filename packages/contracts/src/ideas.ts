import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import { commentSchema, ideaHealthSchema, updateBodySchema } from './comments.js';
import { childCountsSchema, customValueSchema, issueListItemSchema } from './issues.js';
import { customFieldSchema, statusSchema } from './projects.js';
import { fieldNameSchema, newOptionSchema } from './settings.js';

// The Ideas board (design 2026-11-27-wilco-ideas, "Contracts"). comments.ts holds the health and the update's body rule; this file imports it, never the other way.

// What each of the template's eleven fields is for, stored per project, so nothing finds a field by its name.
export const fieldRoleSchema = z.enum([
  'horizon',
  'impact',
  'effort',
  'category',
  'confidence',
  'area',
  'segments',
  'customers',
  'goal',
  'start',
  'target',
]);
export type FieldRole = z.infer<typeof fieldRoleSchema>;
export const horizonRoleSchema = z.enum(['now', 'next', 'later']);
export type HorizonRole = z.infer<typeof horizonRoleSchema>;

// A status update: a comment whose health is set.
export const statusUpdateSchema = z.extend(commentSchema, { health: ideaHealthSchema });
export type StatusUpdate = z.infer<typeof statusUpdateSchema>;
export const postUpdateSchema = z.strictObject({
  id: z.optional(z.uuidv7().check(z.toLowerCase())), // a retry of a live update with the same health and body answers it
  health: ideaHealthSchema,
  body: z._default(updateBodySchema, ''),
});
export type PostUpdate = z.infer<typeof postUpdateSchema>;
export const statusUpdatesSchema = z.object({
  items: z.array(statusUpdateSchema),
  nextCursor: z.nullable(z.string()),
});
export type StatusUpdates = z.infer<typeof statusUpdatesSchema>;
// GET /issues/:key/updates: newest first, by the update's commented event.
export const statusUpdatesQuery = z.strictObject({
  cursor: z.optional(z.string()),
  limit: z._default(z.coerce.number().check(z.int(), z.minimum(1), z.maximum(50)), 20),
});
export type StatusUpdatesQuery = z.infer<typeof statusUpdatesQuery>;

// An idea's delivery as whole percentages, never counts (the transparency exception).
const percent = z.int().check(z.minimum(0), z.maximum(100));
export const ideaShareSchema = z.object({
  attached: z.boolean(), // any live delivers link, visible or not
  empty: z.boolean(), // attached, but the delivery set has no issue yet
  done: percent,
  inProgress: percent,
  doneWeekAgo: percent,
});
export type IdeaShare = z.infer<typeof ideaShareSchema>;

// One row of the board.
export const ideaRowSchema = z.object({
  key: z.string(),
  title: z.string(),
  pitch: z.string(), // the description's first paragraph, plain, at most 280 characters
  status: statusSchema, // the stage
  owner: z.nullable(personRefSchema),
  raisedBy: personRefSchema,
  customValues: z.record(z.string(), customValueSchema),
  latestUpdate: z.nullable(
    z.pick(statusUpdateSchema, {
      id: true,
      health: true,
      body: true,
      author: true,
      occurredAt: true,
      editedAt: true,
    }),
  ),
  // A done idea's transition note, signed by whoever moved it.
  doneWords: z.nullable(
    z.object({ note: z.nullable(z.string()), by: personRefSchema, at: z.iso.datetime() }),
  ),
  delivery: ideaShareSchema,
  lastCommentAt: z.nullable(z.iso.datetime()),
  updatedAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  version: z.int(), // for editing a field in place
});
export type IdeaRow = z.infer<typeof ideaRowSchema>;

export const BUILT_IN_COLUMNS = [
  'health',
  'update',
  'delivery',
  'owner',
  'stage',
  'raised',
  'comment',
  'updated',
] as const;
export const columnIdSchema = z.union([
  z.enum(BUILT_IN_COLUMNS),
  z.templateLiteral(['field:', z.uuid()]),
]);
export type ColumnId = z.infer<typeof columnIdSchema>;
export const boardViewSchema = z.object({
  columns: z.array(columnIdSchema).check(z.maxLength(60)),
  group: z.string(), // 'stage' | 'owner' | 'health' | 'none' | 'field:<uuid>' of a select or person field
  sort: z.string(), // 'rank' | 'health' | 'delivery' | 'update' | 'title' | 'updated' | 'field:<uuid>' with an optional ':reverse'
});
export type BoardView = z.infer<typeof boardViewSchema>;
// PUT /ideas/view and /ideas/view/default: a malformed id is refused (422); the service drops ids of fields not shown in Ideas (Ideas design, "Data").
const fieldRef = z.templateLiteral(['field:', z.uuid()]);
export const putBoardViewSchema = z.strictObject({
  columns: boardViewSchema.shape.columns,
  group: z.union([z.enum(['stage', 'owner', 'health', 'none']), fieldRef]),
  sort: z.union([
    z.enum(['rank', 'health', 'delivery', 'update', 'title', 'updated']),
    fieldRef,
    z.templateLiteral(['field:', z.uuid(), ':reverse']),
  ]),
});
export type PutBoardView = z.infer<typeof putBoardViewSchema>;
// The view the list draws for a person, and whether it is their own row.
export const shownViewSchema = z.extend(boardViewSchema, { mine: z.boolean() });
export type ShownView = z.infer<typeof shownViewSchema>;
export const boardFieldSchema = z.extend(customFieldSchema, {
  look: z.nullable(z.literal('scale')),
  role: z.nullable(fieldRoleSchema), // the eleven roles of the template, null for a field added from the board
  optionRoles: z.record(z.string(), horizonRoleSchema), // {} unless the horizon field
  shared: z.boolean(), // set up in another project (a custom_field_project row there, switched on or off): its name and options are an Admin's
  // The names of those other projects, only in the board read and only when the reader may read every one of them; else [] (no project name reaches a reader who cannot read that project), and Columns says "another project".
  sharedWith: z.array(z.string()),
});
export type BoardField = z.infer<typeof boardFieldSchema>;
export const ideasBoardSchema = z.object({
  project: z.object({ key: z.string(), name: z.string(), archived: z.boolean() }),
  you: z.object({ onBoard: z.boolean(), admin: z.boolean() }),
  statuses: z.array(statusSchema),
  fields: z.array(boardFieldSchema),
  view: shownViewSchema,
  boardView: boardViewSchema,
  items: z.array(ideaRowSchema), // in the one order (rank): "Our order" is the answer's order
  truncated: z.boolean(),
  // The people the rows' person field values name, among the board's readers (its people): a person field holds an id only, and the row draws a name. Never the board's whole people.
  people: z.array(personRefSchema),
});
export type IdeasBoard = z.infer<typeof ideasBoardSchema>;

// GET /ideas/places (Ideas per project design, "The API", delivery 3): the Ideas the caller reads, the organisation's first (archived too, as `/ideas` draws its archived state), then each project's live one by its project's name; who reads each, in the words the web says ("organisation" for the organisation's, "project" for a project's, read by its project's readers), and its newest live status update. `startable`: the live projects the caller administers that have no live Ideas. No count.
export const ideasPlacesSchema = z.object({
  places: z.array(
    z.object({
      key: z.string(),
      parentKey: z.nullable(z.string()),
      name: z.string(),
      readers: z.enum(['organisation', 'project']),
      latest: z.nullable(z.object({ by: personRefSchema, at: z.iso.datetime() })),
    }),
  ),
  startable: z.array(z.object({ key: z.string(), name: z.string() })),
});
export type IdeasPlaces = z.infer<typeof ideasPlacesSchema>;

// An idea's delivery as the page draws it, with the transparency exception.
export const deliveryItemSchema = z.union([
  z.object({
    visible: z.literal(true),
    level: z.enum(['epic', 'standard']),
    issue: issueListItemSchema,
    project: z.object({ key: z.string(), name: z.string() }),
    children: z.nullable(childCountsSchema),
    linkId: z.uuid(),
  }),
  z.object({ visible: z.literal(false), level: z.literal('epic'), title: z.string() }), // the title, nothing else
]);
export type DeliveryItem = z.infer<typeof deliveryItemSchema>;
export const ideaStateSchema = z.object({
  latestUpdate: ideaRowSchema.shape.latestUpdate,
  doneWords: ideaRowSchema.shape.doneWords,
  delivery: ideaShareSchema,
  items: z.array(deliveryItemSchema),
  otherHiddenWork: z.boolean(),
});
export type IdeaState = z.infer<typeof ideaStateSchema>;

// A field added from the board: six kinds, no checkbox, no look (Ideas design, "Calls made while writing" 15).
export const createBoardFieldSchema = z.strictObject({
  name: fieldNameSchema,
  type: z.enum(['text', 'number', 'date', 'select', 'multi_select', 'user']),
  options: z.optional(z.array(newOptionSchema).check(z.maxLength(50))),
});
export type CreateBoardField = z.infer<typeof createBoardFieldSchema>;
