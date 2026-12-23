import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  type AddCodeRules,
  type ChangeCodeRule,
  CODE_RULES_MAX,
  type CodeRule,
  type CodeRuleCause,
  type CodeRuleDraft,
  type CodeRulePreview,
  type CodeRuleReason,
  type CodeRules,
  type CodeRuleTrial,
  type CodeRuleTrials,
  type Reorder,
  type Visibility,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { type AuditChange, AuditLogService } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError, forbidden, validationFailed } from '../http/api-error.js';
import { configCommandAnswering, type RecordChange } from '../projects/config-command.js';
import { deliveryProject } from './code.service.js';
import { causeOf, factsOf, type IssueRow, issueRow, type RuleRow, verdict } from './rule-runs.js';
import {
  baseFits,
  isPullTrigger,
  ruleName,
  ruleSentence,
  suggestedRules,
  type Trigger,
} from './rules.js';

const ruleNotFound = () => apiError(404, 'rule_not_found', 'Rule not found');
const RECENT = 5;
const TRIALS = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (date: Date | null) => (date === null ? null : date.toISOString());

type Work = (trx: Kysely<DB>, projectId: string, record: RecordChange) => Promise<boolean>;

// Settings › Code and environments › Rules (code rules design, decisions 7, 9 and 11): a project's rules read by every reader of a delivery project, changed by its Admin as settings commands (versioned, audited, listed under Settings › Changes), and tried on recent code. An Ideas project is the missing project's 404.
@Injectable()
export class RulesService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  async list(access: Access, key: string): Promise<CodeRules> {
    const project = await deliveryProject(this.db, access, key);
    return rulesOf(this.db, project.id);
  }

  /** The rules as sentences, for MCP's `get_project_schema`; null for a project that is not a delivery project (an Ideas project has no code). */
  async sentences(access: Access, key: string): Promise<string[] | null> {
    const project = await deliveryProject(this.db, access, key).catch(() => null);
    if (project === null) return null;
    const { rules } = await rulesOf(this.db, project.id);
    return rules.map((rule) =>
      ruleSentence({
        trigger: rule.trigger,
        basePattern: rule.basePattern,
        environment: rule.environment?.name ?? null,
        toStatus: rule.toStatus.name,
        resolution: rule.resolution,
        direction: rule.direction,
        enabled: rule.enabled,
      }),
    );
  }

  /** Adds one rule or several (the ticked suggestions), each last and on. */
  add(access: Access, key: string, body: AddCodeRules): Promise<CodeRules> {
    return this.command(
      access,
      key,
      body.version,
      'code_rule_added',
      async (trx, project, record) => {
        const count = await countRules(trx, project);
        if (count + body.rules.length > CODE_RULES_MAX)
          throw apiError(409, 'too_many_rules', `A project has at most ${CODE_RULES_MAX} rules.`);
        const seen = new Set<string>();
        for (const draft of body.rules) {
          await checkDraft(trx, project, draft, null);
          if (seen.has(sameKey(draft))) throw ruleExists();
          seen.add(sameKey(draft));
        }
        const added = await trx
          .insertInto('code_rule')
          .values(
            body.rules.map((draft, at) => ({
              ...columns(draft),
              project_id: project,
              position: count + at,
              created_by: access.caller.userId,
            })),
          )
          .returning('id')
          .execute();
        for (const { id } of added)
          await record({ action: 'code_rule_added', details: { ruleId: id } });
        return true;
      },
    );
  }

  /** Changes a rule as written, or only its switch. A rule a removal switched off comes back on only with a status and environment that are there. */
  change(access: Access, key: string, id: string, body: ChangeCodeRule): Promise<CodeRules> {
    return this.command(
      access,
      key,
      body.version,
      'code_rule_changed',
      async (trx, project, record) => {
        const rule = await ruleOf(trx, project, id);
        const draft = body.rule;
        const enabled = body.enabled ?? rule.enabled;
        const fields: string[] = [];
        if (draft) {
          await checkDraft(trx, project, draft, rule.id);
          const next = columns(draft);
          for (const [column, value] of Object.entries(next))
            if (rule[column as keyof typeof next] !== value) fields.push(column);
        } else if (enabled && rule.off_reason !== null) {
          // Back on as it was: its status and environment must be there again.
          await checkDraft(trx, project, draftOf(rule), rule.id);
        }
        if (enabled !== rule.enabled || (enabled && rule.off_reason !== null))
          fields.push('enabled');
        if (fields.length === 0) return false;
        await trx
          .updateTable('code_rule')
          .set({
            ...(draft ? columns(draft) : {}),
            enabled,
            off_reason: draft || enabled ? null : rule.off_reason,
            updated_at: sql<Date>`now()`,
          })
          .where('id', '=', rule.id)
          .execute();
        await record({
          action: 'code_rule_changed',
          details: {
            ruleId: rule.id,
            fields,
            ...(fields.includes('enabled') ? { enabled } : {}),
          },
        });
        return true;
      },
    );
  }

  remove(access: Access, key: string, id: string, version: number): Promise<CodeRules> {
    return this.command(access, key, version, 'code_rule_removed', async (trx, project, record) => {
      const rule = await ruleOf(trx, project, id);
      await trx.deleteFrom('code_rule').where('id', '=', rule.id).execute();
      await sql`update code_rule r set position = o.position - 1 from (select id, row_number() over (order by position, id) as position from code_rule where project_id = ${project}) o where r.id = o.id`.execute(
        trx,
      );
      await record({ action: 'code_rule_removed', details: { ruleId: rule.id } });
      return true;
    });
  }

  reorder(access: Access, key: string, body: Reorder): Promise<CodeRules> {
    return this.command(
      access,
      key,
      body.version,
      'code_rules_reordered',
      async (trx, project, record) => {
        const rows = await trx
          .selectFrom('code_rule')
          .select('id')
          .where('project_id', '=', project)
          .orderBy('position')
          .orderBy('id')
          .execute();
        const same =
          new Set(body.ids).size === body.ids.length &&
          body.ids.length === rows.length &&
          rows.every((row) => body.ids.includes(row.id));
        if (!same) throw validationFailed({ ids: 'invalid_value' });
        if (rows.every((row, index) => row.id === body.ids[index])) return false;
        await sql`update code_rule r set position = o.position - 1 from unnest(${[...body.ids]}::uuid[]) with ordinality as o(id, position) where r.id = o.id and r.project_id = ${project}`.execute(
          trx,
        );
        await record({ action: 'code_rules_reordered', details: {} });
        return true;
      },
    );
  }

  /** "On recent code" (decision 7): a draft judged now against what wilco stored, by the same guards but a person's later move; project Admin only, nothing stored. */
  async preview(access: Access, key: string, body: CodeRulePreview): Promise<CodeRuleTrials> {
    const project = await deliveryProject(this.db, access, key);
    const { visibility } = await this.db
      .selectFrom('project')
      .select('visibility')
      .where('id', '=', project.id)
      .executeTakeFirstOrThrow();
    if (
      !allowed(
        access.ability,
        'administer',
        subject('Project', { id: project.id, visibility: visibility as Visibility }),
      )
    )
      throw forbidden();
    return trialsOf(this.db, project.id, body.rule);
  }

  private command(
    access: Access,
    key: string,
    version: number,
    action: AuditChange['action'],
    work: Work,
  ): Promise<CodeRules> {
    return deliveryProject(this.db, access, key).then(() =>
      configCommandAnswering(
        this.db,
        this.audit,
        access,
        key,
        { version, refused: { action, details: {} } as AuditChange },
        (trx, project, _live, record) => work(trx, project.id, record),
        (trx, _live, projectId) => rulesOf(trx, projectId),
      ),
    );
  }
}

