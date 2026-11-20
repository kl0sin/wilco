import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  ACTIVITY_DAYS,
  ASSIGNED_CAP,
  type CreateProject,
  type IssueType,
  type PersonRef,
  PROJECT_KEY,
  type Project,
  type ProjectDetail,
  type ProjectListItem,
  type StatusCategory,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { allowed, type ProjectSubject } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { visibleProjectIds } from '../access/visible-projects.js';
import { AuditLogService, byCaller } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { organisationId } from '../db/organisation.js';
import { apiError } from '../http/api-error.js';
import { httpsImage } from '../people/https-image.js';
import { TEMPLATES } from './templates/index.js';

const refuse = {
  forbidden: () => apiError(403, 'forbidden', 'You are not allowed to do this.'),
  keyTaken: () =>
    apiError(409, 'project_key_taken', 'This key is already used by another project.'),
  notFound: () => apiError(404, 'project_not_found', 'Project not found'),
};

@Injectable()
export class ProjectService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  // Creates the project and copies its template's rows in one transaction. The ability is checked before the key, so a Member learns nothing about which keys exist.
  async create(access: Access, input: CreateProject): Promise<Project> {
    const { caller } = access;
    if (
      !allowed(
        access.ability,
        'create',
        subject('Project', { id: 'new', visibility: 'organisation' }),
      )
    ) {
      await this.audit.record({
        action: 'project_created',
        outcome: 'denied',
        ...byCaller(caller),
        details: { key: input.key },
      });
      throw refuse.forbidden();
    }
    const template = TEMPLATES[input.template];
    return this.db.transaction().execute(async (trx) => {
      // The ability is the guard's: a caller disabled since then is stopped here, with nothing written. `for share` waits for a disable that is being written and then reads it, so none can commit between this read and the commit below.
      const active = await trx
        .selectFrom('user')
        .select(sql<number>`1`.as('one'))
        .where('id', '=', caller.userId)
        .where('disabled_at', 'is', null)
        .forShare()
        .executeTakeFirst();
      if (!active) throw refuse.forbidden();

      const project = await trx
        .insertInto('project')
        .values({
          org_id: await organisationId(trx),
          key: input.key,
          name: input.name,
          description: input.description || null,
          created_by: caller.userId,
        })
        .onConflict((conflict) => conflict.columns(['org_id', 'key']).doNothing())
        .returning(['id', 'key', 'name', 'description'])
        .executeTakeFirst();
      if (!project) throw refuse.keyTaken();

      await trx
        .insertInto('issue_type')
        .values(
          template.types.map((type, position) => ({ ...type, project_id: project.id, position })),
        )
        .execute();
      const statuses = await trx
        .insertInto('status')
        .values(
          template.statuses.map((status, position) => ({
            project_id: project.id,
            name: status.name,
            category: status.category,
            color: status.color,
            resolutions: [...(status.resolutions ?? [])],
            position,
          })),
        )
        .returning(['id', 'name'])
        .execute();
      // 'any': one transition per status, from any status.
      await trx
        .insertInto('workflow_transition')
        .values(
          statuses.map((status) => ({
            project_id: project.id,
            from_status_id: null,
            to_status_id: status.id,
            name: status.name,
          })),
        )
        .execute();
      await this.audit.record(
        {
          action: 'project_created',
          outcome: 'success',
          ...byCaller(caller),
          target: { type: 'project', id: project.id },
          details: { key: input.key, template: input.template },
        },
        trx,
      );
      return project;
    });
  }

  // The projects the caller can see, the most recently changed first, then by name. One query whatever the number of projects, issues or history rows: every figure below reads one project's range of an index (see migration 0004), and none but the deprecated `openIssueCount` counts all of a project's issues or history. History of a deleted issue counts nowhere, as no read shows a deleted issue.
  async list(access: Access): Promise<ProjectListItem[]> {
    // An anti-join through `issue_deleted`, which holds the deleted issues only, so it never reads the issue table.
    const notDeleted = sql`not exists (select 1 from issue d where d.id = e.issue_id and d.deleted_at is not null)`;
    const { rows } = await sql<{
      id: string;
      key: string;
      name: string;
      description: string | null;
      visibility: ProjectSubject['visibility'];
      openIssueCount: number;
      assignedToMe: number;
      activity: number[];
      lastChangeAt: Date | null;
      recentActors: PersonRef[] | null;
    }>`
      with today as (select (now() at time zone 'UTC')::date as day)
      select p.id, p.key, p.name, p.description, p.visibility,
        (select count(*)::int from issue i
          where i.project_id = p.id and i.resolved_at is null and i.deleted_at is null) as "openIssueCount",
        (select count(*)::int from (
          select 1 from issue i join status s on s.id = i.status_id
          where i.assignee_id = ${access.caller.userId} and i.project_id = p.id
            and i.resolved_at is null and i.deleted_at is null and s.category <> 'done'
          limit ${ASSIGNED_CAP}) mine) as "assignedToMe",
        (select array_agg(coalesce(c.n, 0) order by g) from generate_series(1 - ${ACTIVITY_DAYS}::int, 0) g
          left join (
            select (e.occurred_at at time zone 'UTC')::date as day, count(*)::int as n from issue_event e
            where e.project_id = p.id and ${notDeleted}
              and e.occurred_at >= (today.day + 1 - ${ACTIVITY_DAYS}::int)::timestamp at time zone 'UTC'
            group by 1
          ) c on c.day = today.day + g) as activity,
        (select e.occurred_at from issue_event e
          where e.project_id = p.id and ${notDeleted}
          order by e.occurred_at desc limit 1) as "lastChangeAt",
        (select json_agg(json_build_object('id', u.id, 'name', u.name, 'image', u.image) order by r.last desc, r.actor_id)
          from (
            select e.actor_id, max(e.occurred_at) as last from issue_event e
            where e.project_id = p.id and ${notDeleted}
              and e.occurred_at >= now() - interval '30 days' and e.actor_id is not null
            group by e.actor_id order by last desc, e.actor_id limit 3
          ) r join "user" u on u.id = r.actor_id) as "recentActors"
      from project p cross join today
      where p.id in (${visibleProjectIds(this.db, access.bindings)})
      order by "lastChangeAt" desc nulls last, lower(p.name), p.key
    `.execute(this.db);
    return rows
      .filter((row) =>
        allowed(
          access.ability,
          'read',
          subject('Project', { id: row.id, visibility: row.visibility }),
        ),
      )
      .map((row) => ({
        id: row.id,
        key: row.key,
        name: row.name,
        description: row.description,
        openIssueCount: row.openIssueCount,
        assignedToMe: row.assignedToMe,
        activity: row.activity,
        lastChangeAt: row.lastChangeAt?.toISOString() ?? null,
        recentActors: (row.recentActors ?? []).map((person) => ({
          id: person.id,
          name: person.name,
          image: httpsImage(person.image),
        })),
      }));
  }

  // The project's types and statuses by position, and its transitions by the position of their target. One the caller cannot see answers like one that does not exist.
  async getSchema(access: Access, key: string): Promise<ProjectDetail> {
    if (!PROJECT_KEY.test(key)) throw refuse.notFound(); // a key that cannot exist, a NUL included, never reaches the database
    const project = await this.db
      .selectFrom('project')
      .select(['id', 'key', 'name', 'description', 'visibility'])
      .where('key', '=', key)
      .where('id', 'in', visibleProjectIds(this.db, access.bindings))
      .executeTakeFirst();
    if (
      !project ||
      !allowed(
        access.ability,
        'read',
        subject('Project', {
          id: project.id,
          visibility: project.visibility as ProjectSubject['visibility'],
        }),
      )
    )
      throw refuse.notFound();

    const [types, statuses, transitions] = await Promise.all([
      this.db
        .selectFrom('issue_type')
        .select(['id', 'name', 'icon', 'level'])
        .where('project_id', '=', project.id)
        .orderBy('position')
        .execute(),
      this.db
        .selectFrom('status')
        .select(['id', 'name', 'category', 'color', 'resolutions'])
        .where('project_id', '=', project.id)
        .orderBy('position')
        .execute(),
      this.db
        .selectFrom('workflow_transition as t')
        .innerJoin('status as target', 'target.id', 't.to_status_id')
        .select(['t.id', 't.name', 't.from_status_id', 't.to_status_id'])
        .where('t.project_id', '=', project.id)
        .orderBy('target.position')
        .orderBy('t.id')
        .execute(),
    ]);
    return {
      id: project.id,
      key: project.key,
      name: project.name,
      description: project.description,
      types: types.map((type) => ({ ...type, level: type.level as IssueType['level'] })),
      statuses: statuses.map((status) => ({
        ...status,
        category: status.category as StatusCategory,
      })),
      transitions: transitions.map((transition) => ({
        id: transition.id,
        name: transition.name,
        fromStatusId: transition.from_status_id,
        toStatusId: transition.to_status_id,
      })),
    };
  }
}
