import type { BoardView } from '@wilco/contracts';
import type { Kysely } from 'kysely';
import type { DB } from '../db/db.types.js';

// Every write of `board_view` lives in this file (write-path.spec.ts): a person's view of the Ideas board and the board's default (Ideas design, "Data").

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
