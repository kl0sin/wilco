import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { issueKeysIn } from '@wilco/contracts';
import { fromNodeHeaders } from 'better-auth/node';
import { type Kysely, sql, type Transaction } from 'kysely';
import type { z } from 'zod';
import { type AuditChange, AuditLogService } from '../audit/audit-log.service.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { genericBody, sendError } from '../http/error-body.js';
import { loggable } from '../http/loggable.js';
import { originOf } from '../http/request-context.js';
import {
  installationOf,
  installationPayload,
  installationRepositoriesPayload,
  pullRequestPayload,
  pullRequestReviewPayload,
  pushPayload,
} from './github-payloads.js';
import { arrivePullRequest, arrivePush, environmentsFor } from './arrivals.js';
import {
  causeOf,
  enqueueRuns,
  type Reached,
  reachedEdges,
  reopenGivenUp,
  reopenWaitingDeletions,
  reopenWaitingMerges,
  type RuleEdge,
  RuleRunner,
} from './rule-runs.js';
import { triggerOf } from './rules.js';
import { suggestFor } from './suggestions.js';
import { issuesNamed } from './link-keys.js';
import { openSealed, sealedAt } from './seal.js';
import { signedByGitHub } from './signature.js';

// The largest body read (design, "What GitHub sends"); GitHub caps a payload at 25 MB. An event wilco does not read is only checked, so it is taken far smaller (GitHub's ping is under 10 kB).
const BODY_LIMIT = 26 * 1024 * 1024;
const UNREAD_LIMIT = 64 * 1024;
const READ_EVENTS = new Set([
  'push',
  'pull_request',
  'pull_request_review',
  'installation',
  'installation_repositories',
]);
// Bodies read before their signature is checked, at once: past it 503, so unsigned senders cannot hold more memory than this many bodies. A sender gets GitHub's own 10 s to finish one.
const UNVERIFIED_MAX = 4;
const READ_MS = 10_000;
// The commits of one push wilco works, in the request (design: a queue comes when this nears GitHub's 10 seconds).
export const PUSH_COMMITS = 2048;
const EXACT_PATH = /^\/api\/v1\/code\/github\/webhook(?:\?|$)/;
const APP_ID = /^[1-9][0-9]{0,17}$/;
const ZERO_SHA = /^0{40}$/;
const SHA = /^[0-9a-f]{40}$/;

type Listed = { id: number; full_name: string; default_branch?: string | null | undefined };
type Connection = { id: string; org_id: string; webhook_secret: Buffer };
type Work = { trx: Transaction<DB>; connection: Connection; installationId: string };
type Link = {
  issue_id: string;
  branch_id?: string;
  commit_id?: string;
  pull_request_id?: string;
  source: 'branch_name' | 'commit_message' | 'title' | 'body' | 'head_branch';
};

class Refused extends Error {
  constructor(readonly status: number) {
    super(`refused ${status}`);
  }
}

// The body, whose size the Content-Length already fixed (Node reads no more than it says): read whole within READ_MS, or refused.
function rawBody(request: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const timer = setTimeout(() => {
      reject(new Refused(408));
      request.destroy();
    }, READ_MS);
    const fail = (): void => {
      clearTimeout(timer);
      reject(new Refused(400));
    };
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      clearTimeout(timer);
      resolve(Buffer.concat(chunks));
    });
    // A sender gone before the end; after it, `close` changes nothing.
    request.on('close', fail);
    request.on('error', fail);
  });
}

const firstLine = (message: string): string => (message.split('\n')[0] ?? '').trim().slice(0, 1000);

