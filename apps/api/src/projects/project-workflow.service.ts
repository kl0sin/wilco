import { Inject, Injectable } from '@nestjs/common';
import {
  type AddStatus,
  type AddType,
  type ChangeStatus,
  type ChangeType,
  type ProjectSettings,
  type Reorder,
  type Retire,
  STATUS_COLOURS_BY_CATEGORY,
  type StatusCategory,
  type Workflow,
} from '@wilco/contracts';
import { type Kysely, sql, type SqlBool } from 'kysely';
import type { Access } from '../access/access.js';
import { type AuditChange, AuditLogService } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import { renameInViews } from '../views/views.service.js';
import type { DB } from '../db/db.types.js';
import { validationFailed } from '../http/api-error.js';
import { typeBecameEpic } from '../issues/epics.js';
import { IssueService } from '../issues/issue.service.js';
import { type ConfigWork, configCommand, settingsError } from './config-command.js';

// A project's issue types, statuses and workflow (decisions 6 to 14), each change a settings command. Issues in a retired type or status move through IssueService, the one write path, in the command's transaction.
@Injectable()
export class ProjectWorkflowService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
    private readonly issues: IssueService,
  ) {}

  addType(access: Access, key: string, body: AddType): Promise<ProjectSettings> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'issue_type_added', details: {} },
      async (trx, project, _live, record) => {
        if ((await activeCount(trx, 'issue_type', project.id)) >= 100)
          throw settingsError.tooMany('issue types');
        await nameFree(trx, 'issue_type', project.id, body.name, null);
        const position = await nextPosition(trx, 'issue_type', project.id);
        const { id } = await trx
          .insertInto('issue_type')
          .values({
            project_id: project.id,
            name: body.name,
            icon: body.icon,
            level: body.level,
            position,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await record({ action: 'issue_type_added', details: { typeId: id } });
        return true;
      },
    );
  }

  changeType(
    access: Access,
    key: string,
    typeId: string,
    body: ChangeType,
  ): Promise<ProjectSettings> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'issue_type_changed', details: { typeId } },
      async (trx, project, _live, record) => {
        const type = await activeType(trx, project.id, typeId);
        const fields: ('name' | 'icon' | 'level')[] = [];
        if (body.name !== undefined && body.name !== type.name) fields.push('name');
        if (body.icon !== undefined && body.icon !== type.icon) fields.push('icon');
        if (body.level !== undefined && body.level !== type.level) fields.push('level');
        if (fields.length === 0) return false;
        // The import maps parents onto epic types as they are (milestone 4).
        if (fields.includes('level') && project.importingSince !== null)
          throw settingsError.importing();
        if (body.name !== undefined && fields.includes('name'))
          await nameFree(trx, 'issue_type', project.id, body.name, typeId);
        if (fields.includes('level')) {
          if (type.level === 'standard') await keepsStandardType(trx, project.id, typeId);
          // A level change turns every issue of the type into an epic or back, with no history row: only while no live issue uses it, as a status's category (decision 9).
          if (await inUse(trx, 'type_id', project.id, typeId)) throw settingsError.typeInUse();
          // Into epic: its issues (all deleted) get a colour and lose any parent, and old children pointing at them are let go (epics design, "The rule").
          if (body.level === 'epic') await typeBecameEpic(trx, project.id, typeId, access.caller);
        }
        await trx
          .updateTable('issue_type')
          .set({
            ...(fields.includes('name') ? { name: body.name } : {}),
            ...(fields.includes('icon') ? { icon: body.icon } : {}),
            ...(fields.includes('level') ? { level: body.level } : {}),
          })
          .where('id', '=', typeId)
          .execute();
        if (body.name !== undefined && fields.includes('name'))
          await renameInViews(trx, project.id, 'type', type.name, body.name);
        await record({ action: 'issue_type_changed', details: { typeId, fields } });
        return true;
      },
    );
  }

  reorderTypes(access: Access, key: string, body: Reorder): Promise<ProjectSettings> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'issue_types_reordered', details: {} },
      async (trx, project, _live, record) => {
        if (!(await reorder(trx, 'issue_type', project.id, body.ids))) return false;
        await record({ action: 'issue_types_reordered', details: {} });
        return true;
      },
    );
  }

  retireType(access: Access, key: string, typeId: string, body: Retire): Promise<ProjectSettings> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'issue_type_retired', details: { typeId } },
      async (trx, project, _live, record) => {
        if (project.importingSince !== null) throw settingsError.importing();
        const type = await activeType(trx, project.id, typeId);
        if (type.level === 'standard') await keepsStandardType(trx, project.id, typeId);
        // A type has no resolutions: the key belongs to a status's retire only.
        if (body.resolution !== undefined)
          throw validationFailed({ resolution: 'unrecognized_keys' });
        const used = await inUse(trx, 'type_id', project.id, typeId);
        let to: { id: string; name: string } | null = null;
        if (body.moveTo !== undefined) {
          if (body.moveTo === typeId) throw validationFailed({ moveTo: 'invalid_value' });
          const target = await activeTypeOrNone(trx, project.id, body.moveTo);
          if (!target) throw validationFailed({ moveTo: 'unknown' });
          // Moving into a type of the other level would silently turn the issues into epics, or epics into standard issues.
          if (target.level !== type.level) throw validationFailed({ moveTo: 'invalid_value' });
          to = target;
        } else if (used) throw validationFailed({ moveTo: 'required' });
        const issuesMoved =
          used && to ? await this.issues.retypeAll(trx, access.caller, project.id, type, to) : 0;
        await trx
          .updateTable('issue_type')
          .set({ retired_at: sql<Date>`now()` })
          .where('id', '=', typeId)
          .execute();
        await record({
          action: 'issue_type_retired',
          details: { typeId, movedTo: to?.id ?? null, issuesMoved },
        });
        // Field switches shown for the retired type follow its issues to `to`, or drop it when nothing moved, also when `to` was given; a list left empty switches the field off, its values kept (decision 20). Each changed switch writes its own entry.
        const follow = issuesMoved > 0 ? to : null;
        const switches = await trx
          .selectFrom('custom_field_project')
          .select(['field_id', 'enabled', 'required', 'type_ids'])
          .where('project_id', '=', project.id)
          .where(sql<SqlBool>`${typeId}::uuid = any(type_ids)`)
          .orderBy('field_id')
          .execute();
        for (const s of switches) {
          const rest = (s.type_ids ?? []).filter((id) => id !== typeId);
          const next = follow && !rest.includes(follow.id) ? [...rest, follow.id] : rest;
          const typeIds = next.length > 0 ? next : null;
          const enabled = next.length > 0 && s.enabled;
          await trx
            .updateTable('custom_field_project')
            .set({ type_ids: typeIds, enabled })
            .where('project_id', '=', project.id)
            .where('field_id', '=', s.field_id)
            .execute();
          await record({
            action: 'project_field_changed',
            details: {
              fieldId: s.field_id,
              enabled,
              required: s.required,
              typeIds,
              fields: enabled === s.enabled ? ['typeIds'] : ['enabled', 'typeIds'],
            },
          });
        }
        return true;
      },
    );
  }

  // At the end, reachable from any status (decision 11).
  addStatus(access: Access, key: string, body: AddStatus): Promise<ProjectSettings> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'status_added', details: {} },
      async (trx, project, _live, record) => {
        if ((await activeCount(trx, 'status', project.id)) >= 100)
          throw settingsError.tooMany('statuses');
        await nameFree(trx, 'status', project.id, body.name, null);
        if (!fits(body.category, body.color)) throw validationFailed({ color: 'invalid_value' });
        const resolutions = body.resolutions ?? [];
        checkResolutions(body.category, resolutions);
        const { id } = await trx
          .insertInto('status')
          .values({
            project_id: project.id,
            name: body.name,
            category: body.category,
            color: body.color,
            resolutions,
            position: await nextPosition(trx, 'status', project.id),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await trx
          .insertInto('workflow_transition')
          .values({
            project_id: project.id,
            from_status_id: null,
            to_status_id: id,
            name: body.name,
          })
          .execute();
        await record({ action: 'status_added', details: { statusId: id } });
        return true;
      },
    );
  }

  // The row as it would be after the change, diffed against the stored one in a fixed order, then written in one UPDATE: category, colour and cleared resolutions together, since the status_resolutions check would refuse a done status leaving done between two statements.
  changeStatus(
    access: Access,
    key: string,
    statusId: string,
    body: ChangeStatus,
  ): Promise<ProjectSettings> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'status_changed', details: { statusId } },
      async (trx, project, _live, record) => {
        const stored = await activeStatus(trx, project.id, statusId);
        const category = body.category ?? stored.category;
        // A sent colour must fit; a stored one that no longer fits takes the category's first (decision 14).
        if (body.color !== undefined && !fits(category, body.color))
          throw validationFailed({ color: 'invalid_value' });
        const color =
          body.color ??
          (fits(category, stored.color) ? stored.color : STATUS_COLOURS_BY_CATEGORY[category][0]);
        if (category !== 'done' && body.resolutions !== undefined && body.resolutions.length > 0)
          throw validationFailed({ resolutions: 'invalid_value' });
        // Leaving done clears them (decision 9).
        const resolutions = category === 'done' ? (body.resolutions ?? stored.resolutions) : [];
        checkResolutions(category, resolutions);
        const name = body.name ?? stored.name;
        const fields: ('name' | 'color' | 'category' | 'resolutions')[] = [];
        if (name !== stored.name) fields.push('name');
        if (color !== stored.color) fields.push('color');
        if (category !== stored.category) fields.push('category');
        if (JSON.stringify(resolutions) !== JSON.stringify(stored.resolutions))
          fields.push('resolutions');
        if (fields.length === 0) return false;
        // The import maps resolutions onto done statuses as they are (milestone 4, decision 13).
        if (
          (fields.includes('category') || fields.includes('resolutions')) &&
          project.importingSince !== null
        )
          throw settingsError.importing();
        if (fields.includes('name')) await nameFree(trx, 'status', project.id, name, statusId);
        if (category !== stored.category) {
          if (await inUse(trx, 'status_id', project.id, statusId))
            throw settingsError.statusInUse();
          await keepsCategory(trx, project.id, statusId, stored.category);
        }
        await trx
          .updateTable('status')
          .set({ name, color, category, resolutions })
          .where('id', '=', statusId)
          .execute();
        // A transition is named after its target (decision 11).
        if (fields.includes('name'))
          await trx
            .updateTable('workflow_transition')
            .set({ name })
            .where('project_id', '=', project.id)
            .where('to_status_id', '=', statusId)
            .execute();
        if (fields.includes('name'))
          await renameInViews(trx, project.id, 'status', stored.name, name);
        await record({ action: 'status_changed', details: { statusId, fields } });
        return true;
      },
    );
  }

  reorderStatuses(access: Access, key: string, body: Reorder): Promise<ProjectSettings> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'statuses_reordered', details: {} },
      async (trx, project, _live, record) => {
        if (!(await reorder(trx, 'status', project.id, body.ids))) return false;
        await record({ action: 'statuses_reordered', details: {} });
        return true;
      },
    );
  }

  // Moves its issues to `moveTo` with the resolution that status asks for, removes the transitions to and from it (transitions are not history), and retires it (decisions 7, 11).
  retireStatus(
    access: Access,
    key: string,
    statusId: string,
    body: Retire,
  ): Promise<ProjectSettings> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'status_retired', details: { statusId } },
      async (trx, project, _live, record) => {
        if (project.importingSince !== null) throw settingsError.importing();
        const status = await activeStatus(trx, project.id, statusId);
        await keepsCategory(trx, project.id, statusId, status.category);
        const used = await inUse(trx, 'status_id', project.id, statusId);
        let to: Awaited<ReturnType<typeof activeStatus>> | null = null;
        if (body.moveTo === undefined) {
          if (used) throw validationFailed({ moveTo: 'required' });
          if (body.resolution !== undefined)
            throw validationFailed({ resolution: 'invalid_value' });
        } else {
          if (body.moveTo === statusId) throw validationFailed({ moveTo: 'invalid_value' });
          to = (await activeStatusOrNone(trx, project.id, body.moveTo)) ?? null;
          if (!to) throw validationFailed({ moveTo: 'unknown' });
          if (to.resolutions.length > 0 && body.resolution === undefined)
            throw validationFailed({ resolution: 'required' });
          // Exact, as stored: the list is what a person picks from.
          if (body.resolution !== undefined && !to.resolutions.includes(body.resolution))
            throw validationFailed({ resolution: 'invalid_value' });
        }
        const issuesMoved =
          used && to
            ? await this.issues.moveAllToStatus(
                trx,
                access.caller,
                project.id,
                status,
                to,
                body.resolution ?? null,
              )
            : 0;
        await trx
          .deleteFrom('workflow_transition')
          .where('project_id', '=', project.id)
          .where((eb) =>
            eb.or([eb('from_status_id', '=', statusId), eb('to_status_id', '=', statusId)]),
          )
          .execute();
        await trx
          .updateTable('status')
          .set({ retired_at: sql<Date>`now()` })
          .where('id', '=', statusId)
          .execute();
        // The code rules that move issues to it switch off with it (code rules design, decision 8): no issue moves to a retired status.
        await trx
          .updateTable('code_rule')
          .set({ enabled: false, off_reason: 'status_retired', updated_at: sql<Date>`now()` })
          .where('to_status_id', '=', statusId)
          .where('off_reason', 'is', null)
          .execute();
        await record({
          action: 'status_retired',
          details: { statusId, movedTo: to?.id ?? null, issuesMoved },
        });
        return true;
      },
    );
  }

  // Replaces every transition of the project (decision 11): each active status once as a target, reachable from any status (one `from null` row) or from the sources listed (one row each, none for a target nothing reaches), never from itself. A transition is named after its target.
  setWorkflow(access: Access, key: string, body: Workflow): Promise<ProjectSettings> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'workflow_changed', details: {} },
      async (trx, project, _live, record) => {
        const statuses = await trx
          .selectFrom('status')
          .select(['id', 'name'])
          .where('project_id', '=', project.id)
          .where('retired_at', 'is', null)
          .execute();
        const names = new Map(statuses.map((s) => [s.id, s.name]));
        const targets = body.targets.map((t) => t.toStatusId);
        const valid =
          new Set(targets).size === targets.length &&
          targets.length === names.size &&
          targets.every((id) => names.has(id)) &&
          body.targets.every(
            (t) =>
              t.from === 'any' ||
              (new Set(t.from).size === t.from.length &&
                t.from.every((from) => names.has(from) && from !== t.toStatusId)),
          );
        if (!valid) throw validationFailed({ targets: 'invalid_value' });
        // Each target's sources as one comparable word: 'any' for the one `from null` row, else the source ids sorted; a stored target with a `from null` row and listed ones too (only SQL by hand makes it) never equals what is sent, so it is rewritten.
        const sources = (from: readonly (string | null)[]) =>
          from.length === 1 && from[0] === null ? 'any' : from.map(String).sort().join(',');
        const wanted = new Map(
          body.targets.map((t) => [t.toStatusId, t.from === 'any' ? 'any' : sources(t.from)]),
        );
        const stored = await trx
          .selectFrom('workflow_transition')
          .select(['from_status_id', 'to_status_id'])
          .where('project_id', '=', project.id)
          .execute();
        const storedFrom = new Map<string, (string | null)[]>();
        for (const row of stored)
          storedFrom.set(row.to_status_id, [
            ...(storedFrom.get(row.to_status_id) ?? []),
            row.from_status_id,
          ]);
        // The targets whose sources changed, by id (an audit entry names no status), in the order sent.
        const statusIds = targets.filter(
          (to) => wanted.get(to) !== sources(storedFrom.get(to) ?? []),
        );
        const strays = [...storedFrom.keys()].some((to) => !wanted.has(to));
        if (statusIds.length === 0 && !strays) return false;
        await trx.deleteFrom('workflow_transition').where('project_id', '=', project.id).execute();
        const rows = body.targets.flatMap((t) =>
          (t.from === 'any' ? [null] : t.from).map((from) => ({
            project_id: project.id,
            from_status_id: from,
            to_status_id: t.toStatusId,
            name: names.get(t.toStatusId) ?? '',
          })),
        );
        if (rows.length > 0) await trx.insertInto('workflow_transition').values(rows).execute();
        await record({ action: 'workflow_changed', details: { statusIds } });
        return true;
      },
    );
  }

  private command(
    access: Access,
    key: string,
    version: number,
    refused: AuditChange,
    work: ConfigWork,
  ): Promise<ProjectSettings> {
    return configCommand(this.db, this.audit, access, key, { version, refused }, work);
  }
}

