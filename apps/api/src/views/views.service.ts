import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  type ChangeView,
  type CreateView,
  type ProjectView,
  type ReorderViews,
  type ViewPage,
  viewQuerySchema,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { stillActive } from '../access/still-active.js';
import { readableProject } from '../access/visible-projects.js';
import { type AuditChange, AuditLogService, byCaller } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { isUniqueViolation } from '../db/unique-violation.js';
import { apiError, forbidden, validationFailed } from '../http/api-error.js';
import { lockProject, stillMay } from '../issues/sprint-settle.js';
import { httpsImage } from '../people/https-image.js';
import { settingsError } from '../projects/config-command.js';

// A project keeps at most this many views that are not removed; no sentence names the number.
export const VIEWS_CAP = 50;

const refuse = {
  notFound: () => apiError(404, 'view_not_found', 'View not found'),
  query: () => apiError(422, 'view_query', 'This view keeps something its page does not.'),
  nameTaken: () => apiError(409, 'view_name_taken', 'The project has a view by that name already.'),
  changed: () => apiError(409, 'view_changed', 'This view has changed since you loaded it.'),
  full: () => apiError(409, 'views_full', 'The project has as many views as it can keep.'),
};

type RecordChange = (change: AuditChange) => Promise<void>;

// The saved query in its canonical form, or 422 `view_query`: nothing is ever dropped, so a view never widens.
function checked(page: ViewPage, query: string): string {
  const parsed = viewQuerySchema(page).safeParse(query);
  if (!parsed.success) throw refuse.query();
  return parsed.data;
}

// The views of one project, or one view by id (removed ones only when asked), as the contract answers them.
function viewRows(db: Kysely<DB>, projectId: string) {
  return db
    .selectFrom('project_view as v')
    .innerJoin('user as made', 'made.id', 'v.created_by')
    .innerJoin('user as changed', 'changed.id', 'v.updated_by')
    .select([
      'v.id',
      'v.page',
      'v.name',
      'v.query',
      'v.position',
      'v.version',
      'v.updated_at',
      'v.removed_at',
      'made.id as made_id',
      'made.name as made_name',
      'made.image as made_image',
      'changed.id as changed_id',
      'changed.name as changed_name',
      'changed.image as changed_image',
    ])
    .where('v.project_id', '=', projectId);
}
type Row = Awaited<ReturnType<ReturnType<typeof viewRows>['executeTakeFirstOrThrow']>>;
const toView = (row: Row): ProjectView => ({
  id: row.id,
  page: row.page as ViewPage,
  name: row.name,
  query: row.query,
  position: row.position,
  version: row.version,
  createdBy: { id: row.made_id, name: row.made_name, image: httpsImage(row.made_image) },
  updatedBy: { id: row.changed_id, name: row.changed_name, image: httpsImage(row.changed_image) },
  updatedAt: row.updated_at.toISOString(),
});

