import { Inject, Injectable } from '@nestjs/common';
import {
  CONFIG_ACTIONS,
  type ConfigAction,
  type ConfigChange,
  type ConfigChangePage,
  type CustomFieldType,
  type ProjectSettings,
  type SetProjectField,
  type UpdateProject,
  type Visibility,
} from '@wilco/contracts';
import * as z from 'zod';
import { type Kysely, type SqlBool, sql } from 'kysely';
import type { Access } from '../access/access.js';
import { readableProject } from '../access/visible-projects.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { knownTo } from '../fields/custom-values.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { organisationId } from '../db/organisation.js';
import { validationFailed } from '../http/api-error.js';
import { bigintId, decodeCursor, encodeCursor } from '../http/cursor.js';
import { httpsImage } from '../people/https-image.js';
import { ruleName } from '../code/rules.js';
import { settleIn, today } from '../issues/sprint-settle.js';
import { configCommand, settingsError } from './config-command.js';
import { settingsOf, snapshot } from './project-detail.js';

// A project's general settings and its field switches (decisions 15 to 17, 20, 25): read by anyone who reads the project; name, description, visibility, archive and unarchive by its Admins, each a settings command.
@Injectable()
export class ProjectSettingsService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  // The visibility check inside the snapshot, as getSchema: checked outside it, a change in between would make `readRole` see a project the check let through as unreadable (a 500).
  read(access: Access, key: string): Promise<ProjectSettings> {
    return snapshot(this.db, async (trx) =>
      settingsOf(trx, access, (await readableProject(trx, access, key)).id),
    );
  }

  // Name and description write one entry naming what changed; visibility and the sprints switch write their own (decision 26). The same values again change nothing.
  update(access: Access, key: string, body: UpdateProject): Promise<ProjectSettings> {
    return configCommand(
      this.db,
      this.audit,
      access,
      key,
      { version: body.version, refused: { action: 'project_updated', details: {} } },
      async (trx, project, _live, record) => {
        const stored = await trx
          .selectFrom('project')
          .select(['name', 'description', 'kind', 'sprints'])
          .where('id', '=', project.id)
          .executeTakeFirstOrThrow();
        const description = body.description === undefined ? undefined : body.description || null;
        const fields: ('name' | 'description')[] = [];
        if (body.name !== undefined && body.name !== stored.name) fields.push('name');
        if (description !== undefined && description !== stored.description)
          fields.push('description');
        const visibility =
          body.visibility !== undefined && body.visibility !== project.visibility
            ? body.visibility
            : undefined;
        const sprints =
          body.sprints !== undefined && body.sprints !== stored.sprints ? body.sprints : undefined;
        // Ideas never has sprints (sprints switch design, goal 2): the web shows it no switch, and the API takes none.
        if (sprints && stored.kind === 'ideas') throw validationFailed({ sprints: 'ideas' });
        if (fields.length === 0 && visibility === undefined && sprints === undefined) return false;
        // Off is refused while a sprint runs (goal 5): ending one settles its issues and writes history, which a switch does not do quietly. Planned sprints are hidden with the rest. Under the project lock, so no sprint starts in between. A sprint whose last day passed and no read ended yet ends here, as the first read would (settleIn, by the system), before the switch hides it.
        if (sprints === false) {
          const running = await trx
            .selectFrom('sprint')
            .select('name')
            .where('project_id', '=', project.id)
            .where('ended_at', 'is', null)
            .where(sql<SqlBool>`start_date <= ${today} and end_date >= ${today}`)
            .orderBy('start_date')
            .executeTakeFirst();
          if (running) throw settingsError.sprintRunning(running.name);
          // Before the update: settleIn sees only a project with sprints on.
          await settleIn(trx, this.audit, project.id);
        }
        if (project.parentId !== null && (visibility || fields.includes('name')))
          throw settingsError.followsProject(await parentName(trx, project.parentId));
        // Its own Ideas follow in the same statement (0021's trigger); held first, so no comment, update or link on them commits after the project went private (leak 2).
        if (visibility || fields.includes('name')) await lockChildren(trx, project.id);
        await trx
          .updateTable('project')
          .set({
            ...(fields.includes('name') ? { name: body.name } : {}),
            ...(fields.includes('description') ? { description } : {}),
            ...(visibility ? { visibility } : {}),
            ...(sprints === undefined ? {} : { sprints }),
          })
          .where('id', '=', project.id)
          .execute();
        if (fields.length > 0) await record({ action: 'project_updated', details: { fields } });
        if (visibility)
          await record({
            action: 'project_visibility_changed',
            details: { from: project.visibility, to: visibility },
          });
        if (sprints !== undefined)
          await record({
            action: 'project_sprints_changed',
            details: { from: !sprints, to: sprints },
          });
        return true;
      },
    );
  }

  // The project's successful configuration changes, newest first, CHANGES_PAGE a page, for anyone who reads it (decision 27). Names are looked up now, retired rows included; a subject that is gone, or is not this project's, reads null.
  async changes(access: Access, key: string, cursor?: string): Promise<ConfigChangePage> {
    // Decoded first: a cursor that is not ours is 400 whatever the project.
    const after = cursor === undefined ? undefined : decodeCursor(cursor, changesCursor)[0];
    const project = await readableProject(this.db, access, key);
    const rows = await this.db
      .selectFrom('audit_log as a')
      .leftJoin('user as actor', 'actor.id', 'a.actor_id')
      .select([
        'a.id',
        'a.occurred_at',
        'a.action',
        'a.details',
        'actor.id as actor_id',
        'actor.name as actor_name',
        'actor.image as actor_image',
      ])
      .where('a.target_type', '=', 'project')
      .where('a.target_id', '=', project.id)
      .where('a.outcome', '=', 'success')
      .where(sql<SqlBool>`a.action = any(${[...CONFIG_ACTIONS]}::text[])`)
      .$if(after !== undefined, (q) => q.where(sql<SqlBool>`a.id < ${after}::bigint`))
      .orderBy('a.id', 'desc')
      .limit(CHANGES_PAGE + 1)
      .execute();
    const page: ChangeRow[] = rows.slice(0, CHANGES_PAGE).map((row) => ({
      ...row,
      action: row.action as ConfigAction,
      details: row.details as Details,
    }));
    const ids = (pick: (row: ChangeRow) => unknown) =>
      page.flatMap((row) => {
        const id = pick(row);
        return typeof id === 'string' ? [id] : [];
      });
    const movedTo = (action: ConfigAction) => (row: ChangeRow) =>
      row.action === action ? row.details.movedTo : undefined;
    // Four lookups for the whole page: statuses, types and saved views (removed ones too) of this project, fields of the organisation.
    const [statuses, types, fields, views] = await Promise.all([
      namesOf(this.db, 'status', 'project_id', project.id, [
        ...ids((row) => row.details.statusId),
        ...ids(movedTo('status_retired')),
      ]),
      namesOf(this.db, 'issue_type', 'project_id', project.id, [
        ...ids((row) => row.details.typeId),
        ...ids(movedTo('issue_type_retired')),
      ]),
      namesOf(this.db, 'custom_field', 'org_id', await organisationId(this.db), [
        ...ids((row) => row.details.fieldId),
      ]),
      namesOf(this.db, 'project_view', 'project_id', project.id, [
        ...ids((row) => row.details.viewId),
      ]),
    ]);
    const viewFields = await viewFieldsOf(this.db, project.id, page);
    const rules = await ruleNamesOf(
      this.db,
      project.id,
      ids((row) => row.details.ruleId),
    );
    const last = page.at(-1);
    return {
      items: page.map((row) =>
        toChange(row, { statuses, types, fields, views, rules }, viewFields),
      ),
      nextCursor: rows.length > CHANGES_PAGE && last ? encodeCursor([last.id]) : null,
    };
  }

  archive(access: Access, key: string, version: number): Promise<ProjectSettings> {
    return this.archiving(access, key, version, true);
  }

  unarchive(access: Access, key: string, version: number): Promise<ProjectSettings> {
    return this.archiving(access, key, version, false);
  }

  // One organisation field switched on or off in the project, for every type or chosen ones, required or not (decision 20). Switching off keeps the row and every value; the same switch again writes nothing.
  setField(
    access: Access,
    key: string,
    fieldId: string,
    body: SetProjectField,
  ): Promise<ProjectSettings> {
    const refused = { action: 'project_field_changed', details: { fieldId } } as const;
    return configCommand(
      this.db,
      this.audit,
      access,
      key,
      { version: body.version, refused },
      async (trx, project, _live, record) => {
        // Last in the lock order: the field row, for share, so a retire in flight commits first (Global Constraints).
        const field = await trx
          .selectFrom('custom_field')
          .select(['id', 'type'])
          .where('id', '=', fieldId)
          .where('org_id', '=', await organisationId(trx))
          .where('retired_at', 'is', null)
          .where(knownTo(trx, access)) // a field set up only in projects the caller does not read is no field to them (security review A2-3)
          .forShare()
          .executeTakeFirst();
        if (!field) throw settingsError.fieldNotFound();
        // False is a checkbox's value, so it is never empty.
        if (body.required && field.type === 'checkbox')
          throw validationFailed({ required: 'invalid_value' });
        // Sorted, so the same types in another order are the same switch.
        const typeIds = body.typeIds === null ? null : [...new Set(body.typeIds)].toSorted();
        if (typeIds !== null) {
          const found = await trx
            .selectFrom('issue_type')
            .select('id')
            .where('project_id', '=', project.id)
            .where('retired_at', 'is', null)
            .where(sql<SqlBool>`id = any(${typeIds}::uuid[])`)
            .execute();
          if (found.length !== typeIds.length) throw validationFailed({ typeIds: 'unknown' });
        }
        const stored = await trx
          .selectFrom('custom_field_project')
          .select(['enabled', 'required', 'type_ids'])
          .where('project_id', '=', project.id)
          .where('field_id', '=', fieldId)
          .executeTakeFirst();
        const was = stored ?? { enabled: false, required: false, type_ids: null };
        if (
          was.enabled === body.enabled &&
          was.required === body.required &&
          sameTypes(was.type_ids, typeIds)
        )
          return false;
        const values = { enabled: body.enabled, required: body.required, type_ids: typeIds };
        // Which parts changed, so Changes can say "made the field required" (flow scan 2026-12-18).
        const fields = [
          ...(was.enabled === body.enabled ? [] : (['enabled'] as const)),
          ...(was.required === body.required ? [] : (['required'] as const)),
          ...(sameTypes(was.type_ids, typeIds) ? [] : (['typeIds'] as const)),
        ];
        // ON CONFLICT DO UPDATE needs the update grant on exactly these columns (0008).
        await trx
          .insertInto('custom_field_project')
          .values({ project_id: project.id, field_id: fieldId, ...values })
          .onConflict((c) => c.columns(['project_id', 'field_id']).doUpdateSet(values))
          .execute();
        await record({
          action: 'project_field_changed',
          details: { fieldId, enabled: body.enabled, required: body.required, typeIds, fields },
        });
        return true;
      },
    );
  }

  private archiving(
    access: Access,
    key: string,
    version: number,
    archive: boolean,
  ): Promise<ProjectSettings> {
    const action = archive ? 'project_archived' : 'project_unarchived';
    return configCommand(
      this.db,
      this.audit,
      access,
      key,
      { version, refused: { action, details: {} }, archived: archive ? 'refuse' : 'only' },
      async (trx, project, _live, record) => {
        // An import writes into the project until it ends (milestone 4): it is not archived under it. Unarchiving is harmless.
        if (archive && project.importingSince !== null) throw settingsError.importing();
        // A project's own Ideas comes back only with its project.
        if (!archive && project.parentId !== null) {
          const parent = await trx
            .selectFrom('project')
            .select('archived_at')
            .where('id', '=', project.parentId)
            .executeTakeFirstOrThrow();
          if (parent.archived_at !== null) throw settingsError.archived();
        }
        // Its own Ideas goes and comes back with it (Ideas per project design, "Starting"): archived in the same statement, at the same time, and back only when archived with it, its version bumped as this one is. Held first, as for the visibility.
        await lockChildren(trx, project.id);
        if (!archive)
          await trx
            .updateTable('project')
            .set((eb) => ({ archived_at: null, config_version: eb('config_version', '+', 1) }))
            .where('parent_id', '=', project.id)
            .where('archived_at', '=', (eb) =>
              eb.selectFrom('project as p').select('p.archived_at').where('p.id', '=', project.id),
            )
            .execute();
        await trx
          .updateTable('project')
          .set({ archived_at: archive ? sql<Date>`now()` : null })
          .where((eb) =>
            archive
              ? eb.or([
                  eb('id', '=', project.id),
                  eb.and([eb('parent_id', '=', project.id), eb('archived_at', 'is', null)]),
                ])
              : eb('id', '=', project.id),
          )
          .execute();
        await record({ action, details: {} });
        return true;
      },
    );
  }
}

