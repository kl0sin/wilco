import type { Visibility } from '@wilco/contracts';
import type { Kysely } from 'kysely';
import { projectRoleOf } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { visibleProjectIds } from '../access/visible-projects.js';
import type { DB } from '../db/db.types.js';

/** Whether a project role puts its holder on the Ideas board: the board read's `you.onBoard` and the session's say the same through this. */
export const onTheBoard = (role: string | null) => role === 'Member' || role === 'Admin';

/** The organisation's Ideas board when the caller reads it, archived or not, with whether the caller is on it, else null: what the session names so the shell finds it, and the list draws its form, without another read. A token limited away from it reads none. */
export async function ideasBoardOf(
  db: Kysely<DB>,
  access: Pick<Access, 'caller' | 'bindings'>,
): Promise<{ key: string; onBoard: boolean; archived: boolean } | null> {
  const board = await db
    .selectFrom('project')
    .select(['id', 'key', 'visibility', 'archived_at'])
    .where('kind', '=', 'ideas')
    .where('id', 'in', visibleProjectIds(db, access))
    .executeTakeFirst();
  if (!board) return null;
  const role = projectRoleOf(access.bindings, {
    id: board.id,
    visibility: board.visibility as Visibility,
  });
  return { key: board.key, onBoard: onTheBoard(role), archived: board.archived_at !== null };
}
