import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import { type Kysely, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { readableProject } from '../access/visible-projects.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { isApiError } from '../http/api-error.js';
import { issueNotFound } from '../issues/issue.service.js';
import { parseIssueKey } from '../issues/issue-key.js';

// "Opened" (design "Last look, opened, carried over"): the person was shown the issue, anywhere in the app. Only `POST /issues/:key/seen` stamps it; no read of an issue does, and no token or MCP read ever reaches this.
@Injectable()
export class SeenService {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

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
