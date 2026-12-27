import { randomUUID } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type BeforeApplicationShutdown,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { CodeRuleCause, CodeRuleReason } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { loggable } from '../http/loggable.js';
import { applyTransition, reachableFrom } from '../issues/transition-step.js';
import { baseFits, type Facts, isPullTrigger, judge, ruleName, statusRanks } from './rules.js';
import type { Trigger } from './rules.js';

// Where rules are worked (code rules design, decision 10), in two steps. In the webhook's transaction, after its links and arrivals, `enqueueRuns` writes one pending run per issue an event names, for the first enabled rule of its project that fits, and locks no issue. After the delivery is committed and answered, `RuleRunner` works the pending runs one short transaction each, in a person's move's lock order (the project for key share, then the issue for no key update), judges the issue by the guards (`rules.ts`) and moves it through the workflow as the automation. A run left pending by a crash is worked by the next delivery, or at start.

/** What one delivery made happen, for the rules: a pull request's action, a branch first linked by its name, an issue's code reaching an environment. `subject` is the pull request, branch or environment (`pr:…`, `branch:…`, `env:…`); `at` the event's own time. */
export type RuleEdge = {
  trigger: Trigger;
  subject: string;
  issueIds: readonly string[];
  at: Date;
  cause: CodeRuleCause;
  base?: string;
  environmentId?: string;
};

/** An issue's code newly reaching an environment (a new `issue_environment` row), as the arrivals report it. */
export type Reached = {
  environmentId: string;
  issueId: string;
  at: Date;
  sha: string;
  pullRequestId: string | null;
  byLogin: string | null;
};

/** The cause with nothing known yet but the trigger. */
export const causeOf = (trigger: Trigger, more: Partial<CodeRuleCause> = {}): CodeRuleCause => ({
  trigger,
  repository: null,
  number: null,
  title: null,
  url: null,
  login: null,
  branch: null,
  environment: null,
  sha: null,
  ...more,
});

/** The edges of new arrivals, one per environment, each cause naming the environment and the pull request that brought it where one did. */
export async function reachedEdges(
  trx: Kysely<DB>,
  reached: readonly Reached[],
  repository: string,
): Promise<RuleEdge[]> {
  if (reached.length === 0) return [];
  const names = new Map(
    (
      await trx
        .selectFrom('code_environment')
        .select(['id', 'name'])
        .where(
          'id',
          'in',
          reached.map((r) => r.environmentId),
        )
        .execute()
    ).map((e) => [e.id, e.name]),
  );
  const prIds = [...new Set(reached.flatMap((r) => (r.pullRequestId ? [r.pullRequestId] : [])))];
  const prs = new Map(
    prIds.length === 0
      ? []
      : (
          await trx
            .selectFrom('code_pull_request')
            .select(['id', 'number', 'url', 'title'])
            .where('id', 'in', prIds)
            .execute()
        ).map((p) => [p.id, p]),
  );
  return reached.map((r) => {
    const pr = r.pullRequestId ? prs.get(r.pullRequestId) : undefined;
    return {
      trigger: 'reached',
      subject: `env:${r.environmentId}`,
      issueIds: [r.issueId],
      at: r.at,
      environmentId: r.environmentId,
      cause: causeOf('reached', {
        repository,
        environment: names.get(r.environmentId) ?? null,
        sha: r.sha,
        login: r.byLogin,
        number: pr?.number ?? null,
        url: pr?.url ?? null,
        title: pr?.title ?? null,
      }),
    };
  });
}