type ConfigTable = 'issue_type' | 'status';

// 422 name taken among the project's active rows other than `exceptId` (the row being renamed: its own name in another case is no clash), in any case as the database lower-cases, as the partial unique index that is the backstop does (decision 12).
async function nameFree(
  trx: Kysely<DB>,
  table: ConfigTable,
  projectId: string,
  name: string,
  exceptId: string | null,
): Promise<void> {
  const clash = await trx
    .selectFrom(table)
    .select('id')
    .where('project_id', '=', projectId)
    .where('retired_at', 'is', null)
    .where(sql<SqlBool>`lower(name) = lower(${name})`)
    .where('id', 'is distinct from', exceptId)
    .executeTakeFirst();
  if (clash) throw validationFailed({ name: 'taken' });
}

const activeTypeOrNone = (trx: Kysely<DB>, projectId: string, typeId: string) =>
  trx
    .selectFrom('issue_type')
    .select(['id', 'name', 'icon', 'level'])
    .where('project_id', '=', projectId)
    .where('id', '=', typeId)
    .where('retired_at', 'is', null)
    .executeTakeFirst();

// A path id that is retired or of another project: 404.
async function activeType(trx: Kysely<DB>, projectId: string, typeId: string) {
  const type = await activeTypeOrNone(trx, projectId, typeId);
  if (!type) throw settingsError.typeNotFound();
  return type;
}

