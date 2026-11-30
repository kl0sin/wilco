import type { Visibility } from '@wilco/contracts';
import { type Kysely, type SqlBool, sql } from 'kysely';
import type { Access } from '../access/access.js';
import { visibleProjectIds } from '../access/visible-projects.js';
import type { DB } from '../db/db.types.js';
import { apiError } from '../http/api-error.js';
import { liveParents } from './epics.js';

// The delivers link's own rules (Ideas design, "The delivers link", rules 2 to 4): the lock on the work, the counting link, and the two refusals. LinkService calls them; the share and `issueSchema.delivers` read the counting link through `countingIdeas`.

/** The idea a piece of work builds by its counting link. `visible`: set only when `countingIdeas` was given a reader, and true when that reader may see the idea's project. */
export type CountingIdea = {
  linkId: string;
  ideaId: string;
  key: string;
  title: string;
  projectId: string;
  visibility: Visibility;
  visible: boolean;
};

/** Rule 4 as a condition on the delivers link aliased `l`: live, its idea live, and no newer live delivers link of the same work to a live idea (by `created_at`, then id). The one definition of the counting link: `countingIdeas`, the shares and the idea's delivery all read it. Without the visibility filter, so an older visible link never counts in place of a newer hidden one. */
export const countingLink = sql<SqlBool>`(
  l.kind = 'delivers' and l.removed_at is null
  and exists (select from issue li where li.id = l.to_issue_id and li.deleted_at is null)
  and not exists (
    select from issue_link n join issue ni on ni.id = n.to_issue_id and ni.deleted_at is null
    where n.from_issue_id = l.from_issue_id and n.kind = 'delivers' and n.removed_at is null
      and (n.created_at, n.id) > (l.created_at, l.id)))`;

/** Rule 4: for each issue among `issueIds`, its counting link (`countingLink`); with `reader`, each answer says whether that reader sees the idea. One query over `issue_link_delivers_from`. */
export async function countingIdeas(
  db: Kysely<DB>,
  issueIds: readonly string[],
  reader?: Pick<Access, 'caller' | 'bindings'>,
): Promise<Map<string, CountingIdea>> {
  if (issueIds.length === 0) return new Map();
  const visible = reader ? sql<boolean>`p.id in ${visibleProjectIds(db, reader)}` : sql`false`;
  const { rows } = await sql<CountingIdea & { issue_id: string }>`
    select l.from_issue_id as issue_id, l.id as "linkId", i.id as "ideaId",
      p.key || '-' || i.number as key, i.title, p.id as "projectId", p.visibility, ${visible} as visible
    from issue_link l
    join issue i on i.id = l.to_issue_id
    join project p on p.id = i.project_id
    where l.from_issue_id = any(${[...issueIds]}::uuid[]) and ${countingLink}`.execute(db);
  return new Map(rows.map(({ issue_id, ...idea }) => [issue_id, idea]));
}

// The other idea is named only to a reader who may open it: the refusal keeps its code either way (Ideas per project design, leak 1).
const named = (idea: CountingIdea) =>
  idea.visible ? { idea: { key: idea.key, title: idea.title } } : {};
const deliversAnother = (idea: CountingIdea) =>
  apiError(409, 'delivers_another', 'This work already delivers another idea.', named(idea));
const epicDelivers = (idea: CountingIdea) =>
  apiError(422, 'validation_failed', 'Some fields are not valid.', {
    fields: { other: 'epic_delivers' },
    ...named(idea),
  });

/** Rules 2 and 3 for attaching `workId` to `ideaId`, in the command's transaction, before the pair's link is read; the refusals name the other idea only when `access` may read it. The work's row FOR NO KEY UPDATE, so two attaches of one piece of work run one after the other; its live parent epic FOR SHARE, so a child's attach waits for an attach of its epic in flight (whose FOR NO KEY UPDATE it conflicts with). Each lock its own statement, the counts after both: a count in the locking statement would keep its snapshot from before the wait. */
export async function checkDelivers(
  trx: Kysely<DB>,
  workId: string,
  ideaId: string,
  access: Pick<Access, 'caller' | 'bindings'>,
): Promise<void> {
  await sql`select id from issue where id = ${workId}::uuid for no key update`.execute(trx);
  const parent = (await liveParents(trx, [workId])).get(workId)?.parent ?? null;
  if (parent) await sql`select id from issue where id = ${parent.id}::uuid for share`.execute(trx);
  const counting = await countingIdeas(trx, parent ? [workId, parent.id] : [workId], access);
  const own = counting.get(workId);
  // Its counting link to this idea: the pair's link answers the repeat.
  if (own && own.ideaId !== ideaId) throw deliversAnother(own);
  const ofEpic = parent ? counting.get(parent.id) : undefined;
  if (ofEpic && ofEpic.ideaId !== ideaId) throw epicDelivers(ofEpic);
}