/** Step 1, in the webhook's transaction: a pending run per issue of each edge, for the first rule in list order of the issue's project that hears the trigger and fits its condition. A project that has no rule writes nothing; a run already written for that issue and event (GitHub sent the event again, or the rules were reordered since) stays as it is. */
export async function enqueueRuns(trx: Kysely<DB>, edges: readonly RuleEdge[]): Promise<void> {
  const issueIds = [...new Set(edges.flatMap((e) => e.issueIds))];
  if (issueIds.length === 0) return;
  const issues = new Map(
    (
      await trx
        .selectFrom('issue')
        .select(['id', 'project_id'])
        .where(sql<boolean>`id = any(${issueIds}::uuid[])`)
        .execute()
    ).map((i) => [i.id, i.project_id]),
  );
  const projects = [...new Set(issues.values())];
  const rules = await trx
    .selectFrom('code_rule as r')
    .innerJoin('project as p', 'p.id', 'r.project_id')
    .select(['r.id', 'r.project_id', 'r.trigger', 'r.base_pattern', 'r.environment_id'])
    .where(sql<boolean>`r.project_id = any(${projects}::uuid[])`)
    .where('r.enabled', '=', true)
    .where('r.off_reason', 'is', null)
    .where('p.archived_at', 'is', null)
    .where('p.kind', '=', 'delivery')
    .orderBy('r.position')
    .orderBy('r.id')
    .execute();
  if (rules.length === 0) return;
  const runs: {
    rule_id: string;
    issue_id: string;
    subject: string;
    occurred_at: Date;
    cause: string;
  }[] = [];
  for (const edge of edges)
    for (const issueId of new Set(edge.issueIds)) {
      const project = issues.get(issueId);
      const rule = rules.find(
        (r) =>
          r.project_id === project &&
          r.trigger === edge.trigger &&
          (isPullTrigger(edge.trigger)
            ? baseFits(r.base_pattern, edge.base ?? '')
            : edge.trigger === 'reached'
              ? r.environment_id === edge.environmentId
              : true),
      );
      if (rule)
        runs.push({
          rule_id: rule.id,
          issue_id: issueId,
          subject: edge.subject,
          occurred_at: edge.at,
          cause: JSON.stringify(edge.cause),
        });
    }
  if (runs.length > 0)
    await trx
      .insertInto('code_rule_run')
      .values(runs)
      // One run per issue and event, whichever rule took it (`code_rule_run_once`): GitHub sending it again, or another rule first after a reorder, moves nothing.
      .onConflict((oc) => oc.doNothing())
      .execute();
}

/** A pull request closed, merged or not (into any branch, heard by a rule or not): a merge that waited for it (`other_pr_open`) is worked again (decision 5.7), unless this close's own merge is heard by a rule (`subject`'s `pr_merged` run, written just before): then that run moves the issue and names this pull request, the last one merged, and the waiting one stays. A merge run the runner holds right now is waited for and taken as it commits, so one judged while this pull request was still open is not left waiting for good. */
export async function reopenWaitingMerges(
  trx: Kysely<DB>,
  issueIds: readonly string[],
  subject: string,
): Promise<void> {
  if (issueIds.length === 0) return;
  await trx
    .updateTable('code_rule_run as run')
    .set({ state: 'pending', reason: null, worked_at: null })
    .where((eb) =>
      eb.or([
        eb('state', '=', 'pending'),
        eb.and([eb('state', '=', 'skipped'), eb('reason', '=', 'other_pr_open')]),
      ]),
    )
    .where(sql<boolean>`run.issue_id = any(${[...issueIds]}::uuid[])`)
    .where('run.rule_id', 'in', (eb) =>
      eb.selectFrom('code_rule').select('id').where('trigger', '=', 'pr_merged'),
    )
    .where(
      sql<boolean>`not exists (select 1 from code_rule_run own where own.issue_id = run.issue_id and own.subject = ${subject} and own.cause->>'trigger' = 'pr_merged')`,
    )
    .execute();
}

/** A pull request closed without merging (decision 5.7's twin for "Branch deleted"): deleting a branch closes its open pull request, and GitHub may send the deletion first. A `branch_deleted` run of its head branch (same repository) that stayed for it (`has_pull_request`) goes back to `pending` and is judged again after the delivery is answered, with its own time, so a person's move since still wins. A run the runner holds right now is waited for and taken as it commits, as `reopenWaitingMerges` does. */
export async function reopenGivenUp(
  trx: Kysely<DB>,
  repositoryId: string,
  headBranch: string,
): Promise<void> {
  await trx
    .updateTable('code_rule_run as run')
    .set({ state: 'pending', reason: null, worked_at: null })
    .where((eb) =>
      eb.or([
        eb('state', '=', 'pending'),
        eb.and([eb('state', '=', 'skipped'), eb('reason', '=', 'has_pull_request')]),
      ]),
    )
    .where(
      'run.subject',
      'in',
      trx
        .selectFrom('code_branch')
        .select(sql<string>`'branch:' || id`.as('subject'))
        .where('repository_id', '=', repositoryId)
        .where('name', '=', headBranch)
        .where('deleted_at', 'is not', null),
    )
    .where('run.rule_id', 'in', (eb) =>
      eb.selectFrom('code_rule').select('id').where('trigger', '=', 'branch_deleted'),
    )
    .execute();
}

