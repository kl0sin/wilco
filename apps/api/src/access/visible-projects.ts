import { subject } from '@casl/ability';
import { PROJECT_KEY, type Visibility } from '@wilco/contracts';
import { sql, type Kysely, type SelectQueryBuilder, type SqlBool } from 'kysely';
import type { DB } from '../db/db.types.js';
import { apiError } from '../http/api-error.js';
import { allowed, highestRole, READ_BY_ALL } from './ability.js';
import type { Access } from './access.js';

// A subquery of project ids, for `where('…project_id', 'in', ids)`.
export type ProjectIds = SelectQueryBuilder<DB, 'project', { id: string }>;

// Ids of the projects the caller may read, as a subquery: `where('issue.project_id', 'in', visibleProjectIds(db, access))`. The exact SQL twin of the `read` rule on `Project` in ability.ts (decision 14): everything for an Owner or Admin; for a Member the organisation's projects and those they hold a binding in; nothing without an organisation role (never everything). A token with a project limit sees only those of its projects, as `narrowForToken` says. The binding ids come from `access.bindings`, the snapshot the ability was built from, so the two agree row for row. Every list is bound as one array (`= any($1::uuid[])`), so an empty one matches nothing and never builds `in ()` (decision 15). `db` may be a transaction. Change ability.ts and this file together.
export function visibleProjectIds(
  db: Kysely<DB>,
  access: Pick<Access, 'caller' | 'bindings'>,
): ProjectIds {
  const { credential } = access.caller;
  const all = db.selectFrom('project').select('project.id');
  const query =
    credential.kind === 'token' && credential.projectIds !== null
      ? all.where(sql<SqlBool>`project.id = any(${[...credential.projectIds]}::uuid[])`)
      : all;
  const role = highestRole(access.bindings);
  if (role === 'Owner' || role === 'Admin') return query;
  if (role === 'Member') {
    const bound = access.bindings.flatMap((b) => (b.scopeType === 'project' ? [b.scopeId] : []));
    return query.where((eb) =>
      eb.or([
        eb('project.visibility', 'in', [...READ_BY_ALL]),
        sql<SqlBool>`project.id = any(${bound}::uuid[])`,
      ]),
    );
  }
  return query.where(sql<SqlBool>`false`);
}

// A row the SQL filter (visibleProjectIds, or readersOf over it) let through that the read rule refuses: the two have drifted, so the caller fails loudly (a 500, logged) instead of dropping the row, which shortened pages and let a cursor name a refused row, or showing it (decision 25).
export function drifted(what: 'project' | 'issue' | 'user', id: string): Error {
  return new Error(`visibleProjectIds and the read rule disagree on ${what} ${id}.`);
}

// One project, as a `ProjectIds` subquery.
export function projectIdIs(db: Kysely<DB>, id: string): ProjectIds {
  return db.selectFrom('project').select('project.id').where('project.id', '=', id);
}

// The project of a command, by key, with its row locked as `lock` says (M7 decision 4). The `visibleProjectIds` filter keeps the lock off a project the caller could not read when the command started; it ran before any wait, so the caller decides `read` in code on the visibility returned here, as locked (a project made private while the command waited).
export function lockVisibleProject(
  db: Kysely<DB>,
  access: Pick<Access, 'caller' | 'bindings'>,
  key: string,
  lock: 'update' | 'no key update' | 'share' | 'key share',
) {
  const query = db
    .selectFrom('project')
    .select([
      'id',
      'key',
      'visibility',
      'kind',
      'parent_id',
      'archived_at',
      'importing_since',
      'config_version',
    ])
    .where('key', '=', key)
    .where('id', 'in', visibleProjectIds(db, access));
  const locked =
    lock === 'update'
      ? query.forUpdate()
      : lock === 'no key update'
        ? query.forNoKeyUpdate()
        : lock === 'share'
          ? query.forShare()
          : query.forKeyShare();
  return locked
    .executeTakeFirst()
    .then((row) => row && { ...row, visibility: row.visibility as Visibility });
}

// The one answer for a project that is hidden, missing or cannot exist (decision 23).
export const projectNotFound = () => apiError(404, 'project_not_found', 'Project not found');

// A project the caller may read, by key; a malformed, unknown or hidden key is the same 404 (decision 23). The one lookup every project-scoped route starts with.
export async function readableProject(
  db: Kysely<DB>,
  access: Access,
  key: string,
): Promise<{
  id: string;
  key: string;
  name: string;
  visibility: Visibility;
  parentId: string | null;
  sprints: boolean;
}> {
  if (!PROJECT_KEY.test(key)) throw projectNotFound(); // a key that cannot exist, a NUL included, never reaches the database
  const project = await db
    .selectFrom('project')
    .select(['id', 'key', 'name', 'visibility', 'parent_id', 'sprints'])
    .where('key', '=', key)
    .where('id', 'in', visibleProjectIds(db, access))
    .executeTakeFirst();
  const visibility = project?.visibility as Visibility | undefined;
  if (
    !project ||
    !visibility ||
    !allowed(access.ability, 'read', subject('Project', { id: project.id, visibility }))
  )
    throw projectNotFound();
  const { parent_id: parentId, ...rest } = project;
  return { ...rest, visibility, parentId };
}

// The active internal people with an organisation role who can read at least one of `projects` (decision 19): Owners and Admins; Members when one of them is read by the whole organisation (`organisation` or `organisation_read`); anyone with a binding in one. The same rule as `projectRoleOf`, in SQL, a project's own Ideas read through its parent's bindings. Serves the assignee check, a project's people and `find_users`. Callers add their own filter, order and limit.
export function readersOf(db: Kysely<DB>, projects: ProjectIds) {
  return db
    .selectFrom('user')
    .innerJoin('role_binding as org', (join) =>
      join
        .onRef('org.principal_id', '=', 'user.id')
        .on('org.principal_type', '=', 'user')
        .on('org.scope_type', '=', 'organisation'),
    )
    .select(['user.id', 'user.name', 'user.image', 'org.role'])
    .where('user.kind', '=', 'internal')
    .where('user.disabled_at', 'is', null)
    .where((eb) =>
      eb.or([
        // An Owner or Admin reads every project, but only of a set that holds one: with no project asked about, nobody is a reader.
        eb.and([
          eb('org.role', 'in', ['Owner', 'Admin']),
          eb.exists(
            eb.selectFrom('project as asked').select('asked.id').where('asked.id', 'in', projects),
          ),
        ]),
        eb.exists(
          eb
            .selectFrom('project as open')
            .select('open.id')
            .where('open.visibility', 'in', [...READ_BY_ALL])
            .where('open.id', 'in', projects),
        ),
        eb.exists(
          eb
            .selectFrom('role_binding as bound')
            .select('bound.id')
            .whereRef('bound.principal_id', '=', 'user.id')
            .where('bound.principal_type', '=', 'user')
            .where('bound.scope_type', '=', 'project')
            // A project's own Ideas holds no binding: its parent's people are its people (Ideas per project design, "The access rule").
            .where(
              'bound.scope_id',
              'in',
              eb
                .selectFrom('project as p')
                .select(sql<string>`coalesce(p.parent_id, p.id)`.as('id'))
                .where('p.id', 'in', projects),
            ),
        ),
      ]),
    );
}