// A project's saved views (design 2026-11-30-wilco-views): read by whoever reads the project, written by whoever may plan in it (its Members and Admins), each write audited by ids. Every write of `project_view` lives in this file, the renames' rewrite of queries aside (project-workflow.service.ts).
@Injectable()
export class ViewsService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  async list(access: Access, key: string): Promise<ProjectView[]> {
    const project = await readableProject(this.db, access, key);
    return this.live(this.db, project.id);
  }

  create(access: Access, key: string, body: CreateView): Promise<ProjectView> {
    return this.write(
      access,
      key,
      { action: 'view_created', details: { page: body.page } },
      async (trx, projectId, record) => {
        const query = checked(body.page, body.query);
        const { live, last } = await trx
          .selectFrom('project_view')
          .select([
            sql<number>`count(*)::int`.as('live'),
            sql<number>`coalesce(max(position), -1)::int`.as('last'),
          ])
          .where('project_id', '=', projectId)
          .where('removed_at', 'is', null)
          .executeTakeFirstOrThrow();
        if (live >= VIEWS_CAP) throw refuse.full();
        const { id } = await named(
          trx
            .insertInto('project_view')
            .values({
              project_id: projectId,
              page: body.page,
              name: body.name,
              query,
              position: last + 1,
              created_by: access.caller.userId,
              updated_by: access.caller.userId,
            })
            .returning('id')
            .executeTakeFirstOrThrow(),
        );
        await record({ action: 'view_created', details: { viewId: id, page: body.page } });
        return this.one(trx, projectId, id);
      },
    );
  }

  change(access: Access, key: string, id: string, body: ChangeView): Promise<ProjectView> {
    return this.write(
      access,
      key,
      { action: 'view_changed', details: { viewId: id } },
      async (trx, projectId, record) => {
        const view = await this.locked(trx, projectId, id, body.version);
        const query = body.query === undefined ? view.query : checked(view.page, body.query);
        const name = body.name ?? view.name;
        const fields = [
          ...(name !== view.name ? ['name' as const] : []),
          ...(query !== view.query ? ['query' as const] : []),
        ];
        if (fields.length === 0) return this.one(trx, projectId, id);
        await named(
          trx
            .updateTable('project_view')
            .set((eb) => ({
              name,
              query,
              version: eb('version', '+', 1),
              updated_by: access.caller.userId,
              updated_at: sql<Date>`now()`,
            }))
            .where('id', '=', id)
            .execute(),
        );
        await record({ action: 'view_changed', details: { viewId: id, fields } });
        return this.one(trx, projectId, id);
      },
    );
  }

  reorder(access: Access, key: string, body: ReorderViews): Promise<ProjectView[]> {
    return this.write(
      access,
      key,
      { action: 'views_reordered', details: {} },
      async (trx, projectId, record) => {
        const live = await trx
          .selectFrom('project_view')
          .select(['id', 'position'])
          .where('project_id', '=', projectId)
          .where('removed_at', 'is', null)
          .orderBy('position')
          .forUpdate()
          .execute();
        // Every view once, nothing else (as statuses are ordered).
        const ids = live.map((row) => row.id);
        if (ids.length !== body.ids.length || !body.ids.every((each) => ids.includes(each)))
          throw validationFailed({ ids: 'invalid_value' });
        if (body.ids.every((each, at) => ids[at] === each)) return this.live(trx, projectId);
        for (const [position, each] of body.ids.entries())
          await trx.updateTable('project_view').set({ position }).where('id', '=', each).execute();
        await record({ action: 'views_reordered', details: {} });
        return this.live(trx, projectId);
      },
    );
  }

  remove(access: Access, key: string, id: string, version: number): Promise<ProjectView> {
    return this.write(
      access,
      key,
      { action: 'view_removed', details: { viewId: id } },
      async (trx, projectId, record) => {
        await this.locked(trx, projectId, id, version);
        await trx
          .updateTable('project_view')
          // Only the removal: a view put back reads as it was, made and last changed by whom it was.
          .set((eb) => ({ removed_at: sql<Date>`now()`, version: eb('version', '+', 1) }))
          .where('id', '=', id)
          .execute();
        await record({ action: 'view_removed', details: { viewId: id } });
        return this.one(trx, projectId, id, true);
      },
    );
  }

  restore(access: Access, key: string, id: string, version: number): Promise<ProjectView> {
    return this.write(
      access,
      key,
      { action: 'view_restored', details: { viewId: id } },
      async (trx, projectId, record) => {
        await this.locked(trx, projectId, id, version, true);
        const { live } = await trx
          .selectFrom('project_view')
          .select(sql<number>`count(*)::int`.as('live'))
          .where('project_id', '=', projectId)
          .where('removed_at', 'is', null)
          .executeTakeFirstOrThrow();
        if (live >= VIEWS_CAP) throw refuse.full();
        // Back at its old position: the list is ordered by position, so it lands where it stood.
        await named(
          trx
            .updateTable('project_view')
            .set((eb) => ({ removed_at: null, version: eb('version', '+', 1) }))
            .where('id', '=', id)
            .execute(),
        );
        await record({ action: 'view_restored', details: { viewId: id } });
        return this.one(trx, projectId, id);
      },
    );
  }

  private async live(db: Kysely<DB>, projectId: string): Promise<ProjectView[]> {
    const found = await viewRows(db, projectId)
      .where('v.removed_at', 'is', null)
      .orderBy('v.position')
      .orderBy('v.id')
      .execute();
    return found.map(toView);
  }

  private async one(
    db: Kysely<DB>,
    projectId: string,
    id: string,
    removed = false,
  ): Promise<ProjectView> {
    const row = await viewRows(db, projectId)
      .where('v.id', '=', id)
      .where('v.removed_at', removed ? 'is not' : 'is', null)
      .executeTakeFirst();
    if (!row) throw refuse.notFound();
    return toView(row);
  }

  // The view under its row lock, live (or removed, for a restore), at the version the caller read: else 404 or 409 `view_changed`, so an Undo never overwrites a later change.
  private async locked(
    trx: Kysely<DB>,
    projectId: string,
    id: string,
    version: number,
    removed = false,
  ): Promise<{ page: ViewPage; name: string; query: string }> {
    const row = await trx
      .selectFrom('project_view')
      .select(['page', 'name', 'query', 'version', 'removed_at'])
      .where('project_id', '=', projectId)
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!row || (row.removed_at !== null && !removed)) throw refuse.notFound();
    if (row.version !== version || (removed && row.removed_at === null)) throw refuse.changed();
    return { page: row.page as ViewPage, name: row.name, query: row.query };
  }

  // Every write's start, as PlanningService's: a project the caller cannot read is 404; one read without `plan` (a Viewer, a read token) is 403, recorded before any lock; then the project lock, the caller still active and still allowed on the project as it is now, and an archived project refused.
  private async write<T>(
    access: Access,
    key: string,
    refused: AuditChange,
    work: (trx: Kysely<DB>, projectId: string, record: RecordChange) => Promise<T>,
  ): Promise<T> {
    const project = await readableProject(this.db, access, key);
    const target = { type: 'project' as const, id: project.id };
    if (
      !allowed(
        access.ability,
        'plan',
        subject('Project', { id: project.id, visibility: project.visibility }),
      )
    ) {
      await this.audit.record({
        ...refused,
        outcome: 'denied',
        ...byCaller(access.caller),
        target,
      });
      throw forbidden();
    }
    return this.db.transaction().execute(async (trx) => {
      const locked = await lockProject(trx, project.id);
      await stillActive(trx, access, project.id);
      stillMay(access, locked, 'plan');
      if (locked.archived_at !== null) throw settingsError.archived();
      return work(trx, project.id, (change) =>
        this.audit.record(
          { ...change, outcome: 'success', ...byCaller(access.caller), target },
          trx,
        ),
      );
    });
  }
}

