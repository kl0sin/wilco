import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import type { CreateIssue, Issue, IssueType, Priority, Size, Via } from '@wilco/contracts';
import { generateKeyBetween } from 'fractional-indexing';
import { type ExpressionBuilder, type Expression, type Kysely, type SqlBool, sql } from 'kysely';
import { allowed, type IssueSubject } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { visibleProjectIds } from '../access/visible-projects.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError, validationFailed } from '../http/api-error.js';
import { parseIssueKey } from './issue-key.js';

const refuse = {
  forbidden: () => apiError(403, 'forbidden', 'You are not allowed to do this.'),
  idConflict: () => apiError(409, 'id_conflict', 'This id is already used.'),
  issueNotFound: () => apiError(404, 'issue_not_found', 'Issue not found'),
  projectNotFound: () => apiError(404, 'project_not_found', 'Project not found'),
};

type Visibility = IssueSubject['projectVisibility'];
type IssueTables = DB & {
  type: DB['issue_type'];
  reporter: DB['user'];
  assignee: DB['user'];
};
type IssueCondition = (
  eb: ExpressionBuilder<
    IssueTables,
    'issue' | 'project' | 'type' | 'status' | 'reporter' | 'assignee'
  >,
) => Expression<SqlBool>;
// The answer, and the row `get` checks the ability on.
type Loaded = { issue: Issue; subject: IssueSubject };

const isPrimaryKeyClash = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === '23505' &&
  'constraint' in error &&
  error.constraint === 'issue_pkey';

