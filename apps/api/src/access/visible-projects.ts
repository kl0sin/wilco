import { sql, type Kysely, type SelectQueryBuilder } from 'kysely';
import type { DB } from '../db/db.types.js';
import { highestRole, type CallerBinding } from './ability.js';

// Ids of the projects the caller may read, as a subquery: `where('issue.project_id', 'in', visibleProjectIds(db, bindings))`. Built from the same bindings as `defineAbilityFor`, and says in SQL what its `read` rule on `Project` says: everything for an Owner or Admin, projects the organisation sees for a Member, nothing without a binding (never everything). `db` may be a transaction. Project bindings join in milestone 6.
export function visibleProjectIds(
  db: Kysely<DB>,
  bindings: readonly CallerBinding[],
): SelectQueryBuilder<DB, 'project', { id: string }> {
  const query = db.selectFrom('project').select('project.id');
  const role = highestRole(bindings);
  if (role === 'Owner' || role === 'Admin') return query;
  if (role === 'Member') return query.where('project.visibility', '=', 'organisation');
  return query.where(sql<boolean>`false`);
}
