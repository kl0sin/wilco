import { sql } from 'kysely';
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
