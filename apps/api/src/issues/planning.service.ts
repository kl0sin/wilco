import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  type ChangeSprint,
  type CreateSprint,
  OPEN_SPRINTS_CAP,
  SPRINT_NUMBER,
  type SprintList,
  type Visibility,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { stillActive } from '../access/still-active.js';
import { projectNotFound, readableProject } from '../access/visible-projects.js';
import { type AuditDetails, AuditLogService, byCaller } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError, forbidden, validationFailed } from '../http/api-error.js';
import { addDays, daysBetween, sprintList, todayOf } from './sprint-settle.js';

const refuse = {
  sprintNotFound: () => apiError(404, 'sprint_not_found', 'Sprint not found'),
  sprintEnded: () => apiError(409, 'sprint_ended', 'This sprint has ended.'),
  tooManySprints: () =>
    apiError(422, 'too_many_sprints', `A project has at most ${OPEN_SPRINTS_CAP} open sprints.`),
  versionConflict: (version: number) =>
    apiError(409, 'version_conflict', 'This sprint has changed since you loaded it.', { version }),
};

type ReadableProject = { id: string; key: string; visibility: string };
type SprintAction = 'sprint_created' | 'sprint_changed' | 'sprint_ended';
// A refusal's action with the details of that very action, so the entry type-checks without a cast.
type SprintRefusal = { [A in SprintAction]: { action: A; details: AuditDetails[A] } }[SprintAction];

// A sprint number from the path: anything that cannot be one is a sprint that is not there (M3 decision 4).
const sprintNumber = (raw: string): number | null => (SPRINT_NUMBER.test(raw) ? Number(raw) : null);

// The project row, `for no key update`: every planning command and every create in the project wait for the one before (decision 3). It answers the row as it is now, under the lock (decision 37). Once M7's migration is in the tree it also selects `archived_at`.
export const lockProject = (trx: Kysely<DB>, projectId: string) =>
  trx
    .selectFrom('project')
    .select(['id', 'key', 'visibility'])
    .where('id', '=', projectId)
    .forNoKeyUpdate()
    .executeTakeFirstOrThrow();

// After the lock and stillActive: the caller still reads the project as it is now (else it is a missing project, unrecorded) and still holds `action` on it (else a plain 403, unrecorded, as stillActive answers a lost role). With M7: then `if (row.archived_at !== null) throw M7's project_archived`.
export function stillMay(access: Access, row: ReadableProject, action: 'plan' | 'read'): void {
  const project = subject('Project', { id: row.id, visibility: row.visibility as Visibility });
  if (!allowed(access.ability, 'read', project)) throw projectNotFound(); // the very refusal readableProject answers (visible-projects.ts)
  if (action !== 'read' && !allowed(access.ability, action, project)) throw forbidden();
}

// The MCP words (decision 26) are not sprint names (decision 13).
const RESERVED = new Set(['current', 'next', 'backlog']);
// Compared as a reader sees the name: compatibility forms folded (fullwidth letters) and invisible format characters (a zero-width space, a soft hyphen) dropped.
const reservedName = (name: string | undefined) =>
  name !== undefined &&
  RESERVED.has(
    name
      .normalize('NFKC')
      .replace(/\p{Cf}/gu, '')
      .trim()
      .toLocaleLowerCase('en'),
  );