// `POST /api/v1/code/github/webhook`, mounted on Express before Nest's body parser (design, "What GitHub sends", and "Security"). In order: the Content-Length (missing 411, past the event's limit 413), a place among the bodies read before their signature (503), the raw body, then the connection by `X-GitHub-Hook-Installation-Target-ID` (the App id; missing or unknown 401) and the body's HMAC-SHA256 under that connection's webhook secret in constant time (401, logged without the body, no audit row). Every answer before the signature is the same whatever the App id, so it does not tell which ids exist. Only then the parse and one transaction whose first statement records the delivery by the SHA-256 of its signed body (the delivery id header is not signed): the same body again, a redelivery or a replay, answers 200 and stops; a failed transaction leaves no row, so GitHub's redelivery is worked. A delivery for an installation wilco has not recorded is 202 and dropped; an event wilco does not read is 200 and dropped.
@Injectable()
export class WebhookHandler {
  private readonly logger = new Logger('GitHubWebhook');
  private unverified = 0;

  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
    private readonly audit: AuditLogService,
    private readonly rules: RuleRunner,
  ) {}

  readonly middleware = (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    const path = (req as IncomingMessage & { originalUrl?: string }).originalUrl ?? '';
    if (req.method !== 'POST' || !EXACT_PATH.test(path)) return next();
    void this.handle(req, res);
  };

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const requestId = String(req.headers['x-request-id'] ?? '');
    try {
      const status = await this.answer(req);
      res.statusCode = status;
      res.end();
      // After the answer (code rules design, decision 10): the rules' pending runs, this delivery's and any a crash left.
      this.rules.kick();
    } catch (error) {
      if (error instanceof Refused) {
        if (error.status === 401) this.logger.warn({ msg: 'github webhook refused', requestId });
        // Refused before its body was read: the rest of it is not wanted.
        if ([411, 413, 503].includes(error.status)) res.setHeader('Connection', 'close');
        return sendError(res, genericBody(error.status));
      }
      // Never a payload or a secret: a database error by its code and constraint only (loggable), since its message can quote values.
      this.logger.error({ msg: 'github webhook failed', requestId, error: loggable(error) });
      if (!res.headersSent) sendError(res, genericBody(500));
    }
  }

  private async answer(req: IncomingMessage): Promise<number> {
    const event = req.headers['x-github-event'];
    const length = req.headers['content-length'];
    if (length === undefined) throw new Refused(411);
    const read = typeof event === 'string' && READ_EVENTS.has(event);
    if (Number(length) > (read ? BODY_LIMIT : UNREAD_LIMIT)) throw new Refused(413);
    if (this.unverified >= UNVERIFIED_MAX) throw new Refused(503);
    this.unverified++;
    let body: Buffer;
    let connection: Connection;
    try {
      body = await rawBody(req);
      connection = await this.signedConnection(req, body);
    } finally {
      this.unverified--;
    }
    if (typeof event !== 'string') throw new Refused(400);
    let json: unknown;
    try {
      json = JSON.parse(body.toString('utf8'));
    } catch {
      throw new Refused(400);
    }
    const parse = <T>(schema: z.ZodType<T>): T => {
      const parsed = schema.safeParse(json);
      if (!parsed.success) throw new Refused(400);
      return parsed.data;
    };
    const touch = (db: Kysely<DB>) =>
      db
        .updateTable('code_connection')
        .set({ last_heard_at: sql<Date>`now()` })
        .where('id', '=', connection.id)
        .execute();
    if (!read) {
      await touch(this.db);
      return 200;
    }
    const installationGithubId = parse(installationOf).installation?.id;
    if (installationGithubId === undefined) throw new Refused(400);
    // Parsed before the transaction, so a payload wilco cannot read never records its delivery.
    const work =
      event === 'push'
        ? this.push(parse(pushPayload))
        : event === 'pull_request'
          ? this.pullRequest(parse(pullRequestPayload))
          : event === 'pull_request_review'
            ? this.review(parse(pullRequestReviewPayload))
            : event === 'installation'
              ? this.installation(parse(installationPayload), req)
              : this.installationRepositories(parse(installationRepositoriesPayload));

    return this.db.transaction().execute(async (trx) => {
      const recorded = await trx
        .insertInto('code_delivery')
        .values({
          // A replay is stopped only while its row is kept: pruning code_delivery (0024's note) would let an old signed body in again.
          id: createHash('sha256').update(body).digest('hex'),
          connection_id: connection.id,
          event,
        })
        .onConflict((oc) => oc.column('id').doNothing())
        .returning('id')
        .executeTakeFirst();
      if (!recorded) return 200;
      await touch(trx);
      // An installation's `created` event records it (the signature proves the App's secret); any other delivery counts only for an installation of this connection wilco has recorded.
      if (event === 'installation' && (json as { action?: unknown }).action === 'created') {
        await work({ trx, connection, installationId: '' });
        return 200;
      }
      const installation = await trx
        .selectFrom('code_installation')
        .select('id')
        .where('github_id', '=', String(installationGithubId))
        .where('connection_id', '=', connection.id)
        .where('removed_at', 'is', null)
        .executeTakeFirst();
      if (!installation) return 202;
      await work({ trx, connection, installationId: installation.id });
      return 200;
    });
  }

  // The connection of the App id the body names, when the body carries that connection's signature; anything else 401.
  private async signedConnection(req: IncomingMessage, body: Buffer): Promise<Connection> {
    const target = req.headers['x-github-hook-installation-target-id'];
    if (typeof target !== 'string' || !APP_ID.test(target)) throw new Refused(401);
    const connection = await this.db
      .selectFrom('code_connection')
      .select(['id', 'org_id', 'webhook_secret'])
      .where('app_id', '=', target)
      .executeTakeFirst();
    if (!connection) throw new Refused(401);
    let secret: string;
    try {
      secret = openSealed(
        this.config.authSecret,
        connection.webhook_secret,
        sealedAt('webhook_secret', connection.id),
      );
    } catch {
      // Sealed under another BETTER_AUTH_SECRET: nothing can be checked, so nothing is heard (connect again).
      throw new Refused(401);
    }
    if (!signedByGitHub(secret, body, req.headers['x-hub-signature-256'])) throw new Refused(401);
    return connection;
  }

  // The repository an event came from, as one of the installation's (a repository of another installation is never taken over): its id, or null to drop the event.
  private async repository(
    { trx, installationId }: Work,
    repository: { id: number; full_name: string; default_branch?: string | null | undefined },
  ): Promise<string | null> {
    const row = await trx
      .insertInto('code_repository')
      .values({
        installation_id: installationId,
        github_id: String(repository.id),
        full_name: repository.full_name,
        default_branch: repository.default_branch ?? null,
      })
      .onConflict((oc) =>
        oc
          .column('github_id')
          .doUpdateSet((eb) => ({
            full_name: eb.ref('excluded.full_name'),
            default_branch: sql`coalesce(excluded.default_branch, code_repository.default_branch)`,
          }))
          .where('code_repository.installation_id', '=', installationId)
          .where('code_repository.removed_at', 'is', null),
      )
      .returning('id')
      .executeTakeFirst();
    return row?.id ?? null;
  }

  // Writes the links; answers those that are new (a rule hears a branch linked by its name the first time).
  private async link(
    trx: Transaction<DB>,
    links: Link[],
  ): Promise<{ issue_id: string; source: string }[]> {
    if (links.length === 0) return [];
    const { rows } = await sql<{ issue_id: string; source: string }>`
      insert into code_issue_link (issue_id, branch_id, commit_id, pull_request_id, source)
      select * from unnest(
        ${links.map((l) => l.issue_id)}::uuid[], ${links.map((l) => l.branch_id ?? null)}::uuid[],
        ${links.map((l) => l.commit_id ?? null)}::uuid[], ${links.map((l) => l.pull_request_id ?? null)}::uuid[],
        ${links.map((l) => l.source)}::text[])
      on conflict do nothing
      returning issue_id, source`.execute(trx);
    return rows;
  }

  // A push (design, "How a key is matched"): the branch, kept when its name names an issue or a commit of it does; every commit of a branch that names an issue, and every commit whose message names one, with its branch; their links. A forced push marks the branch and deletes nothing; a deleted branch keeps its commits.
  private push(payload: z.infer<typeof pushPayload>) {
    return async (work: Work): Promise<void> => {
      const { trx, connection } = work;
      if (!payload.ref.startsWith('refs/heads/')) return;
      const name = payload.ref.slice('refs/heads/'.length);
      const repositoryId = await this.repository(work, payload.repository);
      if (repositoryId === null) return;
      const commits = payload.commits.slice(0, PUSH_COMMITS);
      // The push's own time; the received time without it.
      const pushedAt = payload.repository.pushed_at ?? new Date();
      const keyed = await issuesNamed(trx, connection.org_id, repositoryId, [
        name,
        ...commits.map((c) => c.message),
      ]);
      const issuesOf = (text: string) =>
        issueKeysIn(text).flatMap((key) => {
          const id = keyed.get(key);
          return id === undefined ? [] : [id];
        });
      const branchIssues = issuesOf(name);
      // An environment's branch keeps every commit it hears (design, "What is stored"): the promotion rules and the late merge-commit lookup read them.
      const environments = payload.deleted ? [] : await environmentsFor(trx, repositoryId, name);
      // So does a branch some epic has set by hand (epic's branch design, "What is stored"): its commits that name no issue are its "Commits that name no issue".
      const epicBranch =
        !payload.deleted &&
        (await trx
          .selectFrom('epic_branch')
          .select('issue_id')
          .where('repository_id', '=', repositoryId)
          .where('branch', '=', name)
          .executeTakeFirst()) !== undefined;
      const kept =
        branchIssues.length > 0 || environments.length > 0 || epicBranch
          ? commits
          : commits.filter((c) => issuesOf(c.message).length > 0);
      const head = SHA.test(payload.after) && !ZERO_SHA.test(payload.after) ? payload.after : null;
      const marks = {
        deleted_at: payload.deleted ? sql<Date>`now()` : null,
        forced_at: payload.forced ? sql<Date>`now()` : undefined,
      };
      // A deletion heard again (GitHub sending it again) keeps the time it was first heard: its run's time, and the line between the links known before it and those it made.
      const deletedAgain = payload.deleted
        ? sql<Date>`coalesce(code_branch.deleted_at, now())`
        : null;
      let branchId: string | null = null;
      let deletedAt: Date | null = null;
      // Text, so the line keeps its microseconds: a Date holds milliseconds, and a link first seen in the same millisecond before the deletion would read as after it (minors line 177).
      let wasDeletedAt: string | null = null;
      if (branchIssues.length > 0 || kept.length > 0 || environments.length > 0 || epicBranch) {
        const branch = await trx
          .insertInto('code_branch')
          .values({
            repository_id: repositoryId,
            name,
            head_sha: head,
            deleted_at: marks.deleted_at,
            forced_at: marks.forced_at ?? null,
          })
          .onConflict((oc) =>
            oc.columns(['repository_id', 'name']).doUpdateSet({
              head_sha: head === null ? sql`code_branch.head_sha` : head,
              deleted_at: deletedAgain,
              ...(marks.forced_at === undefined ? {} : { forced_at: marks.forced_at }),
            }),
          )
          .returning([
            'id',
            'deleted_at',
            sql<string | null>`old.deleted_at::text`.as('was_deleted_at'),
          ])
          .executeTakeFirstOrThrow();
        branchId = branch.id;
        deletedAt = branch.deleted_at;
        wasDeletedAt = branch.was_deleted_at;
      } else {
        // A branch wilco keeps hears of its deletion, its forced push and its new head too.
        await trx
          .updateTable('code_branch')
          .set({
            ...(head === null ? {} : { head_sha: head }),
            deleted_at: deletedAgain,
            ...(marks.forced_at === undefined ? {} : { forced_at: marks.forced_at }),
          })
          .where('repository_id', '=', repositoryId)
          .where('name', '=', name)
          .execute();
      }
      if (branchId === null) return;
      const links: Link[] = branchIssues.map((issue_id) => ({
        issue_id,
        branch_id: branchId,
        source: 'branch_name',
      }));
      if (kept.length > 0) {
        await sql`
          insert into code_commit (repository_id, sha, first_line, author_login, author_name, authored_at, url)
          select ${repositoryId}::uuid, * from unnest(
            ${kept.map((c) => c.id)}::text[], ${kept.map((c) => firstLine(c.message))}::text[],
            ${kept.map((c) => c.author.username ?? null)}::text[], ${kept.map((c) => c.author.name)}::text[],
            ${kept.map((c) => c.timestamp)}::timestamptz[], ${kept.map((c) => c.url)}::text[])
          on conflict (repository_id, sha) do nothing`.execute(trx);
        const ids = await trx
          .selectFrom('code_commit')
          .select(['id', 'sha'])
          .where('repository_id', '=', repositoryId)
          .where(
            'sha',
            'in',
            kept.map((c) => c.id),
          )
          .execute();
        const idOf = new Map(ids.map((row) => [row.sha, row.id]));
        for (const commit of kept)
          for (const issue_id of issuesOf(commit.message))
            links.push({ issue_id, commit_id: idOf.get(commit.id)!, source: 'commit_message' });
      }
      // In the order pushed, so `seen` orders them; an environment's branch also records `after` when wilco knows it (a branch created at a commit heard elsewhere), with no `first_push` mark. Each commit's `distinct` says whether this push was the first anywhere.
      const seen = [
        ...kept.map((c) => c.id),
        ...(environments.length > 0 && head !== null ? [head] : []),
      ];
      const firstPush = [
        ...kept.map((c) => c.distinct),
        ...(environments.length > 0 && head !== null ? [null] : []),
      ];
      if (seen.length > 0)
        await sql`
          insert into code_branch_commit (branch_id, commit_id, pushed_at, first_push)
          select ${branchId}::uuid, c.id, ${pushedAt}::timestamptz, k.first_push
          from unnest(${seen}::text[], ${firstPush}::boolean[]) with ordinality as k(sha, first_push, n)
          join code_commit c on c.repository_id = ${repositoryId}::uuid and c.sha = k.sha
          order by k.n
          on conflict do nothing`.execute(trx);
      const linked = await this.link(trx, links);
      const reached: Reached[] = [];
      if (environments.length > 0)
        await arrivePush(trx, environments, reached, {
          orgId: connection.org_id,
          repositoryId,
          branchId,
          branch: name,
          after: head,
          created: payload.created,
          pushedAt,
          pusher: payload.pusher?.name ?? null,
          commits: kept,
        });
      // A branch first heard at its deletion and made again: its links by name were stamped by the deletion, so this push is the first wilco hears of it. Only a push that made the branch: one sent late, after the deletion, brings nothing back.
      const revived =
        payload.created && !payload.deleted && wasDeletedAt !== null && branchIssues.length > 0
          ? (
              await trx
                .selectFrom('code_issue_link')
                .select('issue_id')
                .where('branch_id', '=', branchId)
                .where('source', '=', 'branch_name')
                .where('first_seen_at', '>=', sql<Date>`${wasDeletedAt}::timestamptz`)
                .where('issue_id', 'in', branchIssues)
                .execute()
            ).map((l) => l.issue_id)
          : [];
      // The rules: a branch first linked by its name (not by its deletion, which pushes nothing), a branch named with a key deleted, and code newly at an environment.
      const named = payload.deleted
        ? []
        : [
            ...new Set([
              ...linked.filter((l) => l.source === 'branch_name').map((l) => l.issue_id),
              ...revived,
            ]),
          ];
      // A deletion gives up only the work wilco knew before it: a branch first heard at its deletion (an old one cleaned up after GitHub was connected, its pull request merged long before) moves nothing. Its links are stamped in this transaction, as its deletion is, so none is older than the deletion; a deletion heard again keeps its first stamp.
      const givenUp =
        payload.deleted && branchIssues.length > 0
          ? (
              await trx
                .selectFrom('code_issue_link as l')
                .innerJoin('code_branch as b', 'b.id', 'l.branch_id')
                .select('l.issue_id')
                .where('l.branch_id', '=', branchId)
                .where('l.source', '=', 'branch_name')
                .whereRef('l.first_seen_at', '<', 'b.deleted_at')
                .where('l.issue_id', 'in', branchIssues)
                .execute()
            ).map((l) => l.issue_id)
          : [];
      const branchEdge = (trigger: 'branch_pushed' | 'branch_deleted', issueIds: string[]) =>
        issueIds.length === 0
          ? []
          : [
              {
                trigger,
                subject: `branch:${branchId}`,
                issueIds,
                // A deletion's own time is when it is heard, by the database's clock as a person's move is: `repository.pushed_at` may be the repository's last real push, older than a person's move since.
                at: trigger === 'branch_deleted' ? (deletedAt ?? pushedAt) : pushedAt,
                cause: causeOf(trigger, {
                  repository: payload.repository.full_name,
                  branch: name,
                  login: payload.pusher?.name ?? null,
                  sha: head,
                }),
              },
            ];
      await enqueueRuns(trx, [
        ...branchEdge('branch_pushed', named),
        ...branchEdge('branch_deleted', givenUp),
        ...(await reachedEdges(trx, reached, payload.repository.full_name)),
      ]);
      // A new branch naming an issue may ask a kept suggestion again; after the arrivals, which hold environment rows first.
      await suggestFor(
        trx,
        links.map((l) => l.issue_id),
      );
    };
  }

  // A submitted review ends its reviewer's wait: `requested_reviewers` is the event's list without the reviewer, or the stored one without them when the event has none, and never gains the reviewer back. Only that column, and only an open pull request wilco already holds; a review that reached wilco after a newer pull request event is old news. (Whether GitHub lists the reviewer still is not known without a test App, so the reviewer is removed whatever the list says.)
  private review(payload: z.infer<typeof pullRequestReviewPayload>) {
    return async ({ trx, installationId }: Work): Promise<void> => {
      if (payload.action !== 'submitted') return;
      const reviewer = (payload.review.user?.login ?? payload.sender?.login)?.toLowerCase();
      if (reviewer === undefined) return;
      const pr = payload.pull_request;
      const row = await trx
        .selectFrom('code_pull_request as p')
        .innerJoin('code_repository as r', 'r.id', 'p.repository_id')
        .select(['p.id', 'p.requested_reviewers', 'p.updated_at'])
        .where('r.github_id', '=', String(payload.repository.id))
        .where('r.installation_id', '=', installationId)
        .where('r.removed_at', 'is', null)
        .where('p.number', '=', pr.number)
        .where('p.state', '=', 'open')
        .executeTakeFirst();
      if (row === undefined) return;
      if (pr.updated_at !== undefined && new Date(pr.updated_at) < row.updated_at) return;
      const listed =
        pr.requested_reviewers?.flatMap((r) => (r.login === undefined ? [] : [r.login])) ??
        (row.requested_reviewers as string[]);
      await trx
        .updateTable('code_pull_request')
        .set({
          requested_reviewers: JSON.stringify(listed.filter((l) => l.toLowerCase() !== reviewer)),
        })
        .where('id', '=', row.id)
        .execute();
    };
  }

  // A pull request, kept as the newest event says (an older event arriving late never overwrites a newer one), and its links by title, body and head branch.
  private pullRequest(payload: z.infer<typeof pullRequestPayload>) {
    return async (work: Work): Promise<void> => {
      const { trx, connection } = work;
      const repositoryId = await this.repository(work, payload.repository);
      if (repositoryId === null) return;
      const pr = payload.pull_request;
      const merged = pr.merged_at ?? null;
      // A fork's (0047): its head is another repository, or one deleted since. Written only when the event says, so a row keeps what it knows.
      const fromFork =
        pr.head.repo === undefined ? null : pr.head.repo?.id !== payload.repository.id;
      const values = {
        ...(fromFork === null ? {} : { from_fork: fromFork }),
        title: pr.title.slice(0, 1000),
        state: pr.state,
        draft: pr.draft,
        head_branch: pr.head.ref,
        base_branch: pr.base.ref,
        head_sha: pr.head.sha,
        merge_commit_sha: merged === null ? null : (pr.merge_commit_sha ?? null),
        merged_by_login: merged === null ? null : (pr.merged_by?.login ?? null),
        requested_reviewers: JSON.stringify(
          pr.requested_reviewers.flatMap((r) => (r.login === undefined ? [] : [r.login])),
        ),
        merged_at: merged,
        closed_at: pr.closed_at ?? null,
        updated_at: pr.updated_at,
        url: pr.html_url,
      };
      const row = await trx
        .insertInto('code_pull_request')
        .values({
          ...values,
          repository_id: repositoryId,
          number: pr.number,
          author_login: pr.user.login,
          opened_at: pr.created_at,
        })
        .onConflict((oc) =>
          oc
            .columns(['repository_id', 'number'])
            .doUpdateSet(values)
            .where('code_pull_request.updated_at', '<=', sql<Date>`excluded.updated_at`),
        )
        .returning('id')
        .executeTakeFirst();
      const id =
        row?.id ??
        (
          await trx
            .selectFrom('code_pull_request')
            .select('id')
            .where('repository_id', '=', repositoryId)
            .where('number', '=', pr.number)
            .executeTakeFirstOrThrow()
        ).id;
      const sources = [
        ['title', pr.title],
        ['body', pr.body ?? ''],
        ['head_branch', pr.head.ref],
      ] as const;
      const named = await issuesNamed(
        trx,
        connection.org_id,
        repositoryId,
        sources.map(([, text]) => text),
      );
      const links = sources.flatMap(([source, text]) =>
        issueKeysIn(text).flatMap((key) => {
          const issue_id = named.get(key);
          return issue_id === undefined ? [] : [{ issue_id, pull_request_id: id, source }];
        }),
      );
      await this.link(trx, links);
      // A merged pull request: where its merge commit has landed already, and a promotion between environments.
      const reached: Reached[] = [];
      if (merged !== null)
        await arrivePullRequest(trx, reached, {
          id,
          repositoryId,
          headBranch: pr.head.ref,
          baseBranch: pr.base.ref,
          headSha: pr.head.sha,
          mergeCommitSha: pr.merge_commit_sha ?? null,
          mergedAt: new Date(merged),
          mergedBy: pr.merged_by?.login ?? null,
        });
      // The rules (decision 3): the action of a pull request whose newest event this is (an older one arriving late moves nothing), for every issue it names; a key only in its body is judged weak when the run is worked. Closed, merged or not, it frees the merges that waited for it.
      const trigger =
        row === undefined
          ? null
          : triggerOf(payload.action, { draft: pr.draft, merged: merged !== null });
      const edges: RuleEdge[] = [];
      if (trigger !== null) {
        const at = new Date(
          trigger === 'pr_merged'
            ? merged!
            : trigger === 'pr_closed'
              ? (pr.closed_at ?? pr.updated_at)
              : pr.updated_at,
        );
        edges.push({
          trigger,
          subject: `pr:${id}`,
          issueIds: [...new Set(named.values())],
          at,
          base: pr.base.ref,
          cause: causeOf(trigger, {
            repository: payload.repository.full_name,
            number: pr.number,
            title: pr.title.slice(0, 200),
            url: pr.html_url,
            login:
              trigger === 'pr_merged'
                ? (pr.merged_by?.login ?? null)
                : (payload.sender?.login ?? pr.user.login),
            branch: pr.base.ref,
          }),
        });
      }
      await enqueueRuns(trx, [
        ...edges,
        ...(await reachedEdges(trx, reached, payload.repository.full_name)),
      ]);
      // After its own runs: a merge a rule hears moves the issue itself, naming this pull request.
      if (trigger === 'pr_closed' || trigger === 'pr_merged')
        await reopenWaitingMerges(
          trx,
          links.filter((l) => l.source !== 'body').map((l) => l.issue_id),
          `pr:${id}`,
        );
      // Closed without merging, as deleting its head branch does: a deletion of that branch heard first, which stayed for it, is judged again; a fork's close too, as one heard before 0047 may have kept it (judged again, it stays while its own pull request is open or merged).
      if (trigger === 'pr_closed') await reopenGivenUp(trx, repositoryId, pr.head.ref);
      // Closed without merging: a deletion of another branch that stayed for this pull request is judged again.
      if (trigger === 'pr_closed')
        await reopenWaitingDeletions(
          trx,
          links.filter((l) => l.source !== 'body').map((l) => l.issue_id),
        );
      // A new pull request naming an issue may ask a kept suggestion again.
      await suggestFor(trx, [...named.values()]);
    };
  }

  // `installation`: `created` records it and its repositories; `deleted` removes it; `suspend` and `unsuspend` mark it. Each addition and removal is audited, the system as actor.
  private installation(payload: z.infer<typeof installationPayload>, req: IncomingMessage) {
    return async ({ trx, connection }: Work): Promise<void> => {
      const githubId = String(payload.installation.id);
      const record = (change: AuditChange) =>
        this.audit.record(
          {
            ...change,
            outcome: 'success',
            actor: { kind: 'system', userId: null, credential: null },
            origin: { ...originOf(fromNodeHeaders(req.headers)), via: 'automation' },
            target: { type: 'organisation', id: connection.org_id },
          },
          trx,
        );
      if (payload.action === 'created') {
        await recordInstallation(trx, connection.id, {
          githubId,
          account: payload.installation.account.login,
          repositories: payload.repositories ?? [],
        });
        await record({ action: 'code_installation_added', details: { installationId: githubId } });
        return;
      }
      const set =
        payload.action === 'deleted'
          ? { removed_at: sql<Date>`now()` }
          : payload.action === 'suspend'
            ? { suspended_at: sql<Date>`now()` }
            : payload.action === 'unsuspend'
              ? { suspended_at: null }
              : null;
      if (set === null) return;
      await trx
        .updateTable('code_installation')
        .set(set)
        .where('github_id', '=', githubId)
        .where('connection_id', '=', connection.id)
        .execute();
      if (payload.action === 'deleted')
        await record({
          action: 'code_installation_removed',
          details: { installationId: githubId },
        });
    };
  }

  // `installation_repositories`: repositories added are recorded (or come back), removed ones are marked; a project's tick stays, so a repository given back links again.
  private installationRepositories(payload: z.infer<typeof installationRepositoriesPayload>) {
    return async ({ trx, installationId }: Work): Promise<void> => {
      await upsertRepositories(trx, installationId, payload.repositories_added);
      const removed = payload.repositories_removed.map((r) => String(r.id));
      if (removed.length > 0)
        await trx
          .updateTable('code_repository')
          .set({ removed_at: sql<Date>`now()` })
          .where('installation_id', '=', installationId)
          .where('github_id', 'in', removed)
          .execute();
    };
  }
}