/** Another pull request naming the issue closed without merging: a "Branch deleted" run that stayed for it (`other_pr_open`) is judged again after the delivery is answered, with its own time, as a merge that waited is (decision 5.7). A run the runner holds right now is waited for and taken as it commits. */
export async function reopenWaitingDeletions(
  trx: Kysely<DB>,
  issueIds: readonly string[],
): Promise<void> {
  if (issueIds.length === 0) return;
  await trx
    .updateTable('code_rule_run as run')
    .set({ state: 'pending', reason: null, worked_at: null })
    .where((eb) =>
      eb.or([
        eb('state', '=', 'pending'),
        eb.and([eb('state', '=', 'skipped'), eb('reason', '=', 'other_pr_open')]),
      ]),
    )
    .where(sql<boolean>`run.issue_id = any(${[...issueIds]}::uuid[])`)
    .where('run.rule_id', 'in', (eb) =>
      eb.selectFrom('code_rule').select('id').where('trigger', '=', 'branch_deleted'),
    )
    .execute();
}

/** A rule as a run and the dry run read it. */
export type RuleRow = {
  id: string;
  project_id: string;
  trigger: string;
  base_pattern: string | null;
  environment_id: string | null;
  environment: string | null;
  to_status_id: string;
  resolution: string | null;
  direction: 'forward' | 'back' | 'reopen';
  enabled: boolean;
  off_reason: string | null;
};

export const ruleRow = (db: Kysely<DB>) =>
  db
    .selectFrom('code_rule as r')
    .leftJoin('code_environment as e', 'e.id', 'r.environment_id')
    .select([
      'r.id',
      'r.project_id',
      'r.trigger',
      'r.base_pattern',
      'r.environment_id',
      'e.name as environment',
      'r.to_status_id',
      'r.resolution',
      sql<'forward' | 'back' | 'reopen'>`r.direction`.as('direction'),
      'r.enabled',
      'r.off_reason',
    ]);

export type IssueRow = {
  id: string;
  project_id: string;
  status_id: string;
  resolution: string | null;
  deleted: boolean;
  epic: boolean;
  archived: boolean;
};

export const issueRow = (db: Kysely<DB>) =>
  db
    .selectFrom('issue')
    .innerJoin('issue_type as t', 't.id', 'issue.type_id')
    .innerJoin('project as p', 'p.id', 'issue.project_id')
    .select([
      'issue.id',
      'issue.project_id',
      'issue.status_id',
      'issue.resolution',
      sql<boolean>`issue.deleted_at is not null`.as('deleted'),
      sql<boolean>`t.level = 'epic'`.as('epic'),
      sql<boolean>`(p.archived_at is not null or p.kind <> 'delivery')`.as('archived'),
    ]);

