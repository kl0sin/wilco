import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import type { Release } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { readableProject } from '../access/visible-projects.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError, isApiError } from '../http/api-error.js';
import { issueNotFound } from '../issues/issue.service.js';
import { parseIssueKey } from '../issues/issue-key.js';
import { waitingMentions } from './classify.js';
import { FOR_YOU_SETTINGS, type ForYouSettings } from './for-you.service.js';
import { WAITING_SOURCES } from './waits.js';

// "Opened" (design "Last look, opened, carried over"): the person was shown the issue, anywhere in the app. Only `POST /issues/:key/seen` stamps it; no read of an issue does, and no token or MCP read ever reaches this. And "Nothing to answer" (design "Answered"; call 50): the person releases a mention that waits on them, with Undo; the same person's own marker, not history.
@Injectable()
export class SeenService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(FOR_YOU_SETTINGS) private readonly settings: ForYouSettings,
  ) {}

  /** Stamps `issue_seen` with the database's now(), never moving back. A malformed, missing or hidden key, or a deleted issue for anyone but the project's Admins, answers the missing issue's 404; a deleted issue's Admin gets the 204 with nothing written (it leaves the read anyway). */
  async seen(access: Access, key: string): Promise<void> {
    const issue = await readerIssue(this.db, access, key, true);
    if (issue.deleted) return;
    await sql`
      insert into issue_seen (user_id, issue_id, seen_at)
      values (${access.caller.userId}::uuid, ${issue.id}::uuid, now())
      on conflict (user_id, issue_id) do update set seen_at = greatest(issue_seen.seen_at, excluded.seen_at)`.execute(
      this.db,
    );
  }

  /** "Nothing to answer": stamps `released_at` with now() on an issue where a mention of the person waits (rule (c), the read's own fragment), and answers the value it had, to the microsecond, for Undo. Where nothing waits, 409 and nothing written. A person who never opened the issue gets a stamp row opened at -infinity (the role inserts the opened time only), so the release opens nothing. */
  async release(access: Access, key: string): Promise<Release> {
    const issue = await readerIssue(this.db, access, key);
    const user = access.caller.userId;
    const horizon = sql`(now() - make_interval(secs => ${this.settings.horizonSeconds}))`;
    return this.db.transaction().execute(async (trx) => {
      const mine = sql`user_id = ${user}::uuid and issue_id = ${issue.id}::uuid`;
      // The row's lock first, then the check (read committed: the check's snapshot is taken after the lock), so of two releases at once the second sees the first's stamp and is refused. A 409 rolls the inserted row back.
      await sql`
        insert into issue_seen (user_id, issue_id, seen_at)
        values (${user}::uuid, ${issue.id}::uuid, '-infinity')
        on conflict (user_id, issue_id) do nothing`.execute(trx);
      const { rows } = await sql<{ previous: string | null }>`
        select to_char(released_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as previous
        from issue_seen where ${mine} for update`.execute(trx);
      const { rows: waits } = await sql<{ waits: boolean }>`
        select exists (${waitingMentions(user, sql`${issue.id}::uuid`, horizon, WAITING_SOURCES)}) as waits`.execute(
        trx,
      );
      if (!waits[0]?.waits)
        throw apiError(409, 'nothing_waits', 'No mention of you waits for an answer here.');
      await sql`update issue_seen set released_at = now() where ${mine}`.execute(trx);
      return { previous: rows[0]?.previous ?? null };
    });
  }

  /** The release's Undo: writes `previous` back exactly ("never moving back" holds for the opened time only). */
  async undoRelease(access: Access, key: string, { previous }: Release): Promise<void> {
    const issue = await readerIssue(this.db, access, key);
    await sql`
      update issue_seen set released_at = ${previous}::timestamptz
      where user_id = ${access.caller.userId}::uuid and issue_id = ${issue.id}::uuid`.execute(
      this.db,
    );
  }
}

/** The issue of `key` for a reader of it, as every For you route on an issue finds it: a malformed, missing or hidden key, or a deleted issue, answers the missing issue's 404 (`readableProject` first, so a hidden project is a missing one). `adminDeleted`: a deleted issue is answered `deleted` to its project's Admins instead (the seen stamp's 204 with nothing written). */
export async function readerIssue(
  db: Kysely<DB>,
  access: Access,
  key: string,
  adminDeleted = false,
): Promise<{ id: string; deleted: boolean }> {
  const parsed = parseIssueKey(key);
  if (!parsed) throw issueNotFound();
  const project = await readableProject(db, access, parsed.projectKey).catch((error: unknown) => {
    throw isApiError(error, 'project_not_found') ? issueNotFound() : error;
  });
  const issue = await db
    .selectFrom('issue')
    .select(['id', 'deleted_at'])
    .where('project_id', '=', project.id)
    .where('number', '=', parsed.number)
    .executeTakeFirst();
  if (!issue) throw issueNotFound();
  const row = { id: project.id, visibility: project.visibility };
  if (issue.deleted_at !== null) {
    if (adminDeleted && allowed(access.ability, 'administer', subject('Project', row)))
      return { id: issue.id, deleted: true };
    throw issueNotFound();
  }
  if (
    !allowed(
      access.ability,
      'read',
      subject('Issue', {
        id: issue.id,
        projectId: project.id,
        projectVisibility: project.visibility,
      }),
    )
  )
    throw issueNotFound();
  return { id: issue.id, deleted: false };
}