// A name taken by another live view of the project: 409 `view_name_taken`.
async function named<T>(write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (isUniqueViolation(error, 'project_view_name')) throw refuse.nameTaken();
    throw error;
  }
}

// A status or a type renamed: every saved query of the project that names it by its old name, case-folded as the filters match, names it by the new one, in the rename's own transaction (removed views too, so Undo brings back a view that still finds it). Status names are `status` on Issues and `stage` on Ideas; type names are `type`. Labels have no rename, epics are keys, people and options are ids.
export async function renameInViews(
  trx: Kysely<DB>,
  projectId: string,
  what: 'status' | 'type',
  from: string,
  to: string,
): Promise<void> {
  const keys = what === 'status' ? ['status', 'stage'] : ['type'];
  const old = from.toLowerCase();
  const saved = await trx
    .selectFrom('project_view')
    .select(['id', 'query', 'removed_at'])
    .where('project_id', '=', projectId)
    .forUpdate()
    .execute();
  for (const view of saved) {
    const next = new URLSearchParams();
    for (const [key, value] of new URLSearchParams(view.query))
      next.append(key, keys.includes(key) && value.toLowerCase() === old ? to : value);
    const query = next.toString();
    if (query === view.query) continue;
    // A live view's version moves, so a write read before the rename is stale (409) and never brings the old name back. A removed view keeps its removal's version, so its Undo still puts it back. `updated_by` and `updated_at` stay: the menu's "Changed by" names a person's change.
    await trx
      .updateTable('project_view')
      .set(view.removed_at === null ? { query, version: sql`version + 1` } : { query })
      .where('id', '=', view.id)
      .execute();
  }
}