async function ruleOf(db: Kysely<DB>, projectId: string, id: string) {
  if (!UUID.test(id)) throw ruleNotFound();
  const rule = await db
    .selectFrom('code_rule')
    .select([
      'id',
      'trigger',
      'base_pattern',
      'environment_id',
      'to_status_id',
      'resolution',
      'direction',
      'enabled',
      'off_reason',
    ])
    .where('project_id', '=', projectId)
    .where('id', '=', id.toLowerCase())
    .executeTakeFirst();
  if (!rule) throw ruleNotFound();
  return rule;
}

const draftOf = (rule: Awaited<ReturnType<typeof ruleOf>>): CodeRuleDraft => ({
  trigger: rule.trigger as Trigger,
  basePattern: rule.base_pattern,
  environmentId: rule.environment_id,
  toStatusId: rule.to_status_id,
  resolution: rule.resolution,
  direction: rule.direction as CodeRuleDraft['direction'],
});

const ruleExists = () => apiError(409, 'rule_exists', 'Another rule already does this.');

// The trigger and condition that make two rules the same (decision 9's unique key).
const sameKey = (draft: CodeRuleDraft) =>
  `${draft.trigger} ${draft.basePattern ?? ''} ${draft.environmentId ?? ''}`;

const columns = (draft: CodeRuleDraft) => ({
  trigger: draft.trigger,
  base_pattern: isPullTrigger(draft.trigger) ? draft.basePattern : null,
  environment_id: draft.trigger === 'reached' ? draft.environmentId : null,
  to_status_id: draft.toStatusId,
  resolution: draft.resolution,
  direction: draft.direction,
});