// Decision 8: another active standard type stays, or 409.
async function keepsStandardType(trx: Kysely<DB>, projectId: string, typeId: string) {
  const other = await trx
    .selectFrom('issue_type')
    .select('id')
    .where('project_id', '=', projectId)
    .where('retired_at', 'is', null)
    .where('level', '=', 'standard')
    .where('id', '!=', typeId)
    .executeTakeFirst();
  if (!other) throw settingsError.lastStandardType();
}

const activeStatusOrNone = async (trx: Kysely<DB>, projectId: string, statusId: string) => {
  const row = await trx
    .selectFrom('status')
    .select(['id', 'name', 'category', 'color', 'resolutions'])
    .where('project_id', '=', projectId)
    .where('id', '=', statusId)
    .where('retired_at', 'is', null)
    .executeTakeFirst();
  return row && { ...row, category: row.category as StatusCategory };
};

// A path id that is retired or of another project: 404.
async function activeStatus(trx: Kysely<DB>, projectId: string, statusId: string) {
  const status = await activeStatusOrNone(trx, projectId, statusId);
  if (!status) throw settingsError.statusNotFound();
  return status;
}

// Decision 8: another active status of the category stays, or 409.
async function keepsCategory(
  trx: Kysely<DB>,
  projectId: string,
  statusId: string,
  category: StatusCategory,
) {
  const other = await trx
    .selectFrom('status')
    .select('id')
    .where('project_id', '=', projectId)
    .where('retired_at', 'is', null)
    .where('category', '=', category)
    .where('id', '!=', statusId)
    .executeTakeFirst();
  if (!other) throw settingsError.lastInCategory();
}

