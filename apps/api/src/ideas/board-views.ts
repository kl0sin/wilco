import { type BoardView, viewFallback } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';
import { boardFieldsOf } from './ideas-rows.js';

// Every write of `board_view` lives in this file (write-path.spec.ts): a person's view of the Ideas board and the board's default (Ideas design, "Data").

// A board with no default row reads as stage groups in our order; the template always writes one.
export const NO_VIEW: BoardView = { columns: [], group: 'stage', sort: 'rank' };
const MAX_COLUMNS = 60; // board_view's check

/** The board's default view (the row with no person), written in the caller's transaction: by the template when the board is made. */
export async function writeBoardDefault(
  trx: Kysely<DB>,
  projectId: string,
  view: BoardView,
  by: string,
): Promise<void> {
  await trx
    .insertInto('board_view')
    .values({
      project_id: projectId,
      user_id: null,
      columns: [...view.columns],
      group_by: view.group,
      sort_by: view.sort,
      updated_by: by,
    })
    .execute();
}

/** Writes a person's own view (`userId`) or the board's default (null), whether its row exists or not: the last write wins, in one statement. Nothing else is touched, so making the default changes nobody's own row. */
export async function putView(
  trx: Kysely<DB>,
  projectId: string,
  userId: string | null,
  view: BoardView,
  by: string,
): Promise<void> {
  await trx
    .insertInto('board_view')
    .values({
      project_id: projectId,
      user_id: userId,
      columns: [...view.columns],
      group_by: view.group,
      sort_by: view.sort,
      updated_by: by,
    })
    .onConflict((c) =>
      c.columns(['project_id', 'user_id']).doUpdateSet((eb) => ({
        columns: eb.ref('excluded.columns'),
        group_by: eb.ref('excluded.group_by'),
        sort_by: eb.ref('excluded.sort_by'),
        updated_at: sql<Date>`now()`,
        updated_by: eb.ref('excluded.updated_by'),
      })),
    )
    .execute();
}

/** Removes a person's own view; with none, nothing happens. */
export async function deleteOwnView(
  trx: Kysely<DB>,
  projectId: string,
  userId: string,
): Promise<void> {
  await trx
    .deleteFrom('board_view')
    .where('project_id', '=', projectId)
    .where('user_id', '=', userId)
    .execute();
}

/** The board's default as the list draws it: its row with the fields not shown skipped and its group and sort fallen back (`viewFallback`), else stage groups in our order. */
export async function boardDefaultOf(db: Kysely<DB>, projectId: string): Promise<BoardView> {
  const row = await db
    .selectFrom('board_view')
    .select(['columns', 'group_by', 'sort_by'])
    .where('project_id', '=', projectId)
    .where('user_id', 'is', null)
    .executeTakeFirst();
  const view: BoardView = row
    ? { columns: row.columns as BoardView['columns'], group: row.group_by, sort: row.sort_by }
    : NO_VIEW;
  return viewFallback(view, await boardFieldsOf(db, projectId), NO_VIEW);
}

/** A field added from the board joins its adder's view as the last column (Ideas design, "Columns"): appended to their own row, or a row made from the board's view when they have none; one statement, so two adds at once both land. A view already at sixty columns, or holding the column, is left as it is. */
export async function addToOwnView(
  trx: Kysely<DB>,
  projectId: string,
  userId: string,
  column: `field:${string}`,
): Promise<void> {
  const base = await boardDefaultOf(trx, projectId);
  const columns = base.columns.length < MAX_COLUMNS ? [...base.columns, column] : base.columns;
  await trx
    .insertInto('board_view')
    .values({
      project_id: projectId,
      user_id: userId,
      columns,
      group_by: base.group,
      sort_by: base.sort,
      updated_by: userId,
    })
    .onConflict((c) =>
      c
        .columns(['project_id', 'user_id'])
        .doUpdateSet({
          columns: sql<string[]>`array_append(board_view.columns, ${column}::text)`,
          updated_at: sql<Date>`now()`,
          updated_by: userId,
        })
        .where(sql<boolean>`cardinality(board_view.columns) < ${MAX_COLUMNS}`)
        .where(sql<boolean>`not (${column}::text = any(board_view.columns))`),
    )
    .execute();
}
