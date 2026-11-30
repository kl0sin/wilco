import { type Kysely, sql } from 'kysely';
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
  return bindingRows(trx, userId, asList(projects));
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

// The person's bindings, each binding on a project repeated on that project's own Ideas (Ideas per project design, "The access rule": the role on a project is the role on its Ideas). Derived at every read, never stored, by the snapshot (`MembershipService.bindingsOf`) and the live read below alike, so `lostRights` compares like with like. A left join, not a union, because PostgreSQL refuses `for share` on a union. With `projectIds`, the organisation binding and those in or above these projects; the list is bound as one array, so an empty one matches nothing and never builds `in ()`. Change it with ability.ts' four places and 0021's triggers.
export async function bindingsWithIdeas(
  db: Kysely<DB>,
  userId: string,
  options: { projectIds?: readonly string[]; share?: true } = {},
): Promise<CallerBinding[]> {
  const ids = options.projectIds;
  const { rows } = await sql<{
    scope_type: string;
    scope_id: string;
    role: string;
    child_id: string | null;
  }>`
    select b.scope_type, b.scope_id, b.role, c.id as child_id
    from role_binding b
    left join project c on b.scope_type = 'project' and c.parent_id = b.scope_id
    where b.principal_type = 'user' and b.principal_id = ${userId}::uuid
      ${ids === undefined ? sql`` : sql`and (b.scope_type = 'organisation' or b.scope_id = any(${[...ids]}::uuid[]) or c.id = any(${[...ids]}::uuid[]))`}
    ${options.share ? sql`for share of b` : sql``}`.execute(db);
  return rows.flatMap((row) => [
    toBinding(row),
    ...(row.child_id === null ? [] : [toBinding({ ...row, scope_id: row.child_id })]),
  ]);
}

const bindingRows = (trx: Kysely<DB>, userId: string, projectIds: readonly string[]) =>
  bindingsWithIdeas(trx, userId, { projectIds, share: true });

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
  const now = await bindingRows(trx, caller.userId, ids);
  if (lostRights(access.bindings, now, ids)) throw forbidden();
}