// The only writer of `issue` and `issue_event`: every command checks permission, applies the change and writes its history in one transaction.
@Injectable()
export class IssueService {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  async create(
    access: Access,
    projectKey: string,
    input: CreateIssue,
  ): Promise<{ issue: Issue; created: boolean }> {
    const { caller } = access;
    const project = await this.db
      .selectFrom('project')
      .select(['id', 'visibility'])
      .where('key', '=', projectKey)
      .where('id', 'in', visibleProjectIds(this.db, access.bindings))
      .executeTakeFirst();
    if (!project) throw refuse.projectNotFound();
    const projectVisibility = project.visibility as Visibility;
    if (
      !allowed(
        access.ability,
        'create',
        subject('Issue', { id: input.id ?? 'new', projectId: project.id, projectVisibility }),
      )
    )
      throw refuse.forbidden();

    return this.db.transaction().execute(async (trx) => {
      // Every create in the project waits for the one before it: the number, the rank and the repeat check rely on it.
      await trx
        .selectFrom('project')
        .select('id')
        .where('id', '=', project.id)
        .forNoKeyUpdate()
        .executeTakeFirstOrThrow();
      // The ability is the guard's: a caller disabled since then is stopped here, with nothing written.
      const active = await trx
        .selectFrom('user')
        .select(sql<number>`1`.as('one'))
        .where('id', '=', caller.userId)
        .where('disabled_at', 'is', null)
        .executeTakeFirst();
      if (!active) throw refuse.forbidden();

      if (input.id !== undefined) {
        // Not through `visibleProjectIds`, on purpose: an id used in any project is a clash, and the 409 says nothing about where.
        const used = await trx
          .selectFrom('issue')
          .select('project_id')
          .where('id', '=', input.id)
          .executeTakeFirst();
        if (used) {
          const mine =
            used.project_id === project.id &&
            (await trx
              .selectFrom('issue_event')
              .select('id')
              .where('issue_id', '=', input.id)
              .where('kind', '=', 'created')
              .where('actor_id', '=', caller.userId)
              .executeTakeFirst());
          const repeat = mine ? await this.load(trx, idIs(input.id)) : undefined;
          if (!repeat) throw refuse.idConflict();
          return { issue: repeat.issue, created: false };
        }
      }

      const [type, assignee] = await Promise.all([
        input.typeId === undefined
          ? undefined
          : trx
              .selectFrom('issue_type')
              .select('id')
              .where('project_id', '=', project.id)
              .where('id', '=', input.typeId)
              .executeTakeFirst(),
        input.assigneeId == null
          ? undefined
          : trx
              .selectFrom('user')
              .innerJoin('role_binding', (join) =>
                join
                  .onRef('role_binding.principal_id', '=', 'user.id')
                  .on('role_binding.principal_type', '=', 'user')
                  .on('role_binding.scope_type', '=', 'organisation'),
              )
              .select('user.id')
              .where('user.id', '=', input.assigneeId)
              .where('user.disabled_at', 'is', null)
              .executeTakeFirst(),
      ]);
      const fields: Record<string, string> = {};
      if (input.typeId !== undefined && !type) fields.typeId = 'unknown';
      if (input.assigneeId != null && !assignee) fields.assigneeId = 'unknown';
      if (Object.keys(fields).length > 0) throw validationFailed(fields);

      const [defaultType, defaultStatus] = await Promise.all([
        trx
          .selectFrom('issue_type')
          .select('id')
          .where('project_id', '=', project.id)
          .where('level', '=', 'standard')
          .orderBy('position')
          .limit(1)
          .executeTakeFirstOrThrow(),
        trx
          .selectFrom('status')
          .select('id')
          .where('project_id', '=', project.id)
          .where('category', '=', 'todo')
          .orderBy('position')
          .limit(1)
          .executeTakeFirstOrThrow(),
      ]);

      const { number } = await trx
        .updateTable('project')
        .set((eb) => ({ next_issue_number: eb('next_issue_number', '+', 1) }))
        .where('id', '=', project.id)
        .returning(sql<number>`next_issue_number - 1`.as('number'))
        .executeTakeFirstOrThrow();
      // `rank` is collate "C", so this is the highest key byte by byte.
      const last = await trx
        .selectFrom('issue')
        .select('rank')
        .where('project_id', '=', project.id)
        .orderBy('rank', 'desc')
        .limit(1)
        .executeTakeFirst();

      const issueId = await trx
        .insertInto('issue')
        .values({
          ...(input.id === undefined ? {} : { id: input.id }),
          project_id: project.id,
          number,
          type_id: input.typeId ?? defaultType.id,
          status_id: defaultStatus.id,
          title: input.title,
          description: input.description ?? '',
          assignee_id: input.assigneeId ?? null,
          reporter_id: caller.userId,
          priority: input.priority ?? 'medium',
          labels: [...new Set(input.labels ?? [])],
          size: input.size ?? null,
          rank: generateKeyBetween(last?.rank ?? null, null),
          created_via: caller.via,
        })
        .returning('id')
        .executeTakeFirstOrThrow()
        .then(
          (row) => row.id,
          (error: unknown) => {
            // The same id created at this moment in another project, which this project's lock does not hold back.
            throw isPrimaryKeyClash(error) ? refuse.idConflict() : error;
          },
        );
      // No id and no time: the database numbers the row and the trigger stamps the transaction's now().
      await trx
        .insertInto('issue_event')
        .values({
          issue_id: issueId,
          project_id: project.id,
          actor_kind: 'user',
          actor_id: caller.userId,
          via: caller.via,
          credential_kind: caller.credential.kind,
          credential_id: caller.credential.id,
          request_id: caller.requestId,
          kind: 'created',
        })
        .execute();
      const loaded = await this.load(trx, idIs(issueId));
      if (!loaded) throw new Error('The issue just created cannot be read back.');
      return { issue: loaded.issue, created: true };
    });
  }

  // A key that is malformed, unknown, deleted, in a project the caller cannot see, or refused on the ability is not found.
  async get(access: Access, issueKey: string): Promise<Issue> {
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw refuse.issueNotFound();
    const loaded = await this.load(this.db, (eb) =>
      eb.and([
        eb('project.key', '=', parsed.projectKey),
        eb('issue.number', '=', parsed.number),
        eb('issue.project_id', 'in', visibleProjectIds(this.db, access.bindings)),
      ]),
    );
    if (!loaded || !allowed(access.ability, 'read', subject('Issue', { ...loaded.subject })))
      throw refuse.issueNotFound();
    return loaded.issue;
  }