const sameTypes = (a: readonly string[] | null, b: readonly string[] | null): boolean =>
  a === null || b === null ? a === b : a.toSorted().join() === b.toSorted().join();

const CHANGES_PAGE = 30;
// `[id]` of the last entry sent: an audit id, a `bigint`.
const changesCursor = z.tuple([bigintId]);
// The keys of the configuration entries' details the changes list reads (decision 26), as stored.
type Details = {
  statusId?: string;
  typeId?: string;
  fieldId?: string;
  viewId?: string;
  ruleId?: string;
  movedTo?: string | null;
  fields?: string[];
  // project_visibility_changed: visibilities; project_sprints_changed: the switch before and after.
  from?: Visibility | boolean;
  to?: Visibility | boolean;
  enabled?: boolean;
  required?: boolean;
  // board_view_default_changed: the view as stored, ids only.
  columns?: string[];
  group?: string;
  sort?: string;
};
type ChangeRow = {
  id: string;
  occurred_at: Date;
  action: ConfigAction;
  details: Details;
  actor_id: string | null;
  actor_name: string | null;
  actor_image: string | null;
};
type Names = Record<
  'statuses' | 'types' | 'fields' | 'views' | 'rules',
  ReadonlyMap<string, string>
>;

const visibilityOf = (value: Visibility | boolean | undefined): Visibility | null =>
  typeof value === 'string' ? value : null;