// Whether the colour's glyph fits the category (decision 14).
const fits = (category: StatusCategory, color: string) =>
  (STATUS_COLOURS_BY_CATEGORY[category] as readonly string[]).includes(color);

// Resolutions on done statuses only, each once in any case (decision 10); the contract holds the count and each length.
function checkResolutions(category: StatusCategory, resolutions: readonly string[]): void {
  if (category !== 'done' && resolutions.length > 0)
    throw validationFailed({ resolutions: 'invalid_value' });
  if (new Set(resolutions.map((r) => r.toLowerCase())).size !== resolutions.length)
    throw validationFailed({ resolutions: 'taken' });
}

// Whether a live issue of the project is in the type or status.
const inUse = async (
  trx: Kysely<DB>,
  column: 'type_id' | 'status_id',
  projectId: string,
  id: string,
) =>
  (await trx
    .selectFrom('issue')
    .select('id')
    .where('project_id', '=', projectId)
    .where(column, '=', id)
    .where('deleted_at', 'is', null)
    .limit(1)
    .executeTakeFirst()) !== undefined;

const activeCount = async (trx: Kysely<DB>, table: ConfigTable, projectId: string) =>
  (
    await trx
      .selectFrom(table)
      .select(sql<number>`count(*)::int`.as('n'))
      .where('project_id', '=', projectId)
      .where('retired_at', 'is', null)
      .executeTakeFirstOrThrow()
  ).n;

