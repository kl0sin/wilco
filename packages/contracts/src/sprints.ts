import * as z from 'zod/mini';
import { ISSUE_KEY, epicRefSchema, sprintRefSchema } from './issues.js';
import { storable } from './projects.js';

// A calendar day as `YYYY-MM-DD`: sprints have days, not times (decision 12).
export const isoDateSchema = z.iso.date();
// A time PostgreSQL can store: it has no year 0000, which would fail the query instead of the parse. The rule reaches a model's JSON Schema as a pattern.
export const dbDateTime = z.iso.datetime().check(z.regex(/^(?!0000)/));
export const SPRINT_WEEKS_MAX = 4;
export const OPEN_SPRINTS_CAP = 10;
export const PLACE_KEYS_CAP = 50;
// A sprint number as text, in a path or a query: plain digits, no leading zero, at most nine (M3 decision 4).
export const SPRINT_NUMBER = /^[1-9][0-9]{0,8}$/;
// A sprint number as the path takes it (nine digits), so no body or query reaches the integer column out of range.
export const sprintNumberSchema = z.int().check(z.positive(), z.maximum(999_999_999));
// Each key once (decision 41); the keys are compared as they parsed, so a schema that upper-cases first compares the upper-cased keys.
export const eachOnce = <T>(list: readonly T[]) => new Set(list).size === list.length;

export const sprintNameSchema = z
  .string()
  .check(z.trim(), z.minLength(1), z.maxLength(60), storable());
export const sprintGoalSchema = z.string().check(z.trim(), z.maxLength(200), storable());

// How many of a sprint's live issues have each size, and how many have none: a tally, never a sum and never points (decision 25).
export const sizeTallySchema = z.object({
  XS: z.int(),
  S: z.int(),
  M: z.int(),
  L: z.int(),
  XL: z.int(),
  none: z.int(),
});
export type SizeTally = z.infer<typeof sizeTallySchema>;

export const sprintSchema = z.object({
  number: sprintNumberSchema,
  name: z.string(),
  goal: z.string(),
  startDate: isoDateSchema,
  endDate: isoDateSchema, // the last day, inclusive
  state: z.enum(['active', 'planned']),
  version: z.int(),
  tally: sizeTallySchema,
});
export type Sprint = z.infer<typeof sprintSchema>;

export const sprintListSchema = z.object({
  today: isoDateSchema, // the organisation's day, so the web draws the meter on the server's date
  sprints: z.array(sprintSchema), // the open ones by start date: at most one active, then the planned
  lastEnded: z.nullable(
    z.object({ number: sprintNumberSchema, name: z.string(), endDate: isoDateSchema }),
  ),
  // The ended sprints `GET /projects/:key/sprints?ended=N` asks for by number (none otherwise), to name the one an address or a saved view keeps ("Sprint 1 · ended", flow scan 2026-12-18; minors round 3); never offered as a choice. Optional only while older fixtures lack it; the API always sends it.
  ended: z.optional(z.array(z.object({ number: sprintNumberSchema, name: z.string() }))),
});
export type SprintList = z.infer<typeof sprintListSchema>;

export const createSprintSchema = z.strictObject({
  name: z.optional(sprintNameSchema),
  goal: z.optional(sprintGoalSchema),
  startDate: z.optional(isoDateSchema), // the first open sprint only; later ones start the day after the last ends (decision 13)
  weeks: z.optional(z.int().check(z.minimum(1), z.maximum(SPRINT_WEEKS_MAX))),
});
export type CreateSprint = z.infer<typeof createSprintSchema>;

export const changeSprintSchema = z.strictObject({
  version: z.int().check(z.positive()),
  name: z.optional(sprintNameSchema),
  goal: z.optional(sprintGoalSchema),
  startDate: z.optional(isoDateSchema),
  endDate: z.optional(isoDateSchema),
});
export type ChangeSprint = z.infer<typeof changeSprintSchema>;

const issueKey = z.string().check(z.regex(ISSUE_KEY));
const places = (body: {
  before?: string | undefined;
  after?: string | undefined;
  at?: string | undefined;
}) => [body.before, body.after, body.at].filter((place) => place !== undefined).length;

// Moves issues within the project's one order and, with `sprint`, into a sprint (its number) or the backlog (null), and with `parent` into an epic or out of one. Without a place the order is kept; `at` names an end of the target list, so it needs `sprint` (decisions 3, 4).
export const placeIssuesSchema = z
  .strictObject({
    keys: z
      .array(issueKey)
      .check(
        z.minLength(1),
        z.maxLength(PLACE_KEYS_CAP),
        z.refine(eachOnce, { message: 'Each key once.' }),
      ),
    sprint: z.optional(z.nullable(sprintNumberSchema)),
    before: z.optional(issueKey),
    after: z.optional(issueKey),
    at: z.optional(z.enum(['top', 'bottom'])),
    // An epic's key, or null to take the issues out of their epic; absent leaves the parent as it is (epics design).
    parent: z.optional(z.nullable(issueKey)),
  })
  .check(
    z.refine((body) => places(body) <= 1, { message: 'One place at most.', path: ['before'] }),
    z.refine((body) => body.at === undefined || body.sprint !== undefined, {
      message: 'A list end needs its list.',
      path: ['at'],
    }),
  );
export type PlaceIssues = z.infer<typeof placeIssuesSchema>;
export type Place = Pick<PlaceIssues, 'before' | 'after' | 'at'>;

export const placedIssuesSchema = z.object({
  issues: z.array(
    z.object({
      key: issueKey,
      sprint: z.nullable(sprintRefSchema),
      parent: z.nullable(epicRefSchema),
    }),
  ),
});
export type PlacedIssues = z.infer<typeof placedIssuesSchema>;
// What `POST /projects/:key/order` answers: the issues, and the move an Undo names (one key only; null for a block or when nothing was written). The MCP tool keeps placedIssuesSchema.
export const orderPlacedSchema = z.extend(placedIssuesSchema, { move: z.nullable(z.uuid()) });
export type OrderPlaced = z.infer<typeof orderPlacedSchema>;
