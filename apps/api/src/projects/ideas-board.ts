import { subject } from '@casl/ability';
import { type Me, PROJECT_KEY, type Visibility } from '@wilco/contracts';
import { type Kysely, type SelectQueryBuilder, type SqlBool, sql, type Transaction } from 'kysely';
import { allowed, defineAbilityFor, projectRoleOf } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { liveBindings } from '../access/still-active.js';
import { projectNotFound, visibleProjectIds } from '../access/visible-projects.js';
import { type AuditChange, byCaller, Denied } from '../audit/audit-log.service.js';
import type { DB } from '../db/db.types.js';
import { apiError } from '../http/api-error.js';
import { settingsError } from './config-command.js';

export const ideasBoardNotFound = () =>
  apiError(404, 'ideas_board_not_found', 'Ideas board not found');

/** The board a route means: the organisation's own Ideas (`undefined`, every `/ideas…` route) or the one `ideasBoardAt` resolved from a key (its id). */
export type BoardAt = string | undefined;

/** The one-board finders' condition on `project`: the board `at` names, else the organisation's own Ideas (no parent). */
export const boardIs = <Q extends SelectQueryBuilder<DB, 'project', object>>(
  query: Q,
  at: BoardAt,
): Q => (at === undefined ? query.where('parent_id', 'is', null) : query.where('id', '=', at)) as Q;

/** The board `/projects/:key/ideas…` means (Ideas per project design, "The API"): `key`'s own Ideas when it is a delivery project, `key` itself when it is an Ideas (`IDEA` or `DSPI`). A project the caller cannot read is 404 `project_not_found`, by the same first statement as a missing key; a readable one with no live Ideas (never started, or archived by Undo while the project is live) is 404 `ideas_board_not_found`. Archived with its project, the board is found, as an archived organisation's board is. */
export async function ideasBoardAt(
  db: Kysely<DB>,
  access: Pick<Access, 'caller' | 'bindings' | 'ability'>,
  key: string,
): Promise<string> {
  if (!PROJECT_KEY.test(key)) throw projectNotFound();
  const project = await db
    .selectFrom('project')
    .select(['id', 'kind', 'visibility'])
    .where('key', '=', key)
    .where('id', 'in', visibleProjectIds(db, access))
    .executeTakeFirst();
  if (
    !project ||
    !allowed(
      access.ability,
      'read',
      subject('Project', { id: project.id, visibility: project.visibility as Visibility }),
    )
  )
    throw projectNotFound();
  if (project.kind === 'ideas') return project.id;
  const child = await db
    .selectFrom('project')
    .select('id')
    .where('parent_id', '=', project.id)
    .where(
      sql<SqlBool>`(archived_at is null or archived_at = (select p.archived_at from project p where p.id = ${project.id}::uuid))`,
    )
    .executeTakeFirst();
  if (!child) throw ideasBoardNotFound();
  return child.id;
}

/** Whether a project role puts its holder on the Ideas board: the board read's `you.onBoard` and the session's say the same through this. */
export const onTheBoard = (role: string | null) => role === 'Member' || role === 'Admin';

/** The organisation's own Ideas board (no parent) when the caller reads it, archived or not, with whether the caller is on it, else null: what the session names so the shell finds it, and the list draws its form, without another read. A token limited away from it reads none. */
export async function ideasBoardOf(
  db: Kysely<DB>,
  access: Pick<Access, 'caller' | 'bindings'>,
): Promise<{ key: string; onBoard: boolean; archived: boolean } | null> {
  const board = await db
    .selectFrom('project')
    .select(['id', 'key', 'visibility', 'archived_at'])
    .where('kind', '=', 'ideas')
    .where('parent_id', 'is', null)
    .where('id', 'in', visibleProjectIds(db, access))
    .executeTakeFirst();
  if (!board) return null;
  const role = projectRoleOf(access.bindings, {
    id: board.id,
    visibility: board.visibility as Visibility,
  });
  return { key: board.key, onBoard: onTheBoard(role), archived: board.archived_at !== null };
}

/** Every Ideas the caller reads (Ideas per project design, "`Me.ideasBoards`"), archived or not, by the same read as `ideasBoardOf`: the organisation's first, then each project's own by its project's name. A project's Ideas carries its project's name and key; the role on it is the role on its project, held by the bindings' loaders. */
export async function ideasBoardsOf(
  db: Kysely<DB>,
  access: Pick<Access, 'caller' | 'bindings'>,
): Promise<Me['ideasBoards']> {
  const boards = await db
    .selectFrom('project as p')
    .leftJoin('project as parent', 'parent.id', 'p.parent_id')
    .select([
      'p.id',
      'p.key',
      'p.name',
      'p.visibility',
      'p.archived_at',
      'parent.key as parent_key',
    ])
    .where('p.kind', '=', 'ideas')
    .where('p.id', 'in', visibleProjectIds(db, access))
    .orderBy(sql`p.parent_id is not null`)
    .orderBy('p.name')
    .orderBy('p.key')
    .execute();
  return boards.map((board) => ({
    key: board.key,
    parentKey: board.parent_key,
    name: board.name,
    onBoard: onTheBoard(
      projectRoleOf(access.bindings, { id: board.id, visibility: board.visibility as Visibility }),
    ),
    archived: board.archived_at !== null,
  }));
}

/** The board `at` names, locked, for a command only people on it may run (`plan` on its project: making the default view, adding or changing a board field; Ideas design, "Permissions and visibility"): after the caller's organisation row is held for share, the board row in `lock`, the caller's bindings as they are now and an ability from them. 404 `ideas_board_not_found` for a caller who cannot read it, a 403 whose `refused` entry `refusals` records after the rollback for one off the board, 409 `project_archived` for an archived board. */
export async function lockBoardFor(
  trx: Transaction<DB>,
  access: Access,
  lock: 'update' | 'key share',
  refused: AuditChange,
  at: BoardAt,
): Promise<{ id: string; parentId: string | null }> {
  const query = boardIs(
    trx
      .selectFrom('project')
      .select(['id', 'visibility', 'archived_at', 'parent_id'])
      .where('kind', '=', 'ideas')
      .where('id', 'in', visibleProjectIds(trx, access)),
    at,
  );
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
  return { id: board.id, parentId: board.parent_id };
}
