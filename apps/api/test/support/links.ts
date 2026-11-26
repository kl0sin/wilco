import { generateKeyBetween } from 'fractional-indexing';
import { sql } from 'kysely';
import { type CallerBinding, defineAbilityFor } from '../../src/access/ability.js';
import type { Access } from '../../src/access/access.js';
import type { Caller } from '../../src/access/caller.js';
import { one, rows } from './db.js';

// Two history rows about a link, one on each of its issues, as LinkService writes them: the actor's columns, the issue's own project, the kind and the link, one request id, and nothing else.
async function linkEvents(
  linkId: string,
  kind: 'link_added' | 'link_removed',
  actorId: string,
  requestId: string | undefined,
): Promise<void> {
  const request = requestId === undefined ? sql`uuidv7()` : sql`${requestId}::uuid`;
  await rows(sql`
    with request as (select ${request} as id)
    insert into issue_event (issue_id, project_id, actor_id, actor_kind, via, credential_kind, request_id, kind, link_id)
    select i.id, i.project_id, ${actorId}::uuid, 'user', 'web', 'session', request.id, ${kind}, l.id
    from issue_link l cross join request
    join issue i on i.id in (l.from_issue_id, l.to_issue_id)
    where l.id = ${linkId}::uuid
    order by i.id`);
}

/** Inserts a live link and its two `link_added` events (and, with `removedBy`, the remove and its two `link_removed` events) as `LinkService` writes them, with the owner connection. `requestId` is the request of the `link_added` events. Answers the link's id. */
export async function seedLink(
  fromIssueId: string,
  toIssueId: string,
  kind: 'blocks' | 'duplicates' | 'relates',
  actorId: string,
  how: { removedBy?: string; requestId?: string } = {},
): Promise<string> {
  const { id } = await one(sql<{ id: string }>`
    insert into issue_link (kind, from_issue_id, to_issue_id, created_by)
    values (${kind}, ${fromIssueId}::uuid, ${toIssueId}::uuid, ${actorId}::uuid)
    returning id`);
  await linkEvents(id, 'link_added', actorId, how.requestId);
  if (how.removedBy !== undefined) {
    await rows(
      sql`update issue_link set removed_at = now(), removed_by = ${how.removedBy}::uuid where id = ${id}::uuid`,
    );
    await linkEvents(id, 'link_removed', how.removedBy, undefined);
  }
  return id;
}

/** One issue in the project, numbered by the project's counter (past any issue a bulk insert added) and ranked after its last, as a create numbers and ranks it, written with the owner role (no `created` event): its id and key. */
export async function seedIssue(
  projectKey: string,
  title: string,
  reporterId: string,
): Promise<{ id: string; key: string }> {
  const { last } = await one(sql<{ last: string | null }>`
    select max(i.rank collate "C") as last from issue i join project p on p.id = i.project_id where p.key = ${projectKey}`);
  const { id, number } = await one(sql<{ id: string; number: number }>`
    with counted as (
      update project set next_issue_number = greatest(next_issue_number, (select coalesce(max(i.number), 0) + 1 from issue i where i.project_id = project.id)) + 1
      where key = ${projectKey}
      returning id, next_issue_number - 1 as next
    )
    insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank)
    select p.id, p.next, t.id, s.id, ${title}, ${reporterId}::uuid, ${generateKeyBetween(last, null)}
    from counted p
    join issue_type t on t.project_id = p.id and t.position = 0
    join status s on s.project_id = p.id and s.position = 0
    returning id, number`);
  return { id, key: `${projectKey}-${number}` };
}

// A valid rank for the n-th of a bulk insert (n below 238,328): a three-digit base-62 integer key, after every key `seedIssue` makes while a project holds fewer than 62 issues.
export const bulkRank = (n: ReturnType<typeof sql.ref>) =>
  sql<string>`'c' || substr(${BASE62}, ${n} / 3844 % 62 + 1, 1) || substr(${BASE62}, ${n} / 62 % 62 + 1, 1) || substr(${BASE62}, ${n} % 62 + 1, 1)`;
const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** Puts the issue in its project's first done status, resolved now, or (`open`) back in its first status, unresolved. */
export async function setDone(issueId: string, done = true): Promise<void> {
  await rows(sql`
    update issue set
      status_id = (select s.id from status s where s.project_id = issue.project_id and (s.category = 'done') = ${done} order by s.position limit 1),
      resolved_at = ${done ? sql`now()` : null}, resolution = null
    where id = ${issueId}::uuid`);
}

/** Deletes the issue as a delete command would stamp it, or (`deleted` false) restores it. */
export async function setDeleted(issueId: string, byId: string, deleted = true): Promise<void> {
  await rows(
    deleted
      ? sql`update issue set deleted_at = now(), deleted_by = ${byId}::uuid where id = ${issueId}::uuid`
      : sql`update issue set deleted_at = null, deleted_by = null where id = ${issueId}::uuid`,
  );
}

/** A session `Access` for the person as their bindings are now, for a spec that calls a service directly, with a fresh request id (or the one given). */
export async function sessionAccess(userId: string, requestId?: string): Promise<Access> {
  const bindings: CallerBinding[] = (
    await rows(sql<{ scope_type: 'organisation' | 'project'; scope_id: string; role: string }>`
      select scope_type, scope_id, role from role_binding where principal_type = 'user' and principal_id = ${userId}::uuid`)
  ).map((b) => ({ scopeType: b.scope_type, scopeId: b.scope_id, role: b.role }) as CallerBinding);
  const caller: Caller = {
    userId,
    credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' },
    via: 'web',
    ip: null,
    userAgent: null,
    requestId: requestId ?? (await one(sql<{ id: string }>`select uuidv7() as id`)).id,
    clientName: null,
  };
  return { caller, bindings, ability: defineAbilityFor(caller, bindings) };
}
