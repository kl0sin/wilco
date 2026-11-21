import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  ACTIVITY_DAYS,
  ASSIGNED_CAP,
  type CreateProject,
  type IssueType,
  type PersonRef,
  type Project,
  type ProjectDetail,
  type ProjectListItem,
  type ProjectRole,
  type StatusCategory,
  type Visibility,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { allowed, projectRoleOf, type ProjectSubject } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { stillActive } from '../access/still-active.js';
import {
  drifted,
  projectIdIs,
  readableProject,
  readersOf,
  visibleProjectIds,
} from '../access/visible-projects.js';
import { AuditLogService, byCaller } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { containsPattern } from '../db/like.js';
import { organisationId } from '../db/organisation.js';
import { apiError, forbidden } from '../http/api-error.js';
import { httpsImage } from '../people/https-image.js';
import { TEMPLATES } from './templates/index.js';

const refuse = {
  forbidden,
  keyTaken: () =>
    apiError(409, 'project_key_taken', 'This key is already used by another project.'),
};

@Injectable()
export class ProjectService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  // Creates the project, its creator's explicit Admin binding (decision 9) and its template's rows in one transaction. The ability is checked before the key, so a Member learns nothing about which keys exist.
  async create(access: Access, input: CreateProject): Promise<Project> {
    const { caller } = access;
    const visibility = input.visibility ?? 'organisation';
    if (!allowed(access.ability, 'create', subject('Project', { id: 'new', visibility }))) {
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
      await stillActive(trx, access);

      const orgId = await organisationId(trx);
      const inserted = await trx
        .insertInto('project')
        .values({
          org_id: orgId,
          key: input.key,
          name: input.name,
          description: input.description || null,
          visibility,
          created_by: caller.userId,
        })
        .onConflict((conflict) => conflict.columns(['org_id', 'key']).doNothing())
        .returning(['id', 'key', 'name', 'description'])
        .executeTakeFirst();
      if (!inserted) throw refuse.keyTaken();
      const project = { ...inserted, visibility };
      await trx
        .insertInto('role_binding')
        .values({
          org_id: orgId,
          principal_type: 'user',
          principal_id: caller.userId,
          scope_type: 'project',
          scope_id: project.id,
          role: 'Admin',
          created_by: caller.userId,
        })
        .execute();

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
          details: { key: input.key, template: input.template, visibility },
        },
        trx,
      );
      return project;
    });
  }

  // The projects the caller can see, the most recently changed first, then by name. One query whatever the number of projects, issues or history rows: every figure below reads one project's range of an index (see migration 0004), and none counts all of a project's issues or history. History of a deleted issue counts nowhere, as no read shows a deleted issue.
  async list(access: Access): Promise<ProjectListItem[]> {
    // An anti-join through `issue_deleted`, which holds the deleted issues only, so it never reads the issue table.
    const notDeleted = sql`not exists (select 1 from issue d where d.id = e.issue_id and d.deleted_at is not null)`;
    const { rows } = await sql<{
      id: string;
      key: string;
      name: string;
      description: string | null;
      visibility: Visibility;
      assignedToMe: number;
      activity: number[];
      lastChangeAt: Date | null;
      recentActors: PersonRef[] | null;
    }>`
      with today as (select (now() at time zone 'UTC')::date as day)
      select p.id, p.key, p.name, p.description, p.visibility,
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
      where p.id in (${visibleProjectIds(this.db, access)})
      order by "lastChangeAt" desc nulls last, lower(p.name), p.key
    `.execute(this.db);
    return rows.map((row) => ({
      id: row.id,
      key: row.key,
      name: row.name,
      description: row.description,
      visibility: row.visibility,
      role: readRole(access, { id: row.id, visibility: row.visibility }),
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

  // The people who can read a readable project (decision 20), by name, for its assignee picker and filter: who the server would accept as assignee. `query` keeps those whose name contains it. No email. ponytail: unpaged, like the people list (about 2,000 people).
  async people(access: Access, key: string, query?: string): Promise<PersonRef[]> {
    const project = await readableProject(this.db, access, key);
    const rows = await readersOf(this.db, projectIdIs(this.db, project.id))
      .$if(query !== undefined, (q) => q.where('user.name', 'ilike', containsPattern(query ?? '')))
      .orderBy('user.name')
      .orderBy('user.id')
      .execute();
    return rows.map((row) => ({ id: row.id, name: row.name, image: httpsImage(row.image) }));
  }

  // The project's types and statuses by position, and its transitions by the position of their target. One the caller cannot see answers like one that does not exist.
  async getSchema(access: Access, key: string): Promise<ProjectDetail> {
    const found = await readableProject(this.db, access, key);
    const { description } = await this.db
      .selectFrom('project')
      .select('description')
      .where('id', '=', found.id)
      .executeTakeFirstOrThrow();
    const project = { ...found, description };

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
      visibility: project.visibility,
      role: readRole(access, project),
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

// The caller's role in a project the SQL filter let through. The ability refusing it, or no role, means the SQL and the rules have drifted: fail loudly, never drop or show the row (decision 25).
function readRole(access: Access, project: ProjectSubject): ProjectRole {
  const role = projectRoleOf(access.bindings, project);
  if (role === null || !allowed(access.ability, 'read', subject('Project', { ...project })))
    throw drifted('project', project.id);
  return role;
}