// After every row, retired ones included, so a new row never shares a position.
const nextPosition = async (trx: Kysely<DB>, table: ConfigTable, projectId: string) =>
  (
    await trx
      .selectFrom(table)
      .select(sql<number>`coalesce(max(position), -1) + 1`.as('next'))
      .where('project_id', '=', projectId)
      .executeTakeFirstOrThrow()
  ).next;

// Rewrites the positions of the active rows from `ids`, which must be exactly them (decision 13); false when the order is the same.
async function reorder(
  trx: Kysely<DB>,
  table: ConfigTable,
  projectId: string,
  ids: readonly string[],
): Promise<boolean> {
  const active = await trx
    .selectFrom(table)
    .select('id')
    .where('project_id', '=', projectId)
    .where('retired_at', 'is', null)
    .orderBy('position')
    .orderBy('id')
    .execute();
  const same =
    new Set(ids).size === ids.length &&
    ids.length === active.length &&
    active.every((row) => ids.includes(row.id));
  if (!same) throw validationFailed({ ids: 'invalid_value' });
  if (active.every((row, index) => row.id === ids[index])) return false;
  await sql`update ${sql.table(table)} t set position = o.position - 1 from unnest(${[...ids]}::uuid[]) with ordinality as o(id, position) where t.id = o.id and t.project_id = ${projectId}`.execute(
    trx,
  );
  return true;
}