const countRules = async (db: Kysely<DB>, projectId: string) =>
  (
    await db
      .selectFrom('code_rule')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('project_id', '=', projectId)
      .executeTakeFirstOrThrow()
  ).n;

// The field refusals of a draft (contract): a status or environment not the project's, a branch pattern where none belongs or missing for "merged into", a resolution its status does not offer; then 409 `rule_exists` for a trigger and condition another live rule has.
async function checkDraft(
  db: Kysely<DB>,
  projectId: string,
  draft: CodeRuleDraft,
  self: string | null,
): Promise<void> {
  const fields: Record<string, string> = {};
  const status = UUID.test(draft.toStatusId)
    ? await db
        .selectFrom('status')
        .select('resolutions')
        .where('id', '=', draft.toStatusId)
        .where('project_id', '=', projectId)
        .where('retired_at', 'is', null)
        .executeTakeFirst()
    : undefined;
  if (!status) fields.toStatusId = 'unknown';
  else if (status.resolutions.length > 0 && draft.resolution === null)
    fields.resolution = 'required';
  else if (draft.resolution !== null && !status.resolutions.includes(draft.resolution))
    fields.resolution = 'invalid_value';
  if (draft.trigger === 'reached') {
    const env =
      draft.environmentId !== null &&
      (await db
        .selectFrom('code_environment')
        .select('id')
        .where('id', '=', draft.environmentId)
        .where('project_id', '=', projectId)
        .executeTakeFirst());
    if (!env) fields.environmentId = 'unknown';
  } else if (draft.environmentId !== null) fields.environmentId = 'invalid_value';
  if (!isPullTrigger(draft.trigger) && draft.basePattern !== null)
    fields.basePattern = 'invalid_value';
  if (draft.trigger === 'pr_merged' && draft.basePattern === null) fields.basePattern = 'required';
  if (Object.keys(fields).length > 0) throw validationFailed(fields);
  let same = db
    .selectFrom('code_rule')
    .select('id')
    .where('project_id', '=', projectId)
    .where('off_reason', 'is', null)
    .where('trigger', '=', draft.trigger)
    .where(sql<boolean>`coalesce(base_pattern, '') = ${columns(draft).base_pattern ?? ''}`)
    .where(
      sql<boolean>`environment_id is not distinct from ${columns(draft).environment_id}::uuid`,
    );
  if (self !== null) same = same.where('id', '!=', self);
  if (await same.executeTakeFirst()) throw ruleExists();
}

