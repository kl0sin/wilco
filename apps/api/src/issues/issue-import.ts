import { randomUUID } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import type { Visibility } from '@wilco/contracts';
import { projectRoleOf } from '../access/ability.js';
import { liveBindings } from '../access/still-active.js';
import type { AuditLogService } from '../audit/audit-log.service.js';
import type { DB } from '../db/db.types.js';
import type { ImportedEvent, ImportedIssue, ProjectShape } from '../import/jira-mapper.js';
import { ImportRefused } from '../import/jira-site.js';
import { PLACEHOLDER_DOMAIN } from '../people/placeholder-users.js';
import { json } from './history-rows.js';
import { rankAfterLast } from './issue.service.js';
import { nextEpicColor } from './epics.js';
import { lockProject } from './sprint-settle.js';

export type ImportRun = {
  runId: string;
  source: string;
  replay: boolean;
  project: { id: string; key: string };
  actorId: string;
};
export type RunTotals = { issues: number; events: number; placeholders: number; unmapped: number };

// The only writer of imported issues and their history (decision 8). Every invariant of the write path that is not about who is calling holds here: the project lock, this project's types and statuses (composite foreign keys), a resolution only with a resolved time (a check), ranks after the highest, the counter past every number. Permission is checked once, in `begin`.
export class IssueImport {
  constructor(
    private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  // Decisions 5, 6, 7: the project exists, `asEmail` is an active internal person who is its Admin, every issue in it was imported from this source; then sets importing_since under the project lock. Throws ImportRefused; records `denied` for a person without the role.
  async begin(input: {
    projectKey: string;
    asEmail: string;
    runId: string;
    source: string;
    replay: boolean;
  }): Promise<ImportRun> {
    const { projectKey, asEmail, runId, source, replay } = input;
    const nobody = new ImportRefused(
      `--as: no active person with that email can administer ${projectKey}.`,
    );
    const outcome = await this.db.transaction().execute(async (trx) => {
      const found = await trx
        .selectFrom('project')
        .select('id')
        .where('key', '=', projectKey)
        .executeTakeFirst();
      if (!found)
        throw new ImportRefused(
          `There is no project ${projectKey} in wilco: create it from a template first.`,
        );
      // The project first, then the person and the bindings: the order every member command and configuration command takes, so begin never deadlocks with one.
      const project = await lockProject(trx, found.id);
      const user = await trx
        .selectFrom('user')
        .select('id')
        .where(sql<boolean>`lower(email) = lower(${asEmail})`)
        .where('kind', '=', 'internal')
        .where('disabled_at', 'is', null)
        .where('email', 'not like', `%@${PLACEHOLDER_DOMAIN}`)
        .executeTakeFirst();
      if (!user) throw nobody;
      const role = projectRoleOf(await liveBindings(trx, user.id, project.id), {
        id: project.id,
        visibility: project.visibility as Visibility,
      });
      if (role !== 'Admin') return { denied: { userId: user.id, projectId: project.id } } as const;
      // Under the lock: an archive that committed while this waited is seen (milestone 7 refuses an archive once `importing_since` is set).
      if (project.archived_at !== null) throw archived(projectKey);
      // Decision 5: imported numbers never meet anyone else's.
      const foreign = await trx
        .selectFrom('issue')
        .select(sql<number>`1`.as('one'))
        .where('project_id', '=', project.id)
        .where(sql<boolean>`source is distinct from ${source}`)
        .limit(1)
        .executeTakeFirst();
      if (foreign)
        throw new ImportRefused(
          `${projectKey} has issues that were not imported from this Jira site: the trial imports only into a project whose issues all came from it.`,
        );
      await trx
        .updateTable('project')
        .set({ importing_since: sql<Date>`coalesce(importing_since, now())` })
        .where('id', '=', project.id)
        .execute();
      return {
        run: {
          runId,
          source,
          replay,
          project: { id: project.id, key: project.key },
          actorId: user.id,
        },
      };
    });
    if ('run' in outcome) return outcome.run;
    // After the transaction, so the entry stays although nothing else was written.
    await this.audit.record({
      action: 'jira_imported',
      outcome: 'denied',
      actor: { kind: 'user', userId: outcome.denied.userId, credential: null },
      origin: origin(runId),
      target: { type: 'project', id: outcome.denied.projectId },
      details: { runId, replay, issues: 0, events: 0, placeholders: 0, unmapped: 0 },
    });
    throw nobody;
  }

  // The project's active types and statuses by position, for the mapper: a retired one takes no issue (milestone 7).
  async shape(run: ImportRun): Promise<ProjectShape> {
    const [types, statuses] = await Promise.all([
      this.db
        .selectFrom('issue_type')
        .select(['id', 'name', 'level'])
        .where('project_id', '=', run.project.id)
        .where('retired_at', 'is', null)
        .orderBy('position')
        .execute(),
      this.db
        .selectFrom('status')
        .select(['id', 'name', 'category', 'resolutions'])
        .where('project_id', '=', run.project.id)
        .where('retired_at', 'is', null)
        .orderBy('position')
        .execute(),
    ]);
    return {
      key: run.project.key,
      types: types.map((t) => ({ ...t, level: t.level as ProjectShape['types'][number]['level'] })),
      statuses: statuses.map((s) => ({
        ...s,
        category: s.category as ProjectShape['statuses'][number]['category'],
      })),
    };
  }

  // One issue and its history in one transaction, under the project lock. Nothing already written is written again (decision 9). Answers what it wrote, or `elsewhere` when this Jira issue was imported into another project (Jira keeps an issue's id when it moves it), writing nothing.
  write(
    run: ImportRun,
    issue: ImportedIssue,
    events: readonly ImportedEvent[],
  ): Promise<{ issue: boolean; events: number; existed: boolean } | { elsewhere: true }> {
    return this.db.transaction().execute(async (trx) => {
      if ((await lockProject(trx, run.project.id)).archived_at !== null)
        throw archived(run.project.key);
      const rank = await rankAfterLast(trx, run.project.id);
      // An epic-level issue gets a colour by the create's rule, under this lock, in insert order (epics design, "The trial import"); no parent is written.
      const type = await trx
        .selectFrom('issue_type')
        .select('level')
        .where('id', '=', issue.typeId)
        .executeTakeFirst();
      const inserted = await trx
        .insertInto('issue')
        .values({
          project_id: run.project.id,
          number: issue.number,
          type_id: issue.typeId,
          status_id: issue.statusId,
          resolution: issue.resolution,
          resolved_at: issue.resolvedAt,
          title: issue.title,
          description: issue.description,
          assignee_id: issue.assigneeId,
          reporter_id: issue.reporterId,
          priority: issue.priority,
          labels: [...new Set(issue.labels)],
          size: issue.size,
          rank,
          created_via: 'import',
          created_at: issue.createdAt,
          updated_at: issue.updatedAt,
          source: run.source,
          external_id: issue.externalId,
          epic_color: type?.level === 'epic' ? await nextEpicColor(trx, run.project.id) : null,
        })
        // The partial unique index (0003) is inferred only when its predicate is repeated.
        .onConflict((oc) =>
          oc.columns(['source', 'external_id']).where('source', 'is not', null).doNothing(),
        )
        .returning('id')
        .executeTakeFirst();
      let issueId: string;
      if (inserted) {
        issueId = inserted.id;
        await trx
          .updateTable('project')
          .set({ next_issue_number: sql<number>`greatest(next_issue_number, ${issue.number + 1})` })
          .where('id', '=', run.project.id)
          .execute();
      } else {
        // An issue that exists is never updated (decision 9); only history it lacks is added.
        const existing = await trx
          .selectFrom('issue')
          .select(['id', 'project_id'])
          .where('source', '=', run.source)
          .where('external_id', '=', issue.externalId)
          .executeTakeFirstOrThrow();
        if (existing.project_id !== run.project.id) return { elsewhere: true } as const;
        issueId = existing.id;
      }
      if (events.length === 0)
        return { issue: inserted !== undefined, events: 0, existed: !inserted };

      // Decision 10: every row of one Jira change shares one request, so history() shows it as one entry.
      const requests = new Map<string, string>();
      const requestOf = (request: string) => {
        const id = requests.get(request) ?? randomUUID();
        requests.set(request, id);
        return id;
      };
      const written = await trx
        .insertInto('issue_event')
        .values(
          events.map((event) => ({
            issue_id: issueId,
            project_id: run.project.id,
            occurred_at: event.occurredAt,
            actor_kind: 'user',
            actor_id: event.actorId,
            via: 'import',
            credential_kind: null,
            credential_id: null,
            client_name: null,
            request_id: requestOf(event.request),
            kind: event.kind,
            field_key: event.field,
            old_value: json(event.oldValue),
            new_value: json(event.newValue),
            old_display: event.oldDisplay,
            new_display: event.newDisplay,
            meta: JSON.stringify(event.meta),
            source: run.source,
            external_id: event.externalId,
          })),
        )
        // The partial unique index (0003) is inferred only when its predicate is repeated.
        .onConflict((oc) =>
          oc.columns(['source', 'external_id']).where('source', 'is not', null).doNothing(),
        )
        .returning('id')
        .execute();
      return { issue: inserted !== undefined, events: written.length, existed: !inserted };
    });
  }

  // Records the run (decision 24); on success, opens the project again.
  async finish(run: ImportRun, outcome: 'success' | 'failed', totals: RunTotals): Promise<void> {
    // The entry and the unlock stand or fall together, so a run never ends with an entry that contradicts the lock.
    await this.db.transaction().execute(async (trx) => {
      await this.audit.record(
        {
          action: 'jira_imported',
          outcome,
          actor: { kind: 'user', userId: run.actorId, credential: null },
          origin: origin(run.runId),
          target: { type: 'project', id: run.project.id },
          details: { runId: run.runId, replay: run.replay, ...totals },
        },
        trx,
      );
      if (outcome === 'success')
        await trx
          .updateTable('project')
          .set({ importing_since: null })
          .where('id', '=', run.project.id)
          .execute();
    });
  }
}

// No address and no client: the command runs on the operator's machine, and the run id is the request id (decision 6).
const origin = (runId: string) => ({
  via: 'import' as const,
  ip: null,
  userAgent: null,
  requestId: runId,
  clientName: null,
});

const archived = (key: string) => new ImportRefused(`${key} is archived in wilco.`);
