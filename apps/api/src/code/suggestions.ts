import type { CodeReachedHow, CodeReleaseEvidence } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';
import { modeOfProject, nextReleaseOf, openReleaseOf } from './release-scope.js';

// Suggestions from the code (release planning design, "Suggestions and the keep rule", "Plan versus fact"): by environments only, never a move. An issue planned for release P whose code is on `cutFrom` and not on `shipsTo` goes out with T (the open release, else the next one); when P is not T, wilco writes what it saw and a person answers Move or Keep. A kept suggestion asks again only when a branch or a pull request naming the issue is first seen after the answer; a commit message alone never does.

/** Strong when a branch or a pull request names the issue; weak when only a commit message does ("This may be a stray reference"). */
export const strengthOf = (evidence: CodeReleaseEvidence): 'strong' | 'weak' =>
  evidence.branch !== null || evidence.pullRequest !== null ? 'strong' : 'weak';

/** Keep holds until a branch or pull request link is first seen after the answer. */
export const asksAgain = (answeredAt: Date, links: readonly { first_seen_at: Date }[]): boolean =>
  links.some((l) => l.first_seen_at.getTime() > answeredAt.getTime());

/** Writes or reopens the suggestions of these issues of the project, inside the caller's transaction. Called by arrivals (`at`: the environment they reached; only `cutFrom` counts), by new links, by planning, by Ship or Cut and by the Undo of a release change. Lock order: a caller holding an environment's row holds only `cutFrom`'s, as planning does, so suggestion rows are always taken after it. */
export async function suggest(
  trx: Kysely<DB>,
  projectId: string,
  issueIds: readonly string[],
  at?: string,
): Promise<void> {
  if (issueIds.length === 0) return;
  const mode = await modeOfProject(trx, projectId);
  if (mode.kind !== 'environments' || (at !== undefined && at !== mode.cutFrom.id)) return;
  const target = (await openReleaseOf(trx, projectId)) ?? (await nextReleaseOf(trx, projectId));
  if (target === undefined) return;
  const candidates = await trx
    .selectFrom('code_release_issue as ri')
    .innerJoin('code_release as r', 'r.id', 'ri.release_id')
    .innerJoin('issue as i', 'i.id', 'ri.issue_id')
    .innerJoin('issue_environment as at', (join) =>
      join.onRef('at.issue_id', '=', 'i.id').on('at.environment_id', '=', mode.cutFrom.id),
    )
    .innerJoin('code_environment as ce', 'ce.id', 'at.environment_id')
    .select([
      'ri.issue_id',
      'at.sha',
      'at.how',
      'at.reached_at',
      'at.pull_request_id',
      'ce.repository_id',
    ])
    .where('i.project_id', '=', projectId)
    .where('i.deleted_at', 'is', null)
    .where('r.cut_at', 'is', null)
    .where('ri.release_id', '!=', target.id)
    .where('ri.issue_id', 'in', [...issueIds])
    // One order for every writer, so two never take the same suggestion rows crosswise.
    .orderBy('ri.issue_id')
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('issue_environment as s')
            .select('s.issue_id')
            .whereRef('s.issue_id', '=', 'i.id')
            .where('s.environment_id', '=', mode.shipsTo.id),
        ),
      ),
    )
    .execute();
  for (const c of candidates) {
    // Promoted to `cutFrom` (a release branch cut from main), its row holds that branch's head, which need not name the issue: the commit that matched is on the earliest environment it reached by its own commit.
    const matched =
      c.how === 'promotion'
        ? await trx
            .selectFrom('issue_environment as ie')
            .innerJoin('code_environment as e', 'e.id', 'ie.environment_id')
            .select([
              'ie.sha',
              'ie.how',
              'ie.reached_at',
              'ie.pull_request_id',
              'e.name',
              'e.repository_id',
            ])
            .where('ie.issue_id', '=', c.issue_id)
            .where('ie.how', '!=', 'promotion')
            .orderBy('e.position')
            .executeTakeFirst()
        : undefined;
    const evidence = await evidenceOf(trx, c.issue_id, matched?.repository_id ?? c.repository_id, {
      sha: matched?.sha ?? c.sha,
      how: (matched?.how ?? c.how) as CodeReachedHow,
      at: matched?.reached_at ?? c.reached_at,
      environment: mode.cutFrom.name,
      matchedOn: matched?.name ?? null,
      pullRequestId: matched ? matched.pull_request_id : c.pull_request_id,
    });
    const strength = strengthOf(evidence);
    const was = await trx
      .selectFrom('code_release_suggestion')
      .select(['id', 'answer', 'answered_at'])
      .where('issue_id', '=', c.issue_id)
      .where('to_release_id', '=', target.id)
      .forUpdate()
      .executeTakeFirst();
    if (was === undefined) {
      await trx
        .insertInto('code_release_suggestion')
        .values({
          issue_id: c.issue_id,
          to_release_id: target.id,
          strength,
          evidence: JSON.stringify(evidence),
        })
        .onConflict((oc) => oc.columns(['issue_id', 'to_release_id']).doNothing())
        .execute();
      continue;
    }
    if (was.answer === null) {
      await trx
        .updateTable('code_release_suggestion')
        .set({ strength, evidence: JSON.stringify(evidence) })
        .where('id', '=', was.id)
        .execute();
      continue;
    }
    if (was.answer !== 'keep' || was.answered_at === null) continue;
    const links = await trx
      .selectFrom('code_issue_link')
      .select('first_seen_at')
      .where('issue_id', '=', c.issue_id)
      .where((eb) =>
        eb.or([eb('branch_id', 'is not', null), eb('pull_request_id', 'is not', null)]),
      )
      .execute();
    if (!asksAgain(was.answered_at, links)) continue;
    await trx
      .updateTable('code_release_suggestion')
      .set({
        strength,
        evidence: JSON.stringify(evidence),
        first_seen_at: sql<Date>`now()`,
        answer: null,
        answered_by: null,
        answered_at: null,
        answered_via: null,
        answered_client: null,
      })
      .where('id', '=', was.id)
      .execute();
  }
}

