import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  ACTIVITY_DAYS,
  ASSIGNED_CAP,
  type CreateProject,
  PROJECT_KEY,
  type PersonRef,
  type ProjectPerson,
  type Project,
  type ProjectDetail,
  type ProjectKind,
  type ProjectListItem,
  type TemplateName,
  type Visibility,
} from '@wilco/contracts';
import { type Kysely, type SqlBool, sql } from 'kysely';
import { allowed, defineAbilityFor } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { liveBindings, stillActive } from '../access/still-active.js';
import {
  lockVisibleProject,
  projectIdIs,
  projectNotFound,
  readableProject,
  readersOf,
  visibleProjectIds,
} from '../access/visible-projects.js';
import { AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { containsPattern } from '../db/like.js';
import { organisationId } from '../db/organisation.js';
import { isUniqueViolation } from '../db/unique-violation.js';
import { ensureNextRelease } from '../code/release-scope.js';
import { freeFieldName, insertField } from '../fields/custom-field.service.js';
import { apiError, forbidden } from '../http/api-error.js';
import { writeBoardDefault } from '../ideas/board-views.js';
import { httpsImage } from '../people/https-image.js';
import { settingsError } from './config-command.js';
import { detailOf, readRole, snapshot } from './project-detail.js';
import { IDEA_FIELDS, ideasDefaultView, TEMPLATES } from './templates/index.js';

const refuse = {
  forbidden,
  keyTaken: () =>
    apiError(409, 'project_key_taken', 'This key is already used by another project.'),
  boardExists: () =>
    apiError(409, 'ideas_board_exists', 'This organisation already has an Ideas board.'),
  ideasKeyTaken: (project: string) =>
    apiError(409, 'ideas_key_taken', `No key is free for ${project}'s ideas.`),
};

// The keys a project's own Ideas may take, in order: the project's key with I, then I2 to I9, the project's key cut so the whole fits ten characters (Ideas per project design, "Keys").
export const ideasKeys = (key: string): string[] =>
  ['I', 'I2', 'I3', 'I4', 'I5', 'I6', 'I7', 'I8', 'I9'].map(
    (end) => key.slice(0, 10 - end.length) + end,
  );

@Injectable()
export class ProjectService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  // Creates the project, its creator's explicit Admin binding (decision 9) and its template's rows in one transaction. The ability is checked before the key, so a Member learns nothing about which keys exist. The Ideas template makes the organisation's one Ideas board (Ideas design, "What an idea is"): read by everyone and changed by its members unless a visibility is given, its eleven fields and its default view.
  async create(access: Access, input: CreateProject): Promise<Project> {
    const { caller } = access;
    const kind: ProjectKind = input.template === 'ideas' ? 'ideas' : 'delivery';
    const visibility =
      input.visibility ?? (kind === 'ideas' ? 'organisation_read' : 'organisation');
    if (!allowed(access.ability, 'create', subject('Project', { id: 'new', visibility }))) {
      await this.audit.record({
        action: 'project_created',
        outcome: 'denied',
        ...byCaller(caller),
        details: { key: input.key },
      });
      throw refuse.forbidden();
    }
    return this.db
      .transaction()
      .execute(async (trx) => {
        // The Ideas board under the organisation row, taken first as every role change takes it (MembershipService), before stillActive reads the caller's bindings for share: two boards asked for at once are made one after the other and the second sees the first; the unique index is the backstop (below).
        if (kind === 'ideas')
          await trx
            .selectFrom('organisation')
            .select('id')
            .forNoKeyUpdate()
            .executeTakeFirstOrThrow();
        await stillActive(trx, access);

        const orgId = await organisationId(trx);
        if (kind === 'ideas') {
          // An archived board counts: it is unarchived, never replaced.
          const board = await trx
            .selectFrom('project')
            .select('id')
            .where('org_id', '=', orgId)
            .where('kind', '=', 'ideas')
            .where('parent_id', 'is', null)
            .executeTakeFirst();
          if (board) throw refuse.boardExists();
        }
        const inserted = await trx
          .insertInto('project')
          .values({
            org_id: orgId,
            key: input.key,
            name: input.name,
            description: input.description || null,
            visibility,
            kind,
            // Software team plans in sprints; Simple and Ideas do not (sprints switch design, goal 2).
            sprints: input.template === 'software',
            created_by: caller.userId,
          })
          .onConflict((conflict) => conflict.columns(['org_id', 'key']).doNothing())
          .returning(['id', 'key', 'name', 'description', 'sprints'])
          .executeTakeFirst();
        if (!inserted) throw refuse.keyTaken();
        const project = { ...inserted, visibility, kind, archivedAt: null };
        // A delivery project always has its next release (release planning design, "The next release"); Ideas have none.
        if (kind === 'delivery') await ensureNextRelease(trx, project.id);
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
        await this.templateRows(trx, access, orgId, project.id, input.template);
        return project;
      })
      .catch((error: unknown) => {
        if (isUniqueViolation(error, 'project_one_ideas')) throw refuse.boardExists();
        throw error;
      });
  }

  /** POST /projects/:key/ideas (Ideas per project design, "Starting"): a project Admin starts the project's own Ideas, a settings command on the project, held FOR SHARE so its visibility, name and archive wait. 201 with a new Ideas under the first free key (no binding written: its people are the project's); 200 with one archived by Undo brought back (its version bumped), or with a live one unchanged; a start that loses a race to another answers 200 with the winner. On an Ideas itself, that Ideas. 404 for a project the caller cannot read, a recorded 403 without `administer`, 409 `project_archived`, 409 `ideas_key_taken`. */
  async startIdeas(
    access: Access,
    key: string,
  ): Promise<{ created: boolean; ideas: { key: string; version: number } }> {
    if (!PROJECT_KEY.test(key)) throw projectNotFound();
    const winner = async () => {
      const found = await readableProject(this.db, access, key);
      const child = await this.db
        .selectFrom('project')
        .select(['key', 'config_version'])
        .where('parent_id', '=', found.id)
        .executeTakeFirstOrThrow();
      return { created: false, ideas: { key: child.key, version: child.config_version } };
    };
    return this.audit
      .refusals(() =>
        this.db.transaction().execute(async (trx) => {
          await trx.selectFrom('organisation').select('id').forShare().executeTakeFirstOrThrow();
          const parent = await lockVisibleProject(trx, access, key, 'share');
          if (!parent) throw projectNotFound();
          const live = await liveBindings(trx, access.caller.userId, parent.id);
          const ability = defineAbilityFor(access.caller, live);
          const tagged = () => subject('Project', { id: parent.id, visibility: parent.visibility });
          if (!allowed(ability, 'read', tagged())) throw projectNotFound();
          if (!allowed(ability, 'administer', tagged()))
            throw new Denied({
              action: 'ideas_started',
              details: {},
              outcome: 'denied',
              ...byCaller(access.caller),
              target: { type: 'project', id: parent.id },
            });
          if (parent.kind === 'ideas')
            return { created: false, ideas: { key: parent.key, version: parent.config_version } };
          if (parent.archived_at !== null) throw settingsError.archived();
          const started = (ideasKey: string) =>
            this.audit.record(
              {
                action: 'ideas_started',
                outcome: 'success',
                ...byCaller(access.caller),
                target: { type: 'project', id: parent.id },
                details: { key: ideasKey },
              },
              trx,
            );
          const existing = await trx
            .selectFrom('project')
            .select(['id', 'key', 'archived_at', 'config_version'])
            .where('parent_id', '=', parent.id)
            .forUpdate()
            .executeTakeFirst();
          if (existing && existing.archived_at === null)
            return {
              created: false,
              ideas: { key: existing.key, version: existing.config_version },
            };
          if (existing) {
            const back = await trx
              .updateTable('project')
              .set((eb) => ({ archived_at: null, config_version: eb('config_version', '+', 1) }))
              .where('id', '=', existing.id)
              .returning('config_version')
              .executeTakeFirstOrThrow();
            await started(existing.key);
            return { created: false, ideas: { key: existing.key, version: back.config_version } };
          }
          const name = (
            await trx
              .selectFrom('project')
              .select('name')
              .where('id', '=', parent.id)
              .executeTakeFirstOrThrow()
          ).name;
          for (const candidate of ideasKeys(parent.key)) {
            // Its visibility and name are written by 0021's trigger from the parent's; the values here only fill the row.
            const made = await trx
              .insertInto('project')
              .values({
                org_id: await organisationId(trx),
                key: candidate,
                name,
                visibility: parent.visibility,
                kind: 'ideas',
                sprints: false,
                parent_id: parent.id,
                created_by: access.caller.userId,
              })
              .onConflict((conflict) => conflict.columns(['org_id', 'key']).doNothing())
              .returning(['id', 'config_version'])
              .executeTakeFirst();
            if (!made) continue;
            await this.templateRows(trx, access, await organisationId(trx), made.id, 'ideas');
            await started(candidate);
            return { created: true, ideas: { key: candidate, version: made.config_version } };
          }
          throw refuse.ideasKeyTaken(name);
        }),
      )
      .catch((error: unknown) => {
        // Two starts at once: the second meets the first's row under the one-per-project index, and answers with it.
        if (isUniqueViolation(error, 'project_one_ideas_of_project')) return winner();
        throw error;
      });
  }

  // A template's rows in a new project, written in one place for `create` and for starting a project's own Ideas: its types, statuses and transitions, and for Ideas its fields and default view.
  private async templateRows(
    trx: Kysely<DB>,
    access: Access,
    orgId: string,
    projectId: string,
    name: TemplateName,
  ): Promise<void> {
    const template = TEMPLATES[name];
    const types = await trx
      .insertInto('issue_type')
      .values(
        template.types.map((type, position) => ({ ...type, project_id: projectId, position })),
      )
      .returning('id')
      .execute();
    const statuses = await trx
      .insertInto('status')
      .values(
        template.statuses.map((status, position) => ({
          project_id: projectId,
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
          project_id: projectId,
          from_status_id: null,
          to_status_id: status.id,
          name: status.name,
        })),
      )
      .execute();
    if (name === 'ideas') await this.ideasFields(trx, access, orgId, projectId, types[0]!.id);
  }

  // The Ideas template's eleven fields, made as the organisation's fields (or shared, below) and switched on in this Ideas for its one type, each with its role, look and option roles; then the board's default view (Ideas design, "The idea's own fields", "Data"). Each field is named freely ("Names") and recorded as a field made by the creator.
  private async ideasFields(
    trx: Kysely<DB>,
    access: Access,
    orgId: string,
    projectId: string,
    typeId: string,
  ): Promise<void> {
    const ids = new Map<string, string>();
    // A project's Ideas shares the organisation's Ideas' Horizon, Impact and so on (Ideas per project design, "Fields"): a role the organisation's Ideas has is switched on here as it is there; only a role it lacks is made. Never another project's Ideas' fields, so a private project starting its Ideas changes nothing another board answers.
    const { rows: existing } = await sql<{
      role: string;
      field_id: string;
      look: string | null;
      option_roles: unknown;
    }>`
      select distinct on (s.role) s.role, s.field_id, s.look, s.option_roles
      from custom_field_project s
      join project p on p.id = s.project_id
      join custom_field f on f.id = s.field_id
      where p.org_id = ${orgId}::uuid and p.kind = 'ideas' and p.parent_id is null
        and s.role is not null and f.retired_at is null
      order by s.role`.execute(trx);
    for (const field of IDEA_FIELDS) {
      const shared = existing.find((row) => row.role === field.role);
      if (shared) {
        await trx
          .insertInto('custom_field_project')
          .values({
            project_id: projectId,
            field_id: shared.field_id,
            enabled: true,
            required: false,
            type_ids: [typeId],
            look: shared.look,
            role: field.role,
            option_roles: shared.option_roles === null ? null : JSON.stringify(shared.option_roles),
          })
          .execute();
        ids.set(field.role, shared.field_id);
        continue;
      }
      const options = field.options ?? [];
      const made = await insertField(
        trx,
        orgId,
        {
          name: await freeFieldName(trx, orgId, field.name),
          type: field.type,
          options: options.map(({ label, color }) => ({ label, color })),
        },
        access.caller.userId,
      );
      // The options' ids are the database's: Horizon's roles are read back by position.
      const madeOptions = made.options as { id: string }[];
      const roles = options.some((o) => o.role)
        ? Object.fromEntries(options.map((o, i) => [madeOptions[i]!.id, o.role]))
        : null;
      await trx
        .insertInto('custom_field_project')
        .values({
          project_id: projectId,
          field_id: made.id,
          enabled: true,
          required: false,
          type_ids: [typeId],
          look: field.look ?? null,
          role: field.role,
          option_roles: roles === null ? null : JSON.stringify(roles),
        })
        .execute();
      await this.audit.record(
        {
          action: 'custom_field_created',
          outcome: 'success',
          ...byCaller(access.caller),
          target: { type: 'custom_field', id: made.id },
          details: { type: field.type },
        },
        trx,
      );
      ids.set(field.role, made.id);
    }
    const view = ideasDefaultView((role) => ids.get(role)!);
    await writeBoardDefault(trx, projectId, view, access.caller.userId);
  }

  // The projects the caller can see, the most recently changed first, then by name. One query whatever the number of projects, issues or history rows: every figure below reads one project's range of an index (see migration 0004), and none counts all of a project's issues or history. History of a deleted issue counts nowhere, as no read shows a deleted issue.
  // Every project the caller reads; `list_projects` leaves archived ones out, the REST list keeps them for the web to show apart (decision 17).
  async list(
    access: Access,
    options: { includeArchived: boolean } = { includeArchived: true },
  ): Promise<ProjectListItem[]> {
    // An anti-join through `issue_deleted`, which holds the deleted issues only, so it never reads the issue table.
    const notDeleted = sql`not exists (select 1 from issue d where d.id = e.issue_id and d.deleted_at is not null)`;
    // Comments are not activity here: only the issue page's stream shows them (comments design, open question 11).
    const notComment = sql`e.kind not in ('commented', 'comment_edited', 'comment_deleted', 'request_late', 'request_told', 'request_settled')`;
    // Nor are links, which would also move a project for a link to an issue its reader cannot see (links design, open question 8).
    const notLink = sql`e.link_id is null`;
    const { rows } = await sql<{
      id: string;
      key: string;
      name: string;
      description: string | null;
      visibility: Visibility;
      kind: ProjectKind;
      archived_at: Date | null;
      sprints: boolean;
      assignedToMe: number;
      activity: number[];
      lastChangeAt: Date | null;
      recentActors: PersonRef[] | null;
      customerService: boolean;
    }>`
      with today as (select (now() at time zone 'UTC')::date as day)
      select p.id, p.key, p.name, p.description, p.visibility, p.kind, p.archived_at, p.sprints,
        (select count(*)::int from (
          select 1 from issue i join status s on s.id = i.status_id
          where i.assignee_id = ${access.caller.userId} and i.project_id = p.id
            and i.resolved_at is null and i.deleted_at is null and s.category <> 'done'
          limit ${ASSIGNED_CAP}) mine) as "assignedToMe",
        (select array_agg(coalesce(c.n, 0) order by g) from generate_series(1 - ${ACTIVITY_DAYS}::int, 0) g
          left join (
            select (e.occurred_at at time zone 'UTC')::date as day, count(*)::int as n from issue_event e
            where e.project_id = p.id and ${notDeleted} and ${notComment} and ${notLink}
              and e.occurred_at >= (today.day + 1 - ${ACTIVITY_DAYS}::int)::timestamp at time zone 'UTC'
            group by 1
          ) c on c.day = today.day + g) as activity,
        (select e.occurred_at from issue_event e
          where e.project_id = p.id and ${notDeleted} and ${notComment} and ${notLink}
          order by e.occurred_at desc limit 1) as "lastChangeAt",
        (select json_agg(json_build_object('id', u.id, 'name', u.name, 'image', u.image) order by r.last desc, r.actor_id)
          from (
            select e.actor_id, max(e.occurred_at) as last from issue_event e
            where e.project_id = p.id and ${notDeleted} and ${notComment} and ${notLink}
              and e.occurred_at >= now() - interval '30 days' and e.actor_id is not null
            group by e.actor_id order by last desc, e.actor_id limit 3
          ) r join "user" u on u.id = r.actor_id) as "recentActors",
        exists (select from project_service ps where ps.project_id = p.id and ps.enabled) as "customerService"
      from project p cross join today
      where p.id in (${visibleProjectIds(this.db, access)})
        ${options.includeArchived ? sql`` : sql`and p.archived_at is null`}
      order by "lastChangeAt" desc nulls last, lower(p.name), p.key
    `.execute(this.db);
    return rows.map((row) => ({
      id: row.id,
      key: row.key,
      name: row.name,
      description: row.description,
      visibility: row.visibility,
      kind: row.kind,
      archivedAt: row.archived_at?.toISOString() ?? null,
      sprints: row.sprints,
      role: readRole(access, { id: row.id, visibility: row.visibility }),
      assignedToMe: row.assignedToMe,
      activity: row.activity,
      lastChangeAt: row.lastChangeAt?.toISOString() ?? null,
      recentActors: (row.recentActors ?? []).map((person) => ({
        id: person.id,
        name: person.name,
        image: httpsImage(person.image),
      })),
      customerService: row.customerService,
    }));
  }

  /** Which of `ids` are a project's own Ideas (a project of kind ideas with a parent). */
  async ownIdeas(ids: readonly string[]): Promise<Set<string>> {
    const rows = await this.db
      .selectFrom('project')
      .select('id')
      .where(sql<SqlBool>`id = any(${[...ids]}::uuid[])`)
      .where('parent_id', 'is not', null)
      .execute();
    return new Set(rows.map((row) => row.id));
  }

  // The people who can read a readable project (decision 20), by name, for its assignee picker and filter: who the server would accept as assignee. `query` keeps those whose name contains it. No email. ponytail: unpaged, like the people list (about 2,000 people).
  async people(
    access: Access,
    key: string,
    query?: string,
    holders = false,
  ): Promise<ProjectPerson[]> {
    const project = await readableProject(this.db, access, key);
    const named = query === undefined ? undefined : containsPattern(query);
    const readers = readersOf(this.db, projectIdIs(this.db, project.id))
      .clearSelect()
      .select(['user.id', 'user.name', 'user.image', sql<boolean>`false`.as('disabled')])
      .$if(named !== undefined, (q) => q.where('user.name', 'ilike', named!));
    // A disabled person is no reader, but their issues stay theirs: the filters still find them by it (flow fixes 2026-12-18), in name order with the readers.
    const held = this.db
      .selectFrom('user')
      .select(['user.id', 'user.name', 'user.image', sql<boolean>`true`.as('disabled')])
      .where('user.disabled_at', 'is not', null)
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('issue')
            .select('issue.id')
            .whereRef('issue.assignee_id', '=', 'user.id')
            .where('issue.project_id', '=', project.id)
            .where('issue.deleted_at', 'is', null),
        ),
      )
      .$if(named !== undefined, (q) => q.where('user.name', 'ilike', named!));
    const rows = await this.db
      .selectFrom((holders ? readers.unionAll(held) : readers).as('person'))
      .selectAll()
      .orderBy('person.name')
      .orderBy('person.id')
      .execute();
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      image: httpsImage(row.image),
      ...(row.disabled ? { disabled: true as const } : {}),
    }));
  }

  // The project's active types and statuses by position, its transitions by the position of their target and its fields, read in one snapshot (decision 5). One the caller cannot see answers like one that does not exist.
  async getSchema(access: Access, key: string): Promise<ProjectDetail> {
    // The visibility check inside the snapshot too: checked outside it, a change in between made `readRole` see a project the check had let through as unreadable (a 500).
    return snapshot(this.db, async (trx) =>
      detailOf(trx, access, (await readableProject(trx, access, key)).id),
    );
  }
}
