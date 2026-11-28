import type { Kysely } from 'kysely';
import type { Access } from '../access/access.js';
import { visibleProjectIds } from '../access/visible-projects.js';
import type { DB } from '../db/db.types.js';

/** The organisation's Ideas board when the caller reads it, archived or not (the list says it is archived), else null: what the session names so the shell finds it without another read. A token limited away from it reads none. */
export async function ideasBoardOf(
  db: Kysely<DB>,
  access: Pick<Access, 'caller' | 'bindings'>,
): Promise<{ key: string } | null> {
  const board = await db
    .selectFrom('project')
    .select('key')
    .where('kind', '=', 'ideas')
    .where('id', 'in', visibleProjectIds(db, access))
    .executeTakeFirst();
  return board ? { key: board.key } : null;
}
