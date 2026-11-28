import { subject } from '@casl/ability';
import type { Blocker, LinkAs, Visibility } from '@wilco/contracts';
import { type Kysely, type RawBuilder, type SqlBool, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { drifted, visibleProjectIds } from '../access/visible-projects.js';
import type { DB } from '../db/db.types.js';
import { listRows, toListItem } from './list-rows.js';

export type LinkKind = 'blocks' | 'duplicates' | 'relates' | 'delivers';

const FROM_END: Record<LinkKind, LinkAs> = {
  blocks: 'blocks',
  duplicates: 'duplicates',
  relates: 'relates',
  delivers: 'delivers',
};
const TO_END: Record<LinkKind, LinkAs> = {
  blocks: 'blocked_by',
  duplicates: 'duplicated_by',
  relates: 'relates',
  delivers: 'delivered_by',
};

/** The wording read from one end of a stored row (links design, "Data"): never stored, always derived. */
export function wordingFrom(kind: LinkKind, fromEnd: boolean): LinkAs {
  return (fromEnd ? FROM_END : TO_END)[kind];
}

/** Read-time condition for `history`, `activityPageQuery` and the change rows: a link event only when its other end is visible and not deleted. `event` is the alias of issue_event in the query. A removed link stays: its history is history. */
export function visibleLinkEvent(
  db: Kysely<DB>,
  access: Access,
  event: 'e' | 'issue_event',
): RawBuilder<SqlBool> {
  const link = sql.ref(`${event}.link_id`);
  const issue = sql.ref(`${event}.issue_id`);
  return sql<SqlBool>`(${link} is null or exists (
    select from issue_link l
    join issue o on o.id = case when l.from_issue_id = ${issue} then l.to_issue_id else l.from_issue_id end
    where l.id = ${link}
      and o.deleted_at is null
      and o.project_id in ${visibleProjectIds(db, access)}
  ))`;
}

export type LinkWords = { as: LinkAs; issue: { key: string; title: string } };

/** For the link events of a page: the link row and its other end's current key and title, `as` derived from the row's kind and which end the event's issue is. One query. Keyed by link id (a page is one issue's). Throws `drifted('issue', linkId)` on a link event it does not find: the page's own filter let it through, so the two disagree. */
export async function fillLinks(
  db: Kysely<DB>,
  access: Access,
  events: readonly { link_id: string; issue_id: string }[],
): Promise<Map<string, LinkWords>> {
  if (events.length === 0) return new Map();
  const { rows } = await sql<{
    link_id: string;
    kind: LinkKind;
    from_end: boolean;
    other_id: string;
    number: number;
    title: string;
    project_id: string;
    key: string;
    visibility: Visibility;
  }>`
    select ev.link_id, l.kind, l.from_issue_id = ev.issue_id as from_end,
      o.id as other_id, o.number, o.title, o.project_id, p.key, p.visibility
    from unnest(${events.map((e) => e.link_id)}::uuid[], ${events.map((e) => e.issue_id)}::uuid[]) as ev(link_id, issue_id)
    join issue_link l on l.id = ev.link_id
    join issue o on o.id = case when l.from_issue_id = ev.issue_id then l.to_issue_id else l.from_issue_id end
    join project p on p.id = o.project_id
    where o.deleted_at is null
      and o.project_id in ${visibleProjectIds(db, access)}`.execute(db);
  const found = new Map<string, LinkWords>();
  for (const row of rows) {
    if (
      !allowed(
        access.ability,
        'read',
        subject('Issue', {
          id: row.other_id,
          projectId: row.project_id,
          projectVisibility: row.visibility,
        }),
      )
    )
      throw drifted('issue', row.other_id);
    found.set(row.link_id, {
      as: wordingFrom(row.kind, row.from_end),
      issue: { key: `${row.key}-${row.number}`, title: row.title },
    });
  }
  for (const event of events) if (!found.has(event.link_id)) throw drifted('issue', event.link_id);
  return found;
}

/** The board's blockers (design "The board's blockers"): the list row's builder joined to the live blocks links into `cardIds`, open, visible and not deleted, oldest link first. Exported for the spec that explains it. */
export function blockersQuery(db: Kysely<DB>, access: Access, cardIds: readonly string[]) {
  return (
    listRows(db)
      .innerJoin('project', 'project.id', 'issue.project_id')
      .innerJoin('issue_link as l', 'l.from_issue_id', 'issue.id')
      .select([
        'l.to_issue_id as card',
        'project.key as project_key',
        'issue.project_id',
        'project.visibility',
      ])
      .where('l.kind', '=', 'blocks')
      .where('l.removed_at', 'is', null)
      // One bound array, never `in ()` (decision 15 of the access work).
      .where(sql<SqlBool>`l.to_issue_id = any(${[...cardIds]}::uuid[])`)
      .where('issue.deleted_at', 'is', null)
      .where('issue.resolved_at', 'is', null)
      .where('issue.project_id', 'in', visibleProjectIds(db, access))
      .orderBy('l.to_issue_id')
      .orderBy('l.created_at')
      .orderBy('l.id')
  );
}

/** One query for a page of cards: the open visible blockers by card, oldest link first. Every reader of links stands a loop: this reads one step only. An empty `cardIds` asks nothing. */
export async function openBlockers(
  db: Kysely<DB>,
  access: Access,
  cardIds: readonly string[],
): Promise<Map<string, Blocker[]>> {
  const byCard = new Map<string, Blocker[]>();
  if (cardIds.length === 0) return byCard;
  for (const row of await blockersQuery(db, access, cardIds).execute()) {
    if (
      !allowed(
        access.ability,
        'read',
        subject('Issue', {
          id: row.id,
          projectId: row.project_id,
          projectVisibility: row.visibility as Visibility,
        }),
      )
    )
      throw drifted('issue', row.id);
    const { key, title, status, assignee } = toListItem(row, row.project_key);
    const list = byCard.get(row.card) ?? [];
    list.push({ key, title, status, assignee });
    byCard.set(row.card, list);
  }
  return byCard;
}