/** Records an installation of a connection and its repositories (the setup return and the `installation` `created` event): one made again comes back, with its account and no removal. Answers its id. */
export async function recordInstallation(
  trx: Kysely<DB>,
  connectionId: string,
  {
    githubId,
    account,
    repositories,
  }: { githubId: string; account: string; repositories: readonly Listed[] },
): Promise<string> {
  const { id } = await trx
    .insertInto('code_installation')
    .values({ connection_id: connectionId, github_id: githubId, account })
    .onConflict((oc) =>
      oc
        .column('github_id')
        .doUpdateSet({ connection_id: connectionId, account, removed_at: null }),
    )
    .returning('id')
    .executeTakeFirstOrThrow();
  await upsertRepositories(trx, id, repositories);
  return id;
}

async function upsertRepositories(
  trx: Kysely<DB>,
  installationId: string,
  repositories: readonly Listed[],
): Promise<void> {
  if (repositories.length === 0) return;
  await trx
    .insertInto('code_repository')
    .values(
      repositories.map((r) => ({
        installation_id: installationId,
        github_id: String(r.id),
        full_name: r.full_name,
        default_branch: r.default_branch ?? null,
      })),
    )
    .onConflict((oc) =>
      oc.column('github_id').doUpdateSet((eb) => ({
        installation_id: installationId,
        full_name: eb.ref('excluded.full_name'),
        default_branch: sql`coalesce(excluded.default_branch, code_repository.default_branch)`,
        removed_at: null,
      })),
    )
    .execute();
}