/** The project's rules, each with its last lines, and the suggested set while it has none. */
export async function rulesOf(db: Kysely<DB>, projectId: string): Promise<CodeRules> {
  const project = await db
    .selectFrom('project')
    .select(['config_version'])
    .where('id', '=', projectId)
    .executeTakeFirstOrThrow();
  const rows = await db
    .selectFrom('code_rule as r')
    .innerJoin('status as s', 's.id', 'r.to_status_id')
    .leftJoin('code_environment as e', 'e.id', 'r.environment_id')
    .select([
      'r.id',
      'r.position',
      'r.trigger',
      'r.base_pattern',
      'r.environment_id',
      'e.name as environment',
      'r.to_status_id',
      's.name as status',
      'r.resolution',
      'r.direction',
      'r.enabled',
      'r.off_reason',
    ])
    .where('r.project_id', '=', projectId)
    .orderBy('r.position')
    .orderBy('r.id')
    .execute();
  const runs =
    rows.length === 0
      ? []
      : (
          await sql<{
            rule_id: string;
            key: string;
            title: string;
            state: 'moved' | 'skipped';
            reason: CodeRuleReason | null;
            from: string | null;
            to: string | null;
            cause: CodeRuleCause;
            at: Date;
          }>`
            select x.rule_id, p.key || '-' || i.number as key, i.title, x.state, x.reason,
              f.name as "from", t.name as "to", x.cause, x.at
            from unnest(${rows.map((r) => r.id)}::uuid[]) as k(id)
            cross join lateral (
              select run.rule_id, run.issue_id, run.state, run.reason, run.from_status_id, run.to_status_id, run.cause,
                coalesce(run.worked_at, run.created_at) as at
              from code_rule_run run
              join issue live on live.id = run.issue_id and live.deleted_at is null
                and live.project_id = (select r.project_id from code_rule r where r.id = run.rule_id)
              where run.rule_id = k.id and run.state <> 'pending' and run.reason is distinct from 'already_there'
              order by coalesce(run.worked_at, run.created_at) desc, run.id desc
              limit ${RECENT}
            ) x
            join issue i on i.id = x.issue_id
            join project p on p.id = i.project_id
            left join status f on f.id = x.from_status_id
            left join status t on t.id = x.to_status_id
            order by x.at desc`.execute(db)
        ).rows;
  const rules = rows.map((r): CodeRule => ({
    id: r.id,
    position: r.position,
    name: ruleName({
      trigger: r.trigger,
      basePattern: r.base_pattern,
      environment: r.environment,
    }),
    trigger: r.trigger as Trigger,
    basePattern: r.base_pattern,
    environment:
      r.environment_id === null || r.environment === null
        ? null
        : { id: r.environment_id, name: r.environment },
    toStatus: { id: r.to_status_id, name: r.status },
    resolution: r.resolution,
    direction: r.direction as CodeRule['direction'],
    enabled: r.enabled && r.off_reason === null,
    offReason: r.off_reason as CodeRule['offReason'],
    recent: runs
      .filter((run) => run.rule_id === r.id)
      .map((run) => ({
        issue: { key: run.key, title: run.title },
        state: run.state,
        reason: run.reason,
        from: run.from,
        to: run.to,
        cause: run.cause,
        at: run.at.toISOString(),
      })),
  }));
  return {
    version: project.config_version,
    rules,
    suggested: rules.length === 0 ? await suggestionsOf(db, projectId) : [],
  };
}

async function suggestionsOf(db: Kysely<DB>, projectId: string): Promise<CodeRuleDraft[]> {
  const statuses = await db
    .selectFrom('status')
    .select(['id', 'name', 'category', 'position', 'resolutions'])
    .where('project_id', '=', projectId)
    .where('retired_at', 'is', null)
    .execute();
  const environments = await db
    .selectFrom('code_environment')
    .select('id')
    .where('project_id', '=', projectId)
    .orderBy('position')
    .orderBy('id')
    .execute();
  const branch = await db
    .selectFrom('project_repository as pr')
    .innerJoin('code_repository as r', 'r.id', 'pr.repository_id')
    .select('r.default_branch')
    .where('pr.project_id', '=', projectId)
    .where('r.default_branch', 'is not', null)
    .orderBy('pr.created_at')
    .limit(1)
    .executeTakeFirst();
  return suggestedRules(statuses, environments, branch?.default_branch ?? 'main');
}