const nameIn = (names: ReadonlyMap<string, string>, id: unknown): string | null =>
  typeof id === 'string' ? (names.get(id) ?? null) : null;

// One entry of the changes list: its subject and movedTo by the names looked up now; from, to, enabled and required only on the actions that hold them.
function toChange(
  row: ChangeRow,
  { statuses, types, fields, views, rules }: Names,
  viewFields: ViewFields,
): ConfigChange {
  const { action, details } = row;
  return {
    id: row.id,
    occurredAt: row.occurred_at.toISOString(),
    actor:
      row.actor_id === null
        ? null
        : { id: row.actor_id, name: row.actor_name ?? '', image: httpsImage(row.actor_image) },
    action,
    subject:
      nameIn(statuses, details.statusId) ??
      nameIn(types, details.typeId) ??
      nameIn(fields, details.fieldId) ??
      nameIn(views, details.viewId) ??
      nameIn(rules, details.ruleId),
    movedTo:
      action === 'status_retired'
        ? nameIn(statuses, details.movedTo)
        : action === 'issue_type_retired'
          ? nameIn(types, details.movedTo)
          : null,
    fields: Array.isArray(details.fields) ? details.fields : [],
    from: action === 'project_visibility_changed' ? visibilityOf(details.from) : null,
    to: action === 'project_visibility_changed' ? visibilityOf(details.to) : null,
    required:
      action === 'project_field_changed' && typeof details.required === 'boolean'
        ? details.required
        : null,
    enabled:
      action === 'project_sprints_changed'
        ? typeof details.to === 'boolean'
          ? details.to
          : null
        : (action === 'project_field_changed' ||
              action === 'code_rule_changed' ||
              action === 'customer_service_switched') &&
            typeof details.enabled === 'boolean'
          ? details.enabled
          : null,
    view:
      action === 'board_view_default_changed'
        ? {
            columns: details.columns ?? [],
            group: details.group ?? '',
            sort: details.sort ?? '',
            fields: Object.fromEntries(
              viewFieldIds(row).flatMap((id) => {
                const field = viewFields.get(id);
                return field ? [[id, field]] : [];
              }),
            ),
          }
        : null,
  };
}