/** What the guards read about one issue for one rule and subject (decision 5), now. `since`: the event's time, for "a person's move wins" (none for the dry run). */
export async function factsOf(
  db: Kysely<DB>,
  rule: RuleRow,
  issue: IssueRow,
  subject: string,
  since: Date | null,
): Promise<Facts> {
  const statuses = await db
    .selectFrom('status')
    .select(['id', 'category', 'position', 'resolutions'])
    .where('project_id', '=', issue.project_id)
    .execute();
  const current = statuses.find((s) => s.id === issue.status_id);
  const target = statuses.find((s) => s.id === rule.to_status_id);
  const [kind, subjectId] = subject.split(':') as [string, string];
  const personMovedSince =
    since !== null &&
    (await db
      .selectFrom('issue_event')
      .select('id')
      .where('issue_id', '=', issue.id)
      .where('kind', '=', 'transitioned')
      .where('actor_kind', '=', 'user')
      .where('occurred_at', '>', since)
      .limit(1)
      .executeTakeFirst()) !== undefined;
  const strongLink = db
    .selectFrom('code_issue_link')
    .select('id')
    .where('issue_id', '=', issue.id)
    .limit(1);
  const strong =
    kind === 'branch'
      ? true
      : kind === 'pr'
        ? (await strongLink
            .where('pull_request_id', '=', subjectId)
            .where('source', 'in', ['title', 'head_branch'])
            .executeTakeFirst()) !== undefined
        : (await strongLink
            .where((eb) =>
              eb.or([
                eb.and([eb('branch_id', 'is not', null), eb('source', '=', 'branch_name')]),
                eb.and([
                  eb('pull_request_id', 'is not', null),
                  eb('source', 'in', ['title', 'head_branch']),
                ]),
              ]),
            )
            .executeTakeFirst()) !== undefined;
  // The issue's other pull requests (decision 5.7): named by title or head branch, in a repository the project ticks; for a pull request, any but itself; for a deleted branch, any not from it (its own is `branchPullRequest`).
  let otherOpen = false;
  let mergedElsewhere = false;
  if (kind === 'pr' || rule.trigger === 'branch_deleted') {
    const other =
      kind === 'pr'
        ? sql`p.id <> ${subjectId}`
        : sql`not exists (select 1 from code_branch b where b.id = ${subjectId} and b.repository_id = p.repository_id and b.name = p.head_branch and p.from_fork is not true)`;
    const { rows } = await sql<{ open: boolean | null; merged: boolean | null }>`
      select bool_or(p.state = 'open' and p.merged_at is null) as open, bool_or(p.merged_at is not null) as merged
      from code_issue_link l
      join code_pull_request p on p.id = l.pull_request_id
      join project_repository pr on pr.repository_id = p.repository_id and pr.project_id = ${issue.project_id}
      where l.issue_id = ${issue.id} and l.source in ('title', 'head_branch') and ${other}`.execute(
      db,
    );
    otherOpen = rows[0]?.open === true;
    mergedElsewhere = rows[0]?.merged === true;
  }
  // A deleted branch gave its work up only while no pull request from it (its repository, its name as the head, not a fork's: 0047) is open, a draft included, or merged.
  const branchPullRequest =
    rule.trigger === 'branch_deleted' &&
    (await db
      .selectFrom('code_branch as b')
      .innerJoin('code_pull_request as p', (join) =>
        join.onRef('p.repository_id', '=', 'b.repository_id').onRef('p.head_branch', '=', 'b.name'),
      )
      .select('p.id')
      .where('b.id', '=', subjectId)
      .where('p.from_fork', 'is not', true)
      .where((eb) =>
        eb.or([
          eb.and([eb('p.state', '=', 'open'), eb('p.merged_at', 'is', null)]),
          eb('p.merged_at', 'is not', null),
        ]),
      )
      .limit(1)
      .executeTakeFirst()) !== undefined;
  const reachable =
    (await db
      .selectFrom('status')
      .select('status.id')
      .where('status.id', '=', rule.to_status_id)
      .where(reachableFrom({ project_id: issue.project_id, status_id: issue.status_id }))
      .executeTakeFirst()) !== undefined;
  const offered = target?.resolutions ?? [];
  return {
    deleted: issue.deleted,
    archived: issue.archived,
    epic: issue.epic,
    personMovedSince,
    statusId: issue.status_id,
    statusCategory: current?.category ?? 'todo',
    strong,
    otherOpen,
    mergedElsewhere,
    branchPullRequest,
    reachable,
    resolutionOk:
      offered.length === 0 || (rule.resolution !== null && offered.includes(rule.resolution)),
    ranks: statusRanks(statuses),
  };
}

/** A rule's verdict on an issue: whether it is on, as `judge` takes it. */
export const verdict = (rule: RuleRow, facts: Facts): CodeRuleReason | null =>
  judge(
    {
      trigger: rule.trigger,
      toStatusId: rule.to_status_id,
      direction: rule.direction,
      on: rule.enabled && rule.off_reason === null,
    },
    facts,
  );

const BATCH = 50;
/** A run that throws this many times stays `skipped` as `failed` (decision 10): it is tried once a drain, after every delivery, and never holds back the runs behind it. */
export const TRIES = 5;

