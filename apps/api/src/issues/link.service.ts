import { subject } from '@casl/ability';
import type { HttpException } from '@nestjs/common';
import { Inject, Injectable } from '@nestjs/common';
import type { CreateLink, IssueLink, LinkAs, Visibility } from '@wilco/contracts';
import { type Kysely, type SqlBool, type Transaction, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { type Locked, mayRead } from '../access/may-read.js';
import { stillActive } from '../access/still-active.js';
import { drifted, lockVisibleProject, visibleProjectIds } from '../access/visible-projects.js';
import {
  type AuditChange,
  type AuditEntry,
  AuditLogService,
  byCaller,
  Denied,
} from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { UUID } from '../fields/custom-values.js';
import { apiError, validationFailed } from '../http/api-error.js';
import { settingsError } from '../projects/config-command.js';
import { checkDelivers, countingLink } from './delivers.js';
import { actorColumns } from './history-rows.js';
import { IssueService, issueNotFound } from './issue.service.js';
import { parseIssueKey } from './issue-key.js';
import { type LinkKind, wordingFrom } from './link-rows.js';
import { listRows, toListItem } from './list-rows.js';

export const linkNotFound = () => apiError(404, 'link_not_found', 'Link not found');
const alreadyLinked = (as: LinkAs) =>
  apiError(409, 'already_linked', 'These issues are already linked.', { as });
const linkReplaced = (link: IssueLink) =>
  apiError(409, 'link_replaced', 'These issues were linked again meanwhile.', { link });
const linkLoop = (path: string[]) =>
  apiError(422, 'link_loop', 'This link would make a loop of blockers.', { path });
const linkLoopUnchecked = () =>
  apiError(
    422,
    'link_loop_unchecked',
    'This chain of blockers is too long to check; the link was not made.',
  );
// The most issues the loop walk reaches before it gives up (design "Loops and blocking").
export const LOOP_REACH = 10_000;
// The one lock every blocks link takes for its walk. ponytail: one lock for the organisation, every blocks link waits for the one before it for its walk's milliseconds; a lock per connected group of issues if linking is ever measured to queue.
const LOOP_LOCK = sql`select pg_advisory_xact_lock(hashtextextended('wilco.issue_link.blocks', 0))`;

// The page's order of groups (design "The page", "The groups").
const ORDER: readonly LinkAs[] = [
  'blocked_by',
  'blocks',
  'duplicates',
  'duplicated_by',
  'relates',
  'delivers',
  'delivered_by',
];
// What a wording stores (design "Data"): the kind, and whether the request's issue is the `from` end.
const STORED: Record<LinkAs, { kind: LinkKind; fromHere: boolean }> = {
  blocks: { kind: 'blocks', fromHere: true },
  blocked_by: { kind: 'blocks', fromHere: false },
  duplicates: { kind: 'duplicates', fromHere: true },
  duplicated_by: { kind: 'duplicates', fromHere: false },
  relates: { kind: 'relates', fromHere: true },
  delivers: { kind: 'delivers', fromHere: true },
  delivered_by: { kind: 'delivers', fromHere: false },
};

type Key = { projectKey: string; number: number };
// One end of a command: the issue, read in its locked project.
type End = { id: string; key: string; project: Locked };
// The pair's two ids in the order the pair index stores them.
const pairOf = (a: string, b: string) =>
  sql<SqlBool>`least(from_issue_id, to_issue_id) = least(${a}::uuid, ${b}::uuid) and greatest(from_issue_id, to_issue_id) = greatest(${a}::uuid, ${b}::uuid)`;

// Links between issues (links design, "API"): the reads and the commands, with "The order of checks" step for step. Nothing else writes `issue_link` (write-path.spec.ts).
@Injectable()
export class LinkService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
    private readonly issues: IssueService,
  ) {}

  /** The live links whose other end the reader may see and is not deleted, in the page's order, an inert delivers link left out (Ideas design, rule 4). `db` may be a read transaction. */
  async list(access: Access, issueKey: string, db: Kysely<DB> = this.db): Promise<IssueLink[]> {
    const issue = await this.issues.get(access, issueKey, db);
    const drawn = await this.draw(db, access, issue.id);
    // Stable: the query's order (open before done, then oldest link first) holds within each wording.
    return drawn.sort((a, b) => ORDER.indexOf(a.as) - ORDER.indexOf(b.as));
  }

  /** 201 with the new link, or `created: false` with the live one when that exact link already exists. "The order of checks", Link steps 1 to 9. */
  async add(
    access: Access,
    issueKey: string,
    input: CreateLink,
  ): Promise<{ link: IssueLink; created: boolean }> {
    const here = parseIssueKey(issueKey);
    const there = parseIssueKey(input.other);
    if (!here || !there) throw issueNotFound();
    const { kind, fromHere } = STORED[input.as];
    // Set only while the walk runs: a statement cancelled then is the walk's timeout (plan decision 11). A local, never a field: commands run at once.
    let walking = false;
    return this.audit.refusals(async () => {
      try {
        return await this.db.transaction().execute(async (trx) => {
          const [own, other] = await this.ends(
            trx,
            access,
            here,
            there,
            issueNotFound,
            issueNotFound,
          );
          // After both reads, so a self link of a hidden issue is the 404 any hidden issue is.
          if (own.id === other.id) throw validationFailed({ other: 'self' });
          if (!this.mayUpdate(access, own) || !this.mayUpdate(access, other))
            throw this.denied(
              access,
              {
                action: 'issue_linked',
                details: { key: own.key, otherId: other.id, as: input.as },
              },
              own.id,
            );
          const from = fromHere ? own : other;
          const to = fromHere ? other : own;
          // The delivers link's rules 1 to 3 (Ideas design, "The delivers link"), after the ends' checks and before the pair's link: the idea is the `to` end and the work is not one; then one live idea for the work, and none other through its epic, under the work's lock.
          if (kind === 'delivers') {
            if (to.project.kind !== 'ideas') throw validationFailed({ other: 'not_idea' });
            if (from.project.kind === 'ideas') throw validationFailed({ other: 'is_idea' });
            await checkDelivers(trx, from.id, to.id, access);
          }
          // The pair's live link: the same wording answers it, another is a 409. Before the archive, so a link that committed just before one is answered on its retry.
          const settled = async () => {
            const live = await this.livePair(trx, own.id, other.id);
            if (!live) return undefined;
            const as = wordingFrom(live.kind as LinkKind, live.from_issue_id === own.id);
            if (as !== input.as) throw alreadyLinked(as);
            return {
              link: await this.drawLink(trx, access, own.id, live.id, issueNotFound),
              created: false,
            };
          };
          const repeat = await settled();
          if (repeat) return repeat;
          if (own.project.archived_at !== null || other.project.archived_at !== null)
            throw settingsError.archived();
          if (kind === 'blocks') {
            // Serialised, then the pair again: a twin or an opposite blocks link committed while this waited is answered as above, never as a loop.
            await LOOP_LOCK.execute(trx);
            const twin = await settled();
            if (twin) return twin;
            // For the walk only: the reach and the loop's path. Reset where the walk ends, so the insert, the two events and the answer's read run under the usual limit.
            await sql`set local statement_timeout = '2s'`.execute(trx);
            walking = true;
            const reached = await this.reach(trx, access, from.id, to.id);
            if (reached.length > LOOP_REACH) throw linkLoopUnchecked();
            // The path's rebuild is part of the walk: cancelled there, it is the same 422.
            if (reached.includes(from.id))
              throw linkLoop(await this.loopPath(trx, reached, from.id, to.id));
            walking = false;
            await sql`set local statement_timeout to default`.execute(trx);
          }
          const { rows: inserted } = await sql<{ id: string }>`
            insert into issue_link (kind, from_issue_id, to_issue_id, created_by)
            values (${kind}, ${from.id}::uuid, ${to.id}::uuid, ${access.caller.userId}::uuid)
            on conflict (least(from_issue_id, to_issue_id), greatest(from_issue_id, to_issue_id)) where removed_at is null
            do nothing
            returning id`.execute(trx);
          const made = inserted[0];
          if (!made) {
            // A twin committed meanwhile (a relates or duplicates link takes no lock that orders it): answered as a repeat, never a 500.
            const twin = await settled();
            if (!twin) throw new Error('A link insert conflicted with no live link.');
            return twin;
          }
          await this.events(trx, access, made.id, own, other, 'link_added');
          return {
            link: await this.drawLink(trx, access, own.id, made.id, issueNotFound),
            created: true,
          };
        });
      } catch (error) {
        if (walking && (error as { code?: unknown }).code === '57014') throw linkLoopUnchecked();
        throw error;
      }
    });
  }

  /** By id (REST). Nothing written when it is already removed and the pair has no live link. "The order of checks", Remove steps 1 to 8. */
  async remove(access: Access, issueKey: string, id: string): Promise<void> {
    const issue = await this.issues.get(access, issueKey);
    if (!UUID.test(id)) throw linkNotFound();
    const linkId = id.toLowerCase();
    // One query, no lock: a made-up id and a link whose other end is hidden or deleted end here with the same body.
    const found = await this.db
      .selectFrom('issue_link as l')
      .innerJoin('issue as o', (join) =>
        join.on(
          sql<SqlBool>`o.id = case when l.from_issue_id = ${issue.id}::uuid then l.to_issue_id else l.from_issue_id end`,
        ),
      )
      .innerJoin('project as op', 'op.id', 'o.project_id')
      .select(['o.number', 'op.key'])
      .where('l.id', '=', linkId)
      .where(
        sql<SqlBool>`(l.from_issue_id = ${issue.id}::uuid or l.to_issue_id = ${issue.id}::uuid)`,
      )
      .where('o.deleted_at', 'is', null)
      .where('o.project_id', 'in', visibleProjectIds(this.db, access))
      .executeTakeFirst();
    if (!found) throw linkNotFound();
    const here = parseIssueKey(issue.key);
    if (!here) throw issueNotFound();
    await this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        const [own, other] = await this.ends(
          trx,
          access,
          here,
          { projectKey: found.key, number: found.number },
          issueNotFound,
          linkNotFound,
        );
        await this.removeIn(trx, access, own, other, linkId);
      }),
    );
  }

  /** By pair (MCP `unlink_issues`): `other` resolved as `add` resolves it, a hidden, deleted or made-up one answering `link_not_found`; `removed: false` when two visible issues are not linked. */
  async removeBetween(
    access: Access,
    issueKey: string,
    otherKey: string,
  ): Promise<{ removed: boolean; was?: IssueLink }> {
    const here = parseIssueKey(issueKey);
    if (!here) throw issueNotFound();
    const there = parseIssueKey(otherKey);
    if (!there) throw linkNotFound();
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        const [own, other] = await this.ends(trx, access, here, there, issueNotFound, linkNotFound);
        const live = await this.livePair(trx, own.id, other.id, 'remove');
        // Nothing to remove, so nothing to refuse: a retry after a lost answer is a no-op.
        if (!live) return { removed: false };
        const was = await this.drawLink(trx, access, own.id, live.id, linkNotFound);
        await this.removeIn(trx, access, own, other, live.id);
        return { removed: true, was };
      }),
    );
  }

  /** The loop walk of "Loops and blocking": the ids reached from `blocked` along live blocks links through visible, not deleted issues, each once, stopping at `blocker`; at most LOOP_REACH + 1. Its own method so a spec can cancel it for real (plan decision 11). */
  async reach(
    trx: Kysely<DB>,
    access: Access,
    blocker: string,
    blocked: string,
  ): Promise<string[]> {
    const { rows } = await sql<{ id: string }>`
      with recursive reached (id) as (
        select ${blocked}::uuid
        union
        select l.to_issue_id
        from reached r
        join issue_link l on l.from_issue_id = r.id and l.kind = 'blocks' and l.removed_at is null
        join issue o on o.id = l.to_issue_id and o.deleted_at is null and o.project_id in ${visibleProjectIds(trx, access)}
        where r.id <> ${blocker}::uuid
      )
      select id from reached limit ${LOOP_REACH + 1}`.execute(trx);
    return rows.map((row) => row.id);
  }

  /** One link as `GET /links` draws it from `issueId`'s side, read in `trx`: the answer of `add`, the `was` of `removeBetween` and the `link` of `link_replaced`. A delete takes no lock a link command waits for, so the other end can be deleted after it was read: then `gone` is thrown, the other end's 404, and the transaction writes nothing, as if the delete had come first. */
  async drawLink(
    trx: Kysely<DB>,
    access: Access,
    issueId: string,
    linkId: string,
    gone: () => HttpException,
  ): Promise<IssueLink> {
    const [link] = await this.draw(trx, access, issueId, linkId);
    if (!link) throw gone();
    return link;
  }

  // Remove steps 3 to 8 after the ends are locked and read: the link locked, the ability, an earlier remove, the archive, then the stamp and both events.
  private async removeIn(
    trx: Transaction<DB>,
    access: Access,
    own: End,
    other: End,
    linkId: string,
  ): Promise<void> {
    // FOR NO KEY UPDATE of the link row only: a link of the same pair waits for it (FOR SHARE), an issue save never does.
    const current = await trx
      .selectFrom('issue_link')
      .select(['id', 'removed_at', 'kind', 'to_issue_id'])
      .where('id', '=', linkId)
      .where(pairOf(own.id, other.id))
      .forNoKeyUpdate()
      .executeTakeFirst();
    if (!current) throw linkNotFound();
    // Rule 5 of "The delivers link": when only the work's project is archived, the idea's people detach it from the idea's side (the request names the idea) with update on the idea alone. Named from the work's side it is the links' rule: update on both ends, neither archived.
    const fromIdeaAlone =
      current.kind === 'delivers' &&
      current.to_issue_id === own.id &&
      other.project.archived_at !== null &&
      own.project.archived_at === null;
    if (
      fromIdeaAlone
        ? !this.mayUpdate(access, own)
        : !this.mayUpdate(access, own) || !this.mayUpdate(access, other)
    )
      throw this.denied(
        access,
        { action: 'issue_unlinked', details: { key: own.key, linkId: current.id } },
        own.id,
      );
    // After the ability, before the archive, as a comment's delete.
    if (current.removed_at !== null) {
      const live = await this.livePair(trx, own.id, other.id);
      if (!live) return;
      throw linkReplaced(await this.drawLink(trx, access, own.id, live.id, linkNotFound));
    }
    if (!fromIdeaAlone && (own.project.archived_at !== null || other.project.archived_at !== null))
      throw settingsError.archived();
    await trx
      .updateTable('issue_link')
      .set({ removed_at: sql`now()`, removed_by: access.caller.userId })
      .where('id', '=', current.id)
      .execute();
    await this.events(trx, access, current.id, own, other, 'link_removed');
  }

  // Link steps 2 and 3 (Remove step 3): both projects locked FOR KEY SHARE in the order of their keys, once for one project; the caller still active in both; read checked on the locked rows; both issues read FOR KEY SHARE in the order of their ids, not deleted, then the read rule on each. A hidden, deleted or missing end answers its own 404, the request's issue first.
  private async ends(
    trx: Transaction<DB>,
    access: Access,
    here: Key,
    there: Key,
    hereMissing: () => HttpException,
    thereMissing: () => HttpException,
  ): Promise<[End, End]> {
    const missing = (projectKey: string) =>
      projectKey === here.projectKey ? hereMissing : thereMissing;
    const locked = new Map<string, Locked>();
    for (const projectKey of [...new Set([here.projectKey, there.projectKey])].sort()) {
      const project = await lockVisibleProject(trx, access, projectKey, 'key share');
      if (!project) throw missing(projectKey)();
      locked.set(projectKey, project);
    }
    await stillActive(
      trx,
      access,
      [...locked.values()].map((project) => project.id),
    );
    const projectOf = (key: Key) => locked.get(key.projectKey) as Locked;
    mayRead(access, projectOf(here), hereMissing);
    mayRead(access, projectOf(there), thereMissing);
    const issues = await trx
      .selectFrom('issue')
      .select(['id', 'project_id', 'number'])
      .where((eb) =>
        eb.or(
          [here, there].map((key) =>
            eb.and([eb('project_id', '=', projectOf(key).id), eb('number', '=', key.number)]),
          ),
        ),
      )
      .where('deleted_at', 'is', null)
      .orderBy('id')
      .forKeyShare()
      .execute();
    const end = (key: Key, notFound: () => HttpException): End => {
      const project = projectOf(key);
      const row = issues.find((i) => i.project_id === project.id && i.number === key.number);
      if (
        !row ||
        !allowed(
          access.ability,
          'read',
          subject('Issue', {
            id: row.id,
            projectId: project.id,
            projectVisibility: project.visibility,
          }),
        )
      )
        throw notFound();
      return { id: row.id, key: `${project.key}-${row.number}`, project };
    };
    return [end(here, hereMissing), end(there, thereMissing)];
  }

  private mayUpdate(access: Access, end: End): boolean {
    return allowed(
      access.ability,
      'update',
      subject('Issue', {
        id: end.id,
        projectId: end.project.id,
        projectVisibility: end.project.visibility,
      }),
    );
  }

  // The pair's live link, FOR SHARE: it waits for a remove in flight (FOR NO KEY UPDATE), which commits first, so the link is then no longer live.
  // `remove`: removeBetween's lock from the start, so two removes of one pair queue instead of both holding FOR SHARE and deadlocking on the upgrade.
  private livePair(trx: Kysely<DB>, a: string, b: string, lock: 'share' | 'remove' = 'share') {
    const query = trx
      .selectFrom('issue_link')
      .select(['id', 'kind', 'from_issue_id'])
      .where(pairOf(a, b))
      .where('removed_at', 'is', null);
    return (lock === 'share' ? query.forShare() : query.forNoKeyUpdate()).executeTakeFirst();
  }

  // One shortest chain from the blocked end to the blocker, as keys, through the live visible blocks links among the reached issues: a breadth-first walk with one parent per issue. Every reached issue is visible, so the path names no hidden key. Part of the walk, under its timeout; its own method so a spec can cancel it.
  async loopPath(
    trx: Kysely<DB>,
    reached: readonly string[],
    blocker: string,
    blocked: string,
  ): Promise<string[]> {
    const { rows: edges } = await sql<{ from_id: string; to_id: string }>`
      select l.from_issue_id as from_id, l.to_issue_id as to_id
      from issue_link l
      where l.kind = 'blocks' and l.removed_at is null
        and l.from_issue_id = any(${[...reached]}::uuid[])
        and l.to_issue_id = any(${[...reached]}::uuid[])
      order by l.created_at, l.id`.execute(trx);
    const next = new Map<string, string[]>();
    for (const edge of edges)
      next.set(edge.from_id, [...(next.get(edge.from_id) ?? []), edge.to_id]);
    const parent = new Map<string, string | null>([[blocked, null]]);
    const queue = [blocked];
    while (queue.length > 0 && !parent.has(blocker)) {
      const at = queue.shift() as string;
      for (const to of next.get(at) ?? [])
        if (!parent.has(to)) {
          parent.set(to, at);
          queue.push(to);
        }
    }
    const path: string[] = [];
    for (let at: string | null | undefined = blocker; at; at = parent.get(at)) path.unshift(at);
    if (path[0] !== blocked)
      throw new Error('The loop walk reached the blocker, its path did not.');
    const { rows: keys } = await sql<{ id: string; key: string }>`
      select i.id, p.key || '-' || i.number as key from issue i join project p on p.id = i.project_id
      where i.id = any(${path}::uuid[])`.execute(trx);
    const keyOf = new Map(keys.map((row) => [row.id, row.key]));
    return path.map((id) => keyOf.get(id) ?? '');
  }

  // A command's two events, one on each issue: the caller's columns, the issue's own project, the kind and the link, nothing readable about either issue (design "The events").
  private async events(
    trx: Kysely<DB>,
    access: Access,
    linkId: string,
    own: End,
    other: End,
    kind: 'link_added' | 'link_removed',
  ): Promise<void> {
    await trx
      .insertInto('issue_event')
      .values(
        [own, other].map((end) => ({
          ...actorColumns(access.caller),
          issue_id: end.id,
          project_id: end.project.id,
          kind,
          link_id: linkId,
        })),
      )
      .execute();
  }

  // Ids and keys only: the request's issue by key, the other by id, never a title (design "Permissions and visibility").
  private denied(
    access: Access,
    change: Extract<AuditChange, { action: 'issue_linked' | 'issue_unlinked' }>,
    issueId: string,
  ): Denied {
    return new Denied({
      ...change,
      outcome: 'denied',
      ...byCaller(access.caller),
      target: { type: 'issue', id: issueId },
    } as AuditEntry);
  }

  // The issue's live links, one query, joined to the other end through the list's row reader (plan decision 6): the other end visible and not deleted, `allowed(read)` on each (a refusal means the SQL and the ability drifted). Open ends before done ones, then oldest link first. Reads one step only, so a loop in the table is no trouble.
  private async draw(
    db: Kysely<DB>,
    access: Access,
    issueId: string,
    linkId?: string,
  ): Promise<IssueLink[]> {
    const found = await listRows(db)
      .innerJoin('project', 'project.id', 'issue.project_id')
      .innerJoin('issue_link as l', (join) =>
        join.on(
          sql<SqlBool>`issue.id = case when l.from_issue_id = ${issueId}::uuid then l.to_issue_id else l.from_issue_id end`,
        ),
      )
      .select([
        'project.key as project_key',
        'project.visibility',
        'issue.project_id',
        'issue.resolved_at',
        'l.id as link_id',
        'l.kind',
        'l.from_issue_id',
      ])
      .where(sql<SqlBool>`(l.from_issue_id = ${issueId}::uuid or l.to_issue_id = ${issueId}::uuid)`)
      .where('l.removed_at', 'is', null)
      // One link by id (an answer, `was`, `link_replaced`) is drawn whatever it counts; the list leaves out a delivers link that is not its work's counting link (Ideas design, rule 4: "listed on neither page").
      .$if(linkId !== undefined, (query) => query.where('l.id', '=', linkId ?? ''))
      .$if(linkId === undefined, (query) =>
        query.where(sql<SqlBool>`(l.kind <> 'delivers' or ${countingLink})`),
      )
      .where('issue.deleted_at', 'is', null)
      .where('issue.project_id', 'in', visibleProjectIds(db, access))
      .orderBy(sql`issue.resolved_at is not null`)
      .orderBy('l.created_at')
      .orderBy('l.id')
      .execute();
    return found.map((row) => {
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
      const { id, key, title, type, status, assignee } = toListItem(row, row.project_key);
      return {
        id: row.link_id,
        as: wordingFrom(row.kind as LinkKind, row.from_issue_id === issueId),
        issue: { id, key, title, type, status, assignee },
      };
    });
  }
}