type ViewFields = ReadonlyMap<string, { name: string; type: CustomFieldType; scale: boolean }>;
// The field ids a default view names, in its columns, group and sort (`field:<uuid>`, a sort with `:reverse`).
const viewFieldIds = (row: ChangeRow): string[] =>
  row.action !== 'board_view_default_changed'
    ? []
    : [...(row.details.columns ?? []), row.details.group ?? '', row.details.sort ?? ''].flatMap(
        (id) => /^field:([0-9a-f-]{36})/.exec(id)?.[1] ?? [],
      );

// The fields the page's default views name, as named now, with their kind and whether this project draws them as a scale, for the Changes sentence's words (Ideas design, "API"). Fields are never deleted, so every id the service kept reads a name.
async function viewFieldsOf(
  db: Kysely<DB>,
  projectId: string,
  page: readonly ChangeRow[],
): Promise<ViewFields> {
  const ids = [...new Set(page.flatMap(viewFieldIds))];
  if (ids.length === 0) return new Map();
  const found = await db
    .selectFrom('custom_field as f')
    .leftJoin('custom_field_project as s', (join) =>
      join.onRef('s.field_id', '=', 'f.id').on('s.project_id', '=', projectId),
    )
    .select(['f.id', 'f.name', 'f.type', 's.look'])
    .where('f.org_id', '=', await organisationId(db))
    .where(sql<SqlBool>`f.id = any(${ids}::uuid[])`)
    .execute();
  return new Map(
    found.map((f) => [
      f.id,
      { name: f.name, type: f.type as CustomFieldType, scale: f.look === 'scale' },
    ]),
  );
}