  // Every issue answer is built here, with the database or a transaction, for the one issue the condition picks.
  private async load(db: Kysely<DB>, where: IssueCondition): Promise<Loaded | undefined> {
    const row = await db
      .selectFrom('issue')
      .innerJoin('project', 'project.id', 'issue.project_id')
      .innerJoin('issue_type as type', 'type.id', 'issue.type_id')
      .innerJoin('status', 'status.id', 'issue.status_id')
      .innerJoin('user as reporter', 'reporter.id', 'issue.reporter_id')
      .leftJoin('user as assignee', 'assignee.id', 'issue.assignee_id')
      .select([
        'issue.id',
        'issue.project_id',
        'issue.number',
        'issue.title',
        'issue.description',
        'issue.resolution',
        'issue.priority',
        'issue.labels',
        'issue.size',
        'issue.parent_id',
        'issue.version',
        'issue.created_via',
        'issue.created_at',
        'issue.updated_at',
        'issue.resolved_at',
        'project.key as project_key',
        'project.visibility',
        'type.id as type_id',
        'type.name as type_name',
        'type.icon as type_icon',
        'type.level as type_level',
        'status.id as status_id',
        'status.name as status_name',
        'status.category as status_category',
        'status.color as status_color',
        'status.resolutions as status_resolutions',
        'reporter.id as reporter_id',
        'reporter.name as reporter_name',
        'reporter.image as reporter_image',
        'assignee.id as assignee_id',
        'assignee.name as assignee_name',
        'assignee.image as assignee_image',
      ])
      .where('issue.deleted_at', 'is', null)
      .where(where)
      .executeTakeFirst();
    if (!row) return undefined;

    // The moves from the current status: from any status or from this one, never to itself, by the position of the target.
    const transitions = await db
      .selectFrom('workflow_transition as t')
      .innerJoin('status as target', 'target.id', 't.to_status_id')
      .select(['t.id', 't.name', 't.from_status_id', 't.to_status_id'])
      .where('t.project_id', '=', row.project_id)
      .where((eb) =>
        eb.or([eb('t.from_status_id', 'is', null), eb('t.from_status_id', '=', row.status_id)]),
      )
      .where('t.to_status_id', '!=', row.status_id)
      .orderBy('target.position')
      .orderBy('t.id')
      .execute();

    return {
      subject: {
        id: row.id,
        projectId: row.project_id,
        projectVisibility: row.visibility as Visibility,
      },
      issue: {
        id: row.id,
        key: `${row.project_key}-${row.number}`,
        projectKey: row.project_key,
        title: row.title,
        description: row.description,
        type: {
          id: row.type_id,
          name: row.type_name,
          icon: row.type_icon,
          level: row.type_level as IssueType['level'],
        },
        status: {
          id: row.status_id,
          name: row.status_name,
          category: row.status_category as Issue['status']['category'],
          color: row.status_color,
          resolutions: row.status_resolutions,
        },
        resolution: row.resolution,
        assignee:
          row.assignee_id === null
            ? null
            : { id: row.assignee_id, name: row.assignee_name ?? '', image: row.assignee_image },
        reporter: { id: row.reporter_id, name: row.reporter_name, image: row.reporter_image },
        priority: row.priority as Priority,
        labels: row.labels,
        size: row.size as Size | null,
        parentId: row.parent_id,
        version: row.version,
        createdVia: row.created_via as Via,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
        resolvedAt: row.resolved_at?.toISOString() ?? null,
        transitions: transitions.map((transition) => ({
          id: transition.id,
          name: transition.name,
          fromStatusId: transition.from_status_id,
          toStatusId: transition.to_status_id,
        })),
      },
    };
  }
}

const idIs =
  (id: string): IssueCondition =>
  (eb) =>
    eb('issue.id', '=', id);