/** The issues of these that belong to delivery projects, by project: for the webhook, whose links cross projects. */
export async function suggestFor(trx: Kysely<DB>, issueIds: readonly string[]): Promise<void> {
  if (issueIds.length === 0) return;
  const rows = await trx
    .selectFrom('issue')
    .select(['id', 'project_id'])
    .where('id', 'in', [...new Set(issueIds)])
    .execute();
  const byProject = new Map<string, string[]>();
  for (const r of rows) byProject.set(r.project_id, [...(byProject.get(r.project_id) ?? []), r.id]);
  for (const [projectId, ids] of byProject) await suggest(trx, projectId, ids);
}

// The snapshot (design, "What counts as evidence"): the newest branch whose name holds the key, the pull request that brought the code (else the newest naming the issue), and the commit that matched with how, and its message's first line.
async function evidenceOf(
  trx: Kysely<DB>,
  issueId: string,
  repositoryId: string,
  commit: {
    sha: string;
    how: CodeReachedHow;
    at: Date;
    environment: string;
    matchedOn: string | null;
    pullRequestId: string | null;
  },
): Promise<CodeReleaseEvidence> {
  const seen = await trx
    .selectFrom('code_commit')
    .select('first_line')
    .where('repository_id', '=', repositoryId)
    .where('sha', '=', commit.sha)
    .executeTakeFirst();
  const branch = await trx
    .selectFrom('code_issue_link as l')
    .innerJoin('code_branch as b', 'b.id', 'l.branch_id')
    .innerJoin('code_repository as repo', 'repo.id', 'b.repository_id')
    .select(['b.name', 'repo.full_name'])
    .where('l.issue_id', '=', issueId)
    .orderBy('l.first_seen_at', 'desc')
    .executeTakeFirst();
  const pull = await trx
    .selectFrom('code_issue_link as l')
    .innerJoin('code_pull_request as p', 'p.id', 'l.pull_request_id')
    .innerJoin('code_repository as repo', 'repo.id', 'p.repository_id')
    .select([
      'p.number',
      'p.url',
      'p.base_branch',
      'p.merged_at',
      'p.merged_by_login',
      'repo.full_name',
    ])
    .where('l.issue_id', '=', issueId)
    .orderBy(sql`p.id = ${commit.pullRequestId}`, sql`desc nulls last`)
    .orderBy('p.opened_at', 'desc')
    .executeTakeFirst();
  return {
    branch: branch === undefined ? null : { repository: branch.full_name, name: branch.name },
    pullRequest:
      pull === undefined
        ? null
        : {
            repository: pull.full_name,
            number: pull.number,
            url: pull.url,
            base: pull.base_branch,
            mergedAt: pull.merged_at === null ? null : pull.merged_at.toISOString(),
            mergedBy: pull.merged_by_login,
          },
    commit: {
      sha: commit.sha,
      how: commit.how,
      environment: commit.environment,
      matchedOn: commit.matchedOn,
      message: seen?.first_line ?? null,
      at: commit.at.toISOString(),
    },
  };
}
