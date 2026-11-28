import { subject } from '@casl/ability';
import type { Visibility } from '@wilco/contracts';
import type { Kysely, Transaction } from 'kysely';
import { allowed, defineAbilityFor, projectRoleOf } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { liveBindings } from '../access/still-active.js';
import { visibleProjectIds } from '../access/visible-projects.js';
import { type AuditChange, byCaller, Denied } from '../audit/audit-log.service.js';
import type { DB } from '../db/db.types.js';
import { apiError } from '../http/api-error.js';
import { settingsError } from './config-command.js';

export const ideasBoardNotFound = () =>
  apiError(404, 'ideas_board_not_found', 'Ideas board not found');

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

/** The board, locked, for a command only people on it may run (`plan` on its project: making the default view, adding or changing a board field; Ideas design, "Permissions and visibility"): after the caller's organisation row is held for share, the board row in `lock`, the caller's bindings as they are now and an ability from them. 404 `ideas_board_not_found` for a caller who cannot read it, a 403 whose `refused` entry `refusals` records after the rollback for one off the board, 409 `project_archived` for an archived board. */
export async function lockBoardFor(
  trx: Transaction<DB>,
  access: Access,
  lock: 'update' | 'key share',
  refused: AuditChange,
): Promise<{ id: string }> {
  const query = trx
    .selectFrom('project')
    .select(['id', 'visibility', 'archived_at'])
    .where('kind', '=', 'ideas')
    .where('id', 'in', visibleProjectIds(trx, access));
  const board = await (
    lock === 'update' ? query.forUpdate() : query.forKeyShare()
  ).executeTakeFirst();
  if (!board) throw ideasBoardNotFound();
  const ability = defineAbilityFor(
    access.caller,
    await liveBindings(trx, access.caller.userId, board.id),
  );
  const tagged = () =>
    subject('Project', { id: board.id, visibility: board.visibility as Visibility });
  if (!allowed(ability, 'read', tagged())) throw ideasBoardNotFound();
  if (!allowed(ability, 'plan', tagged()))
    throw new Denied({
      ...refused,
      outcome: 'denied',
      ...byCaller(access.caller),
      target: { type: 'project', id: board.id },
    });
  if (board.archived_at !== null) throw settingsError.archived();
  return { id: board.id };
}