/** Step 2: works the pending runs after a delivery is answered, and at start (decision 10). One drain at a time per process; a kick while it runs drains once more after. Two processes never work one run (`for update skip locked`). */
@Injectable()
export class RuleRunner implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger('CodeRules');
  private running: Promise<void> | null = null;
  private again = false;

  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  onApplicationBootstrap(): void {
    this.kick();
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.idle();
  }

  /** Starts a drain, or asks the running one for another pass. Never throws. */
  kick(): void {
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = this.loop().finally(() => {
      this.running = null;
      // A kick that came after the loop's last look at `again`: drain once more.
      if (this.again) this.kick();
    });
  }

  /** Resolves once no drain runs: the specs wait on it after a delivery. */
  async idle(): Promise<void> {
    while (this.running) await this.running;
  }

  private async loop(): Promise<void> {
    do {
      this.again = false;
      try {
        await this.drain();
      } catch (error) {
        this.logger.error({ msg: 'code rules failed', error: loggable(error) });
      }
    } while (this.again);
  }

  private async drain(): Promise<void> {
    // The runs that failed in this drain: left out of its next batches, tried again at the next one.
    const failed: string[] = [];
    for (;;) {
      let query = this.db
        .selectFrom('code_rule_run')
        .select('id')
        .where('state', '=', 'pending')
        .orderBy('created_at')
        .orderBy('id')
        .limit(BATCH);
      if (failed.length > 0) query = query.where(sql<boolean>`not (id = any(${failed}::uuid[]))`);
      const batch = await query.execute();
      let done = 0;
      for (const { id } of batch)
        try {
          if (await this.work(id)) done++;
        } catch (error) {
          this.logger.error({ msg: 'code rule run failed', run: id, error: loggable(error) });
          if (await this.failed(id)) {
            failed.push(id);
            done++;
          }
        }
      if (done === 0) return;
    }
  }

  /** Counts a run's failure; at the last try it stays skipped as `failed`. Answers whether it was counted (not when the database itself is out of reach). */
  private async failed(id: string): Promise<boolean> {
    try {
      const last = sql<boolean>`failures + 1 >= ${TRIES}`;
      await this.db
        .updateTable('code_rule_run')
        .set({
          failures: sql<number>`failures + 1`,
          state: sql<string>`case when ${last} then 'skipped' else state end`,
          reason: sql<string | null>`case when ${last} then 'failed' end`,
          worked_at: sql<Date | null>`case when ${last} then now() end`,
        })
        .where('id', '=', id)
        .where('state', '=', 'pending')
        .execute();
      return true;
    } catch (error) {
      this.logger.error({
        msg: 'code rule run failure not counted',
        run: id,
        error: loggable(error),
      });
      return false;
    }
  }

  /** One run, in a person's move's lock order: the project for key share (a settings command, which takes it for update, finishes first), the run, then the issue for no key update. Answers whether it worked the run. */
  async work(id: string): Promise<boolean> {
    const peek = await this.db
      .selectFrom('code_rule_run as run')
      .innerJoin('code_rule as r', 'r.id', 'run.rule_id')
      .select('r.project_id')
      .where('run.id', '=', id)
      .where('run.state', '=', 'pending')
      .executeTakeFirst();
    if (!peek) return false;
    return this.db.transaction().execute((trx) => workRun(trx, id, peek.project_id));
  }
}

/** One run on the caller's transaction (`RuleRunner.work`), its locks first: the project for key share, the run for update (skipped when another process holds it), then the issue for no key update. Answers whether it worked the run. */
export async function workRun(trx: Kysely<DB>, id: string, projectId: string): Promise<boolean> {
  await trx.selectFrom('project').select('id').where('id', '=', projectId).forKeyShare().execute();
  const run = await trx
    .selectFrom('code_rule_run')
    .select(['id', 'rule_id', 'issue_id', 'subject', 'occurred_at', 'cause'])
    .where('id', '=', id)
    .where('state', '=', 'pending')
    .forUpdate()
    .skipLocked()
    .executeTakeFirst();
  if (!run) return false;
  const rule = (await ruleRow(trx)
    .where('r.id', '=', run.rule_id)
    .executeTakeFirstOrThrow()) as RuleRow;
  const issue = (await issueRow(trx)
    .where('issue.id', '=', run.issue_id)
    .forNoKeyUpdate('issue')
    .executeTakeFirstOrThrow()) as IssueRow;
  const facts = await factsOf(trx, rule, issue, run.subject, run.occurred_at);
  const reason = verdict(rule, facts);
  const done = { worked_at: sql<Date>`now()`, from_status_id: issue.status_id };
  if (reason !== null) {
    await trx
      .updateTable('code_rule_run')
      .set({ ...done, state: 'skipped', reason })
      .where('id', '=', run.id)
      .execute();
    return true;
  }
  const requestId = randomUUID();
  const name = ruleName({
    trigger: rule.trigger,
    basePattern: rule.base_pattern,
    environment: rule.environment,
  });
  const offered = await trx
    .selectFrom('status')
    .select('resolutions')
    .where('id', '=', rule.to_status_id)
    .executeTakeFirstOrThrow();
  await applyTransition(
    trx,
    { automation: { requestId, meta: { rule: { id: rule.id, name }, cause: run.cause } } },
    issue,
    {
      toStatusId: rule.to_status_id,
      ...(offered.resolutions.length > 0 && rule.resolution !== null
        ? { resolution: rule.resolution }
        : {}),
    },
  );
  await trx
    .updateTable('code_rule_run')
    .set({
      ...done,
      state: 'moved',
      to_status_id: rule.to_status_id,
      request_id: requestId,
    })
    .where('id', '=', run.id)
    .execute();
  return true;
}