type Event = { issueId: string; subject: string; at: Date | null; cause: CodeRuleCause };

/** Up to ten (event, issue) pairs of what wilco stored for the trigger, newest first, then each judged now. */
async function trialsOf(
  db: Kysely<DB>,
  projectId: string,
  draft: CodeRuleDraft,
): Promise<CodeRuleTrials> {
  const trigger = draft.trigger;
  let events: Event[] = [];
  if (trigger === 'branch_pushed')
    events = (
      await db
        .selectFrom('code_issue_link as l')
        .innerJoin('code_branch as b', 'b.id', 'l.branch_id')
        .innerJoin('code_repository as r', 'r.id', 'b.repository_id')
        .innerJoin('issue as i', 'i.id', 'l.issue_id')
        .select(['l.issue_id', 'b.id as branch_id', 'b.name', 'r.full_name', 'l.first_seen_at'])
        .where('l.source', '=', 'branch_name')
        // As the webhook: never a branch first heard at its deletion, which pushed nothing (made again, its deletion mark is gone).
        .where((eb) =>
          eb.or([
            eb('b.deleted_at', 'is', null),
            eb('l.first_seen_at', '<', eb.ref('b.deleted_at')),
          ]),
        )
        .where('i.project_id', '=', projectId)
        .where('i.deleted_at', 'is', null)
        .orderBy('l.first_seen_at', 'desc')
        .limit(TRIALS)
        .execute()
    ).map((row) => ({
      issueId: row.issue_id,
      subject: `branch:${row.branch_id}`,
      at: row.first_seen_at,
      cause: causeOf(trigger, { repository: row.full_name, branch: row.name }),
    }));
  else if (trigger === 'branch_deleted')
    events = (
      await db
        .selectFrom('code_issue_link as l')
        .innerJoin('code_branch as b', 'b.id', 'l.branch_id')
        .innerJoin('code_repository as r', 'r.id', 'b.repository_id')
        .innerJoin('issue as i', 'i.id', 'l.issue_id')
        .select(['l.issue_id', 'b.id as branch_id', 'b.name', 'r.full_name', 'b.deleted_at'])
        .where('l.source', '=', 'branch_name')
        .where('b.deleted_at', 'is not', null)
        // As the webhook: only a branch wilco knew before its deletion.
        .whereRef('l.first_seen_at', '<', 'b.deleted_at')
        .where('i.project_id', '=', projectId)
        .where('i.deleted_at', 'is', null)
        .orderBy('b.deleted_at', 'desc')
        .limit(TRIALS)
        .execute()
    ).map((row) => ({
      issueId: row.issue_id,
      subject: `branch:${row.branch_id}`,
      at: row.deleted_at,
      cause: causeOf(trigger, { repository: row.full_name, branch: row.name }),
    }));
  else if (trigger === 'reached')
    events =
      draft.environmentId === null
        ? []
        : (
            await db
              .selectFrom('issue_environment as ie')
              .innerJoin('code_environment as e', 'e.id', 'ie.environment_id')
              .innerJoin('issue as i', 'i.id', 'ie.issue_id')
              .leftJoin('code_pull_request as p', 'p.id', 'ie.pull_request_id')
              .select([
                'ie.issue_id',
                'e.id',
                'e.name',
                'ie.reached_at',
                'ie.sha',
                'ie.by_login',
                'p.number',
              ])
              .where('ie.environment_id', '=', draft.environmentId)
              .where('e.project_id', '=', projectId)
              .where('i.deleted_at', 'is', null)
              .orderBy('ie.reached_at', 'desc')
              .limit(TRIALS)
              .execute()
          ).map((row) => ({
            issueId: row.issue_id,
            subject: `env:${row.id}`,
            at: row.reached_at,
            cause: causeOf(trigger, {
              environment: row.name,
              sha: row.sha,
              login: row.by_login,
              number: row.number,
            }),
          }));
  else {
    const at = {
      pr_draft: 'p.opened_at',
      pr_ready: null,
      pr_review: null,
      pr_merged: 'p.merged_at',
      pr_closed: 'p.closed_at',
    }[trigger];
    let query = db
      .selectFrom('code_pull_request as p')
      .innerJoin('code_issue_link as l', 'l.pull_request_id', 'p.id')
      .innerJoin('issue as i', 'i.id', 'l.issue_id')
      .innerJoin('project_repository as pr', (join) =>
        join.onRef('pr.repository_id', '=', 'p.repository_id').on('pr.project_id', '=', projectId),
      )
      .innerJoin('code_repository as r', 'r.id', 'p.repository_id')
      .select([
        'l.issue_id',
        'p.id',
        'p.number',
        'p.title',
        'p.url',
        'p.base_branch',
        'p.author_login',
        'p.merged_by_login',
        'p.opened_at',
        'p.merged_at',
        'p.closed_at',
        'p.updated_at',
        'r.full_name',
      ])
      .distinctOn(['p.updated_at', 'p.id', 'l.issue_id'])
      .where('i.project_id', '=', projectId)
      .where('i.deleted_at', 'is', null);
    query =
      trigger === 'pr_draft'
        ? query.where('p.state', '=', 'open').where('p.draft', '=', true)
        : trigger === 'pr_merged'
          ? query.where('p.merged_at', 'is not', null)
          : trigger === 'pr_closed'
            ? query.where('p.state', '=', 'closed').where('p.merged_at', 'is', null)
            : query.where('p.state', '=', 'open').where('p.draft', '=', false);
    const rows = await query
      .orderBy('p.updated_at', 'desc')
      .orderBy('p.id')
      .orderBy('l.issue_id')
      .limit(TRIALS * 5)
      .execute();
    events = rows
      .filter((row) => draft.basePattern === null || baseFits(draft.basePattern, row.base_branch))
      .slice(0, TRIALS)
      .map((row) => ({
        issueId: row.issue_id,
        subject: `pr:${row.id}`,
        at:
          at === 'p.merged_at'
            ? row.merged_at
            : at === 'p.closed_at'
              ? row.closed_at
              : at === 'p.opened_at'
                ? row.opened_at
                : null,
        cause: causeOf(trigger, {
          repository: row.full_name,
          number: row.number,
          title: row.title,
          url: row.url,
          branch: row.base_branch,
          login: trigger === 'pr_merged' ? row.merged_by_login : row.author_login,
        }),
      }));
  }
  const environment =
    draft.environmentId === null
      ? null
      : ((
          await db
            .selectFrom('code_environment')
            .select('name')
            .where('id', '=', draft.environmentId)
            .executeTakeFirst()
        )?.name ?? null);
  const rule: RuleRow = {
    id: '',
    project_id: projectId,
    trigger,
    base_pattern: draft.basePattern,
    environment_id: draft.environmentId,
    environment,
    to_status_id: draft.toStatusId,
    resolution: draft.resolution,
    direction: draft.direction,
    enabled: true,
    off_reason: null,
  };
  const names = new Map(
    (
      await db
        .selectFrom('status')
        .select(['id', 'name'])
        .where('project_id', '=', projectId)
        .execute()
    ).map((s) => [s.id, s.name]),
  );
  const trials: CodeRuleTrial[] = [];
  for (const event of events) {
    const issue = (await issueRow(db)
      .select([sql<string>`p.key || '-' || issue.number`.as('key'), 'issue.title'])
      .where('issue.id', '=', event.issueId)
      .executeTakeFirst()) as (IssueRow & { key: string; title: string }) | undefined;
    if (!issue) continue;
    const reason = verdict(rule, await factsOf(db, rule, issue, event.subject, null));
    trials.push({
      cause: event.cause,
      at: iso(event.at),
      issue: { key: issue.key, title: issue.title },
      outcome: reason === null ? 'move' : reason === 'already_there' ? 'there' : 'stay',
      reason: reason === null || reason === 'already_there' ? null : reason,
      from: names.get(issue.status_id) ?? '',
      to: names.get(draft.toStatusId) ?? '',
    });
  }
  return { openNow: trigger === 'pr_ready' || trigger === 'pr_review', trials };
}
