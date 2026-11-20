import { sql, type Kysely, type SelectQueryBuilder } from 'kysely';
import type { DB } from '../db/db.types.js';
import { highestRole } from './ability.js';
import type { Access } from './access.js';

// Ids of the projects the caller may read, as a subquery: `where('issue.project_id', 'in', visibleProjectIds(db, access))`. Built from the same bindings as `defineAbilityFor`, and says in SQL what its `read` rule on `Project` says: everything for an Owner, projects the organisation sees for an Admin or a Member (an Admin's private projects arrive with project roles in milestone 6), nothing without a binding (never everything); a token with a project limit sees only those of its projects, as `narrowForToken` in ability.ts says (change both together). `db` may be a transaction. Project bindings join in milestone 6.
export function visibleProjectIds(
  db: Kysely<DB>,
  access: Pick<Access, 'caller' | 'bindings'>,
): SelectQueryBuilder<DB, 'project', { id: string }> {
  const { credential } = access.caller;
  const all = db.selectFrom('project').select('project.id');
  const query =
    credential.kind === 'token' && credential.projectIds !== null
      ? all.where('project.id', 'in', [...credential.projectIds])
      : all;
  const role = highestRole(access.bindings);
  if (role === 'Owner') return query;
  if (role === 'Admin' || role === 'Member')
    return query.where('project.visibility', '=', 'organisation');
  return query.where(sql<boolean>`false`);
}
