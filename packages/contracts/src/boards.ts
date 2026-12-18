import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import {
  ISSUE_KEY,
  viaSchema,
  epicRefSchema,
  issueListItemSchema,
  sprintRefSchema,
  transitionIssueSchema,
} from './issues.js';
import { blockerSchema } from './links.js';
import { dbDateTime, isoDateSchema } from './sprints.js';

// Cards a page, and done issues in the side panel (decision 7).
export const BOARD_PAGE = 200;
export const DONE_PANEL_CAP = 30;
// The Kanban view's done window and history strip, in days (decisions 6, 21): the board's own, so the project tiles' ACTIVITY_DAYS can change alone.
export const BOARD_DAYS = 14;

// `sprint`: the active sprint (Scrum); `open`: every open issue (Kanban) (decision 3).
export const boardScopeSchema = z.enum(['sprint', 'open']);
export type BoardScope = z.infer<typeof boardScopeSchema>;

// The newest history row of the issue other than a reorder (decision 9). A null actor is the system (wilco). Any issue_event kind: the web words one it does not know "changed this".
export const lastChangeSchema = z.object({
  kind: z.string(),
  field: z.nullable(z.string()),
  newDisplay: z.nullable(z.string()),
  actor: z.nullable(personRefSchema),
  // The channel, so a card can say "Maja W. · Claude Code" (live updates design, decision 10).
  via: viaSchema,
  clientName: z.nullable(z.string()),
  at: z.iso.datetime(),
});
export type LastChange = z.infer<typeof lastChangeSchema>;

// Whole days in the current status against the project's usual stay there (decision 20).
export const stuckSchema = z.object({ days: z.int(), usualDays: z.int() });
export type Stuck = z.infer<typeof stuckSchema>;

export const boardCardSchema = z.extend(issueListItemSchema, {
  resolution: z.nullable(z.string()),
  lastChange: z.nullable(lastChangeSchema),
  ticks: z.array(isoDateSchema), // days with a change inside the strip's window (decision 21)
  changed: z.boolean(), // changed by someone else since the visit it was compared with (decision 19)
  stuck: z.nullable(stuckSchema),
  blockedBy: z.array(blockerSchema), // the card's open blockers the reader can see, oldest link first; empty for a done card
});
export type BoardCard = z.infer<typeof boardCardSchema>;

export const boardSprintSchema = z.object({
  number: z.int(),
  name: z.string(),
  goal: z.string(),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
});
export type BoardSprint = z.infer<typeof boardSprintSchema>;

export const boardSchema = z.object({
  scope: boardScopeSchema, // the scope served: the one asked for, or the API's choice (decision 3)
  sprint: z.nullable(boardSprintSchema), // the active sprint, on either scope (the scope switch names it: decision 3)
  nextSprint: z.nullable(z.object({ number: z.int(), name: z.string(), startDate: isoDateSchema })), // when none runs (decision 5)
  runsSprints: z.boolean(), // the project has a sprint, running, planned or ended: only then does the web draw the scope switch (flow scan 2026-12-18)
  today: isoDateSchema,
  lastVisit: z.nullable(z.iso.datetime()), // the stored visit; the web keeps it as `since` for the whole page entry (decision 18)
  readAt: z.iso.datetime(), // the database's now() before the cards were read: the web sends it back as the visit's stamp (decision 18)
  changedOutside: z.boolean(), // filters were asked for and an issue of the scope they leave out changed by someone else since the visit (views design); never a count
  cards: z.array(boardCardSchema), // open issues in the one order
  nextCursor: z.nullable(z.string()),
  done: z.array(boardCardSchema), // the panel, first page only; empty on later pages
  doneMore: z.boolean(),
});
export type Board = z.infer<typeof boardSchema>;

const issueKey = z.string().check(z.regex(ISSUE_KEY));
// A drop or a keyboard move (decisions 10 to 12): `fromStatusId` is the status the card showed. A place names one neighbour in the target column; none keeps the rank. A reorder (same status) carries no resolution and no note. `version`, sent only by a drop's Undo, is the one the drop's answer gave: any change since (somebody's move away and back too) refuses the move back as `status_changed`.
export const boardMoveSchema = z
  .strictObject({
    key: issueKey,
    version: z.optional(transitionIssueSchema.shape.version),
    fromStatusId: transitionIssueSchema.shape.toStatusId,
    toStatusId: transitionIssueSchema.shape.toStatusId,
    before: z.optional(issueKey),
    after: z.optional(issueKey),
    resolution: transitionIssueSchema.shape.resolution,
    note: transitionIssueSchema.shape.note,
  })
  .check(
    z.refine((body) => body.before === undefined || body.after === undefined, {
      message: 'One place at most.',
      path: ['before'],
    }),
    z.refine((body) => body.before !== body.key && body.after !== body.key, {
      message: 'A card is not its own neighbour.',
      path: ['after'],
    }),
    z.refine(
      (body) =>
        body.fromStatusId !== body.toStatusId ||
        (body.resolution === undefined && body.note === undefined),
      { message: 'A reorder has no resolution and no note.', path: ['note'] },
    ),
    // The same status and no place moves nothing: refused here, so no route answers 200 for it without asking the ability.
    z.refine(
      (body) =>
        body.fromStatusId !== body.toStatusId ||
        body.before !== undefined ||
        body.after !== undefined,
      { message: 'Nothing to move.', path: ['toStatusId'] },
    ),
  );
export type BoardMove = z.infer<typeof boardMoveSchema>;

// `POST /projects/:key/board/visit`: the `readAt` of the board answer the visit began with (decision 18).
export const boardVisitSchema = z.strictObject({ readAt: dbDateTime });
export type BoardVisit = z.infer<typeof boardVisitSchema>;

// The request that wrote a move, which its Undo names (undo design): null when nothing was written, or when a repeat wrote only a new place.
export const moveRefSchema = z.nullable(z.uuid());

// What a move answers: the card's new status, resolution and last change (the web keeps its own `changed` and adds today to `ticks`), the issue's version, and the move an Undo names.
export const boardMovedSchema = z.extend(
  z.pick(boardCardSchema, { key: true, status: true, resolution: true, lastChange: true }),
  { version: transitionIssueSchema.shape.version, move: moveRefSchema },
);
export type BoardMoved = z.infer<typeof boardMovedSchema>;

// `POST /projects/:key/undo`: the issue and the move to put back, nothing else, so a client never sends a rank, a status or a resolution of its own (undo design).
export const undoMoveSchema = z.strictObject({ key: issueKey, move: z.uuid() });
export type UndoMove = z.infer<typeof undoMoveSchema>;

// What an Undo answers: the card as it is put back, with its list and its epic.
export const undoneSchema = z.extend(
  z.pick(boardCardSchema, { key: true, status: true, resolution: true, lastChange: true }),
  {
    sprint: z.nullable(sprintRefSchema),
    parent: z.nullable(epicRefSchema),
    version: transitionIssueSchema.shape.version,
  },
);
export type Undone = z.infer<typeof undoneSchema>;