// Plans the project's sprints; write-path.spec.ts pins which files may write `sprint`.
@Injectable()
export class PlanningService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  async sprints(access: Access, projectKey: string): Promise<SprintList> {
    const project = await readableProject(this.db, access, projectKey);
    return sprintList(this.db, project.id);
  }

  async createSprint(access: Access, projectKey: string, input: CreateSprint): Promise<SprintList> {
    const project = await readableProject(this.db, access, projectKey);
    await this.mayPlan(access, project, {
      action: 'sprint_created',
      details: { projectId: project.id },
    });
    if (reservedName(input.name)) throw validationFailed({ name: 'reserved' });
    return this.db.transaction().execute(async (trx) => {
      const locked = await lockProject(trx, project.id);
      await stillActive(trx, access, project.id);
      stillMay(access, locked, 'plan');
      const open = await trx
        .selectFrom('sprint')
        .select([
          sql<string>`end_date::text`.as('end'),
          sql<number>`end_date - start_date + 1`.as('days'),
        ])
        .where('project_id', '=', project.id)
        .where('ended_at', 'is', null)
        .orderBy('start_date', 'desc')
        .execute();
      if (open.length >= OPEN_SPRINTS_CAP) throw refuse.tooManySprints();
      const last = open[0];
      // The chain (decision 13): the first sprint names its day; every later one starts the day after the last ends.
      let start: string;
      if (last) {
        if (input.startDate !== undefined) throw validationFailed({ startDate: 'chained' });
        start = addDays(last.end, 1);
      } else {
        if (input.startDate === undefined) throw validationFailed({ startDate: 'required' });
        const day = await todayOf(trx);
        if (input.startDate < day) throw validationFailed({ startDate: 'too_small' });
        if (input.startDate > addDays(day, 365)) throw validationFailed({ startDate: 'too_big' });
        start = input.startDate;
      }
      const days = input.weeks !== undefined ? input.weeks * 7 : (last?.days ?? 14);
      const { next } = await trx
        .selectFrom('sprint')
        .select(sql<number>`coalesce(max(number), 0) + 1`.as('next'))
        .where('project_id', '=', project.id)
        .executeTakeFirstOrThrow();
      const { id } = await trx
        .insertInto('sprint')
        .values({
          project_id: project.id,
          number: next,
          name: input.name ?? `Sprint ${next}`,
          goal: input.goal ?? '',
          start_date: start,
          end_date: addDays(start, days - 1),
          created_by: access.caller.userId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.audit.record(
        {
          action: 'sprint_created',
          outcome: 'success',
          ...byCaller(access.caller),
          target: { type: 'sprint', id },
          details: { projectId: project.id, number: next },
        },
        trx,
      );
      return sprintList(trx, project.id);
    });
  }

  async changeSprint(
    access: Access,
    projectKey: string,
    raw: string,
    input: ChangeSprint,
  ): Promise<SprintList> {
    const project = await readableProject(this.db, access, projectKey);
    const number = sprintNumber(raw);
    // The right first, so a refusal is recorded whatever the path holds; never the raw path in the record.
    await this.mayPlan(access, project, {
      action: 'sprint_changed',
      details: number === null ? { projectId: project.id } : { projectId: project.id, number },
    });
    if (number === null) throw refuse.sprintNotFound();
    if (reservedName(input.name)) throw validationFailed({ name: 'reserved' });
    return this.db.transaction().execute(async (trx) => {
      const locked = await lockProject(trx, project.id);
      await stillActive(trx, access, project.id);
      stillMay(access, locked, 'plan');
      const day = await todayOf(trx);
      const sprint = await trx
        .selectFrom('sprint')
        .select([
          'id',
          'name',
          'goal',
          'version',
          'ended_at',
          sql<string>`start_date::text`.as('start'),
          sql<string>`end_date::text`.as('end'),
          sql<boolean>`start_date <= ${day}::date`.as('started'),
          sql<boolean>`exists (select from sprint e where e.project_id = sprint.project_id and e.ended_at is null and e.start_date < sprint.start_date)`.as(
            'chained',
          ),
        ])
        .where('project_id', '=', project.id)
        .where('number', '=', number)
        .executeTakeFirst();
      if (!sprint) throw refuse.sprintNotFound();
      if (sprint.ended_at !== null) throw refuse.sprintEnded();
      if (input.version !== sprint.version) throw refuse.versionConflict(sprint.version);

      // A moved start moves the whole sprint; a new end changes its length (decision 14).
      const start = input.startDate ?? sprint.start;
      const end = input.endDate ?? addDays(sprint.end, daysBetween(sprint.start, start));
      const fields: Record<string, string> = {};
      if (start !== sprint.start) {
        if (sprint.started) fields.startDate = 'started';
        else if (sprint.chained) fields.startDate = 'chained';
        else if (start < day) fields.startDate = 'too_small';
        else if (start > addDays(day, 365)) fields.startDate = 'too_big';
      }
      if (end < start || end < day) fields.endDate = 'too_small';
      else if (daysBetween(start, end) >= 28) fields.endDate = 'too_big';
      if (Object.keys(fields).length > 0) throw validationFailed(fields);

      const changed = (
        [
          ['name', input.name !== undefined && input.name !== sprint.name],
          ['goal', input.goal !== undefined && input.goal !== sprint.goal],
          ['startDate', start !== sprint.start],
          ['endDate', end !== sprint.end],
        ] as const
      ).flatMap(([field, differs]) => (differs ? [field] : []));
      if (changed.length === 0) return sprintList(trx, project.id);

      await trx
        .updateTable('sprint')
        .set((eb) => ({
          name: input.name ?? sprint.name,
          goal: input.goal ?? sprint.goal,
          start_date: start,
          end_date: end,
          version: eb('version', '+', 1),
        }))
        .where('id', '=', sprint.id)
        .execute();
      // The rest of the chain moves by the same days, so it stays whole.
      const shift = daysBetween(sprint.end, end);
      const shifted =
        shift === 0
          ? 0
          : Number(
              (
                await sql`
                  update sprint set start_date = start_date + ${shift}::int, end_date = end_date + ${shift}::int, version = version + 1
                  where project_id = ${project.id} and ended_at is null and id <> ${sprint.id} and start_date > ${sprint.start}::date`.execute(
                  trx,
                )
              ).numAffectedRows ?? 0,
            );
      await this.audit.record(
        {
          action: 'sprint_changed',
          outcome: 'success',
          ...byCaller(access.caller),
          target: { type: 'sprint', id: sprint.id },
          // How many later sprints moved with it (decision 14): no date changes without a record.
          details: { projectId: project.id, number, fields: changed, shifted },
        },
        trx,
      );
      return sprintList(trx, project.id);
    });
  }

  // Readable without the right (a Viewer, a read token): 403, recorded before any lock is taken (decision 20).
  private async mayPlan(
    access: Access,
    project: ReadableProject,
    refusal: SprintRefusal,
  ): Promise<void> {
    const row = subject('Project', {
      id: project.id,
      visibility: project.visibility as Visibility,
    });
    if (allowed(access.ability, 'plan', row)) return;
    await this.audit.record({
      ...refusal,
      outcome: 'denied',
      ...byCaller(access.caller),
      target: { type: 'project', id: project.id },
    });
    throw forbidden();
  }
}
