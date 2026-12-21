import { type ExpressionBuilder, type Kysely, sql } from 'kysely';
import type { Caller } from '../access/caller.js';
import type { DB } from '../db/db.types.js';
import { apiError } from '../http/api-error.js';
import { afterEnteredDone, afterLeftDone, tellRequests } from '../service/request-hooks.js';
import { type Automation, actorColumns, automationColumns, json } from './history-rows.js';

export type Moving = {
  id: string;
  project_id: string;
  status_id: string;
  resolution: string | null;
};
export type MoveTo = {
  toStatusId: string;
  resolution?: string | undefined;
  note?: string | undefined;
};

// The refusals of a move (M3 decision 11), the same bodies wherever a move starts.
export const moveRefusals = {
  sameStatus: () => apiError(409, 'same_status', 'The issue is already in this status.'),
  transitionNotAllowed: () =>
    apiError(422, 'transition_not_allowed', 'This move is not allowed by the workflow.'),
  resolutionRequired: () => apiError(422, 'resolution_required', 'This status needs a resolution.'),
  resolutionInvalid: () =>
    apiError(422, 'resolution_invalid', 'This resolution is not offered by this status.'),
};

// A status of the issue's project that a transition leads to, from any status or from the issue's current one: the one workflow rule of applyTransition and of the start action's target (part B, decision 23), and not retired (M7).
export const reachableFrom =
  (current: Pick<Moving, 'project_id' | 'status_id'>) => (eb: ExpressionBuilder<DB, 'status'>) =>
    eb.and([
      eb('status.project_id', '=', current.project_id),
      eb('status.retired_at', 'is', null),
      eb.exists(
        eb
          .selectFrom('workflow_transition as t')
          .select('t.id')
          .where('t.project_id', '=', current.project_id)
          .whereRef('t.to_status_id', '=', 'status.id')
          .where((inner) =>
            inner.or([
              inner('t.from_status_id', 'is', null),
              inner('t.from_status_id', '=', current.status_id),
            ]),
          ),
      ),
    ]);

// What only an Undo passes, never from a client body (undo design): the move it puts back, and the closing time that move recorded, as the database's text.
export type Restoring = { undoes: string; resolvedAt?: string | undefined };

// The workflow and resolution rules and the writes of one move (M3 decisions 11 and 30), on the caller's transaction after its lock, its rights and (for REST and MCP) its version check. IssueService.transition, IssueService.start, BoardService.move and UndoService.undo call it (part B, decision 13), and a code rule's run with an `Automation` in place of a caller (code rules design, decision 6); it answers nothing: the caller reads the issue back. A move out of done records the closing time it clears in the row's meta.resolvedAt, so an Undo can put it back.
export async function applyTransition(
  trx: Kysely<DB>,
  caller: Caller | Automation,
  current: Moving,
  input: MoveTo,
  restoring?: Restoring,
): Promise<void> {
  if (input.toStatusId === current.status_id) throw moveRefusals.sameStatus();
  const from = await trx
    .selectFrom('status')
    .select(['name', 'category'])
    .where('id', '=', current.status_id)
    .executeTakeFirstOrThrow();

  const target = await trx
    .selectFrom('status')
    .select(['status.id', 'status.name', 'status.category', 'status.resolutions'])
    .where('status.id', '=', input.toStatusId)
    .where(reachableFrom(current))
    .executeTakeFirst();
  if (!target) throw moveRefusals.transitionNotAllowed();
  if (target.resolutions.length > 0 && input.resolution === undefined)
    throw moveRefusals.resolutionRequired();
  if (input.resolution !== undefined && !target.resolutions.includes(input.resolution))
    throw moveRefusals.resolutionInvalid();
  const resolution = input.resolution ?? null;
  const done = target.category === 'done';
  const enteredAt =
    restoring?.resolvedAt === undefined
      ? sql<Date>`now()`
      : sql<Date>`${restoring.resolvedAt}::timestamptz`;

  // `old` is the row before the update (PostgreSQL 18); its closing time as text keeps the microseconds a JavaScript date would cut.
  const { was } = await trx
    .updateTable('issue')
    .set((eb) => ({
      status_id: target.id,
      resolution,
      // Set on entering the done category (an Undo's recorded time instead of now), cleared on leaving it, untouched between two done statuses.
      ...(done && from.category === 'done' ? {} : { resolved_at: done ? enteredAt : null }),
      version: eb('version', '+', 1),
      updated_at: sql`now()`,
    }))
    .where('id', '=', current.id)
    .returning(sql<string | null>`old.resolved_at::text`.as('was'))
    .executeTakeFirstOrThrow();
  const leftDone = from.category === 'done' && !done;
  const rule = 'automation' in caller ? caller.automation : null;
  const meta = {
    ...(input.note === undefined ? {} : { note: input.note }),
    ...(leftDone && was !== null ? { resolvedAt: was } : {}),
    ...(restoring ? { undoes: restoring.undoes } : {}),
    ...rule?.meta,
  };
  const by = {
    ...('automation' in caller
      ? automationColumns(caller.automation.requestId)
      : actorColumns(caller)),
    issue_id: current.id,
    project_id: current.project_id,
  };
  await trx
    .insertInto('issue_event')
    .values([
      {
        ...by,
        kind: 'transitioned',
        field_key: 'status',
        old_value: json(current.status_id),
        new_value: json(target.id),
        old_display: from.name,
        new_display: target.name,
        meta: JSON.stringify(meta),
      },
      ...(resolution === current.resolution
        ? []
        : [
            {
              ...by,
              kind: 'field_changed',
              field_key: 'resolution',
              old_value: json(current.resolution),
              new_value: json(resolution),
              old_display: current.resolution,
              new_display: resolution,
              ...(restoring ? { meta: JSON.stringify({ undoes: restoring.undoes }) } : {}),
              ...(rule ? { meta: JSON.stringify(rule.meta) } : {}),
            },
          ]),
    ])
    .execute();
  // A request entering done is solved, and its people told unless its fix is on its way (Customer Service design, "Email"; solved-when-shipped design). One held and moved to a won't-do status is told at once, as closed (settled 3).
  if (done && from.category !== 'done') await afterEnteredDone(trx, [current.id]);
  else if (done && resolution !== null) await tellRequests(trx, [current.id], null, null);
  else if (leftDone) await afterLeftDone(trx, [current.id]);
}
