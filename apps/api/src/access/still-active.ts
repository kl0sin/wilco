import { type Kysely, type SqlBool, sql } from 'kysely';
import type { DB } from '../db/db.types.js';
import { forbidden } from '../http/api-error.js';
import { bindingRank, type CallerBinding, toBinding } from './ability.js';
import type { Access } from './access.js';

// The projects a write is about: the one of an issue command, or a token's whole limit. None: only the organisation binding counts.
type Projects = string | readonly string[] | undefined;
const asList = (projects: Projects): readonly string[] =>
  projects === undefined ? [] : typeof projects === 'string' ? [projects] : projects;

// The person's organisation binding and, with `projects`, their bindings in those projects, as they are now, read `for share`; a person disabled meanwhile gets 403, as `stillActive` answers an issue command. In the lock order of Global Constraints: the `user` row, then (in `stillActive`) the token row, then these.
export async function liveBindings(
  trx: Kysely<DB>,
  userId: string,
  projects?: Projects,
): Promise<CallerBinding[]> {
  if (!(await activeUser(trx, userId))) throw forbidden();
  return (await bindingRows(trx, userId, asList(projects))).map(toBinding);
}

// The person's `user` row while they are not disabled, read `for share`: it waits for a disable that is being written.
const activeUser = (trx: Kysely<DB>, userId: string) =>
  trx
    .selectFrom('user')
    .select(sql<number>`1`.as('one'))
    .where('id', '=', userId)
    .where('disabled_at', 'is', null)
    .forShare()
    .executeTakeFirst();

// The id list is bound as one array, so an empty one matches nothing and never builds `in ()`.
const bindingRows = (trx: Kysely<DB>, userId: string, projectIds: readonly string[]) =>
  trx
    .selectFrom('role_binding')
    .select(['scope_type', 'scope_id', 'role'])
    .where('principal_type', '=', 'user')
    .where('principal_id', '=', userId)
    .where((eb) =>
      eb.or([
        eb('scope_type', '=', 'organisation'),
        eb.and([
          eb('scope_type', '=', 'project'),
          sql<SqlBool>`scope_id = any(${[...projectIds]}::uuid[])`,
        ]),
      ]),
    )
    .forShare()
    .execute();

// Whether a binding of the snapshot that matters here (the organisation one, and those in `projects`) is gone or lower now. A raise, or a change in another project, is no loss: the write then runs on the snapshot's smaller rights.
export function lostRights(
  snapshot: readonly CallerBinding[],
  now: readonly CallerBinding[],
  projects?: Projects,
): boolean {
  const ids = asList(projects);
  return snapshot.some((before) => {
    if (before.scopeType === 'project' && !ids.includes(before.scopeId)) return false;
    const after = now.find((b) => b.scopeType === before.scopeType && b.scopeId === before.scopeId);
    return !after || bindingRank(after) < bindingRank(before);
  });
}

// Every command calls this in its transaction, after locking its own row, with the projects it writes in or (a token's create) the projects it names. The ability is the guard's (or the /mcp middleware's): a caller disabled since then, a token revoked or expired since then, or a binding lost or lowered since then (decision 21) is stopped here with nothing written. `for share` waits for a disable, a revoke or a role change that is being written and then reads it, so none can commit between this read and the command's own commit. Reads in the lock order of Global Constraints: user, token, bindings.
export async function stillActive(
  trx: Kysely<DB>,
  access: Pick<Access, 'caller' | 'bindings'>,
  projects?: Projects,
): Promise<void> {
  const { caller } = access;
  if (!(await activeUser(trx, caller.userId))) throw forbidden();
  if (caller.credential.kind === 'token') {
    const live = await trx
      .selectFrom('api_token')
      .select(sql<number>`1`.as('one'))
      .where('id', '=', caller.credential.id)
      .where('user_id', '=', caller.userId)
      .where('revoked_at', 'is', null)
      .where('expires_at', '>', sql<Date>`now()`)
      .forShare()
      .executeTakeFirst();
    if (!live) throw forbidden();
  }
  const ids = asList(projects);
  const now = (await bindingRows(trx, caller.userId, ids)).map(toBinding);
  if (lostRights(access.bindings, now, ids)) throw forbidden();
}