// The code rules' short names by id ("Merged into main"); a removed rule reads no name.
async function ruleNamesOf(
  db: Kysely<DB>,
  projectId: string,
  ids: readonly string[],
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const found = await db
    .selectFrom('code_rule as r')
    .leftJoin('code_environment as e', 'e.id', 'r.environment_id')
    .select(['r.id', 'r.trigger', 'r.base_pattern', 'e.name'])
    .where('r.project_id', '=', projectId)
    .where(sql<SqlBool>`r.id = any(${[...new Set(ids)]}::uuid[])`)
    .execute();
  return new Map(
    found.map((r) => [
      r.id,
      ruleName({ trigger: r.trigger, basePattern: r.base_pattern, environment: r.name }),
    ]),
  );
}

// The names of rows by id, retired ones included, of one project or of the organisation: an id of anything else reads no name. The ids are one array, so an empty list matches nothing.
async function namesOf(
  db: Kysely<DB>,
  table: 'status' | 'issue_type' | 'custom_field' | 'project_view',
  owner: 'project_id' | 'org_id',
  ownerId: string,
  ids: readonly string[],
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { rows } = await sql<{ id: string; name: string }>`
    select id, name from ${sql.table(table)}
    where ${sql.ref(owner)} = ${ownerId} and id = any(${[...new Set(ids)]}::uuid[])
  `.execute(db);
  return new Map(rows.map((row) => [row.id, row.name]));
}

// The project's own Ideas, FOR UPDATE, before a change that reaches them: the triggers' and the cascade's own writes take only FOR NO KEY UPDATE, which lets the KEY SHARE of a comment, an update or a link on them through (Ideas per project design, leak 2). Parent first, then child, always.
async function lockChildren(trx: Kysely<DB>, projectId: string): Promise<void> {
  await trx
    .selectFrom('project')
    .select('id')
    .where('parent_id', '=', projectId)
    .forUpdate()
    .execute();
}

const parentName = async (trx: Kysely<DB>, parentId: string): Promise<string> =>
  (
    await trx
      .selectFrom('project')
      .select('name')
      .where('id', '=', parentId)
      .executeTakeFirstOrThrow()
  ).name;
