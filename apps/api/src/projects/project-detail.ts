import { subject } from '@casl/ability';
import type {
  CustomFieldType,
  FieldOption,
  IssueType,
  ProjectDetail,
  ProjectField,
  ProjectKind,
  ProjectRole,
  ProjectSettings,
  StatusCategory,
  Visibility,
} from '@wilco/contracts';
import { type Kysely, type SqlBool, type Transaction, sql } from 'kysely';
import { allowed, projectRoleOf, type ProjectSubject } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { drifted } from '../access/visible-projects.js';
import type { DB } from '../db/db.types.js';
import { organisationId } from '../db/organisation.js';
import { knownTo, toCustomField } from '../fields/custom-values.js';

// The caller's role in a project the SQL filter let through. The ability refusing it, or no role, means the SQL and the rules have drifted: fail loudly, never drop or show the row (M6 decision 25).
export function readRole(access: Access, project: ProjectSubject): ProjectRole {
  const role = projectRoleOf(access.bindings, project);
  if (role === null || !allowed(access.ability, 'read', subject('Project', { ...project })))
    throw drifted('project', project.id);
  return role;
}

// The fields a project shows (decision 24): switched on there, not retired, in the organisation's order; with `typeId`, only those shown for that type. Issues read their values and settings their detail through this one query.
export function shownFields(db: Kysely<DB>, projectId: string, typeId?: string) {
  return db
    .selectFrom('custom_field_project as s')
    .innerJoin('custom_field as f', 'f.id', 's.field_id')
    .select(['f.id', 'f.name', 'f.type', 'f.options', 's.required', 's.type_ids'])
    .where('s.project_id', '=', projectId)
    .where('s.enabled', '=', true)
    .where('f.retired_at', 'is', null)
    .$if(typeId !== undefined, (query) =>
      query.where(sql<SqlBool>`(s.type_ids is null or ${typeId}::uuid = any(s.type_ids))`),
    )
    .orderBy('f.position')
    .orderBy('f.id');
}
type ShownFieldRow = Awaited<ReturnType<ReturnType<typeof shownFields>['execute']>>[number];
export const toProjectField = (row: ShownFieldRow): ProjectField => ({
  id: row.id,
  name: row.name,
  type: row.type as CustomFieldType,
  options: row.options as FieldOption[], // written only by CustomFieldService, in this shape
  required: row.required,
  typeIds: row.type_ids,
});

// Reads in one snapshot (decision 5): a settings command committing between two of them can never mix two configurations into one answer.
export function snapshot<T>(
  db: Kysely<DB>,
  read: (trx: Transaction<DB>) => Promise<T>,
): Promise<T> {
  return db
    .transaction()
    .setIsolationLevel('repeatable read')
    .setAccessMode('read only')
    .execute(read);
}

// A project's configuration in whatever transaction `db` is: active types and statuses by position, transitions into active statuses by the position of their target, the fields switched on in the organisation's order (decisions 6, 24).
export async function detailOf(
  db: Kysely<DB>,
  access: Access,
  projectId: string,
): Promise<ProjectDetail> {
  const project = await db
    .selectFrom('project')
    .select([
      'id',
      'key',
      'name',
      'description',
      'visibility',
      'kind',
      'archived_at',
      'config_version',
      'sprints',
    ])
    .where('id', '=', projectId)
    .executeTakeFirstOrThrow();
  const visibility = project.visibility as Visibility;
  const [types, statuses, transitions, fields, service] = await Promise.all([
    db
      .selectFrom('issue_type')
      .select(['id', 'name', 'icon', 'level'])
      .where('project_id', '=', projectId)
      .where('retired_at', 'is', null)
      .orderBy('position')
      .orderBy('id')
      .execute(),
    db
      .selectFrom('status')
      .select(['id', 'name', 'category', 'color', 'resolutions'])
      .where('project_id', '=', projectId)
      .where('retired_at', 'is', null)
      .orderBy('position')
      .orderBy('id')
      .execute(),
    db
      .selectFrom('workflow_transition as t')
      .innerJoin('status as target', 'target.id', 't.to_status_id')
      .select(['t.id', 't.name', 't.from_status_id', 't.to_status_id'])
      .where('t.project_id', '=', projectId)
      .where('target.retired_at', 'is', null)
      .orderBy('target.position')
      .orderBy('t.id')
      .execute(),
    shownFields(db, projectId).execute(),
    db
      .selectFrom('project_service')
      .select('enabled')
      .where('project_id', '=', projectId)
      .executeTakeFirst(),
  ]);
  return {
    id: project.id,
    key: project.key,
    name: project.name,
    description: project.description,
    visibility,
    kind: project.kind as ProjectKind,
    archivedAt: project.archived_at?.toISOString() ?? null,
    sprints: project.sprints,
    configVersion: project.config_version,
    role: readRole(access, { id: project.id, visibility }),
    types: types.map((type) => ({ ...type, level: type.level as IssueType['level'] })),
    statuses: statuses.map((status) => ({
      ...status,
      category: status.category as StatusCategory,
    })),
    transitions: transitions.map((t) => ({
      id: t.id,
      name: t.name,
      fromStatusId: t.from_status_id,
      toStatusId: t.to_status_id,
    })),
    fields: fields.map(toProjectField),
    customerService: service?.enabled ?? false,
  };
}

// What the settings screens read and every settings command answers (decision 25). ponytail: the in-use reads walk the project's live issues through issue_project_list; add an index on (status_id) where deleted_at is null when measured slow (decision 35).
export async function settingsOf(
  db: Kysely<DB>,
  access: Access,
  projectId: string,
): Promise<ProjectSettings> {
  const project = await detailOf(db, access, projectId);
  const orgId = await organisationId(db);
  const [statuses, types, switches] = await Promise.all([
    db
      .selectFrom('issue')
      .select('status_id')
      .distinct()
      .where('project_id', '=', projectId)
      .where('deleted_at', 'is', null)
      .execute(),
    db
      .selectFrom('issue')
      .select('type_id')
      .distinct()
      .where('project_id', '=', projectId)
      .where('deleted_at', 'is', null)
      .execute(),
    db
      .selectFrom('custom_field as f')
      .leftJoin('custom_field_project as s', (join) =>
        join.onRef('s.field_id', '=', 'f.id').on('s.project_id', '=', projectId),
      )
      .select([
        'f.id',
        'f.name',
        'f.type',
        'f.options',
        'f.version',
        'f.retired_at',
        's.enabled',
        's.required',
        's.type_ids',
      ])
      .where('f.org_id', '=', orgId)
      .where('f.retired_at', 'is', null)
      .where(knownTo(db, access, 'f.id'))
      .orderBy('f.position')
      .orderBy('f.id')
      .execute(),
  ]);
  return {
    project,
    // Active rows only: a retired one is never a destination or locked (decision 25).
    inUse: {
      statuses: statuses
        .map((row) => row.status_id)
        .filter((id) => project.statuses.some((status) => status.id === id)),
      types: types
        .map((row) => row.type_id)
        .filter((id) => project.types.some((type) => type.id === id)),
    },
    fields: switches.map((row) => ({
      field: toCustomField(row),
      enabled: row.enabled ?? false,
      required: row.required ?? false,
      typeIds: row.type_ids ?? null,
    })),
  };
}
