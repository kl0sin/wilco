import { Inject, Injectable } from '@nestjs/common';
import {
  BOARD_DAYS,
  BOARD_PAGE,
  type Board,
  type BoardQuery,
  type BoardVisit,
  DONE_PANEL_CAP,
  type IssueListItem,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { Access } from '../access/access.js';
import { readableProject } from '../access/visible-projects.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { cardSignals, usualStays } from './board-cards.js';
import { assigneeIds, decodeListCursor, type IssueFilter, IssueService } from './issue.service.js';
import { addDays, settleSprints, sprintList } from './sprint-settle.js';

// The board of a project (decisions 3 to 8, 18): a read of the one order through IssueService.search, the card signals, and the visit. The visit writes board_visit, which is not history; Task 6 adds the move, which writes issue and issue_event.
@Injectable()
export class BoardService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly issues: IssueService,
    private readonly audit: AuditLogService,
  ) {}

  async read(access: Access, projectKey: string, query: BoardQuery): Promise<Board> {
    // Hidden or missing: 404 before anything is settled or read (enumeration rule).
    const project = await readableProject(this.db, access, projectKey);
    // A stale or forged cursor is 400 on every scope, the empty Scrum view included.
    if (query.cursor !== undefined) decodeListCursor(query.cursor);
    await settleSprints(this.db, this.audit, project.id);
    // One snapshot for the sprints, the visit, the cards, the panel and the signals: an issue closed or reopened meanwhile is in exactly one of the cards and the panel.
    return this.db
      .transaction()
      .setIsolationLevel('repeatable read')
      .setAccessMode('read only')
      .execute((trx) => this.readIn(trx, access, project, query));
  }

  private async readIn(
    db: Kysely<DB>,
    access: Access,
    project: { id: string; key: string },
    query: BoardQuery,
  ): Promise<Board> {
    // The transaction's now(), the first statement, so the snapshot is no older than it: the visit is stamped with it (decision 18), and a change the cards miss is marked next time.
    const { rows: clock } = await sql<{ now: Date }>`select now() as now`.execute(db);
    const now = clock[0]?.now;
    if (!now) throw new Error('The database answered no time.');
    const { today, sprints } = await sprintList(db, project.id);
    const active = sprints.find((sprint) => sprint.state === 'active') ?? null;
    const next = sprints.find((sprint) => sprint.state === 'planned') ?? null;
    const scope = query.scope ?? (active ? 'sprint' : 'open');
    const visit = await db
      .selectFrom('board_visit')
      .select('seen_at')
      .where('user_id', '=', access.caller.userId)
      .where('project_id', '=', project.id)
      .executeTakeFirst();
    const lastVisit = visit ? visit.seen_at.toISOString() : null;
    const head = {
      scope,
      // The active sprint on both scopes: the scope switch names it (decision 3).
      sprint: active
        ? {
            number: active.number,
            name: active.name,
            goal: active.goal,
            startDate: active.startDate,
            endDate: active.endDate,
          }
        : null,
      nextSprint:
        scope === 'sprint' && !active && next
          ? { number: next.number, name: next.name, startDate: next.startDate }
          : null,
      today,
      lastVisit,
      readAt: now.toISOString(),
    };
    // No sprint runs: nothing to show on the Scrum view (decision 5).
    if (scope === 'sprint' && !active)
      return { ...head, cards: [], nextCursor: null, done: [], doneMore: false };

    const filter: IssueFilter = {
      projectKey: project.key,
      text: query.text,
      types: query.type,
      assignees: query.assignee && assigneeIds(access, query.assignee),
      priorities: query.priority,
      labels: query.label,
      ...(scope === 'sprint' && active ? { sprint: active.number } : {}),
    };
    const window = addDays(today, -(BOARD_DAYS - 1));
    const cards = await this.issues.search(
      access,
      { ...filter, open: true },
      'rank',
      query.cursor,
      BOARD_PAGE,
      db,
    );
    // The panel comes with the first page only (decision 7).
    const done =
      query.cursor === undefined
        ? await this.issues.search(
            access,
            { ...filter, open: false, ...(scope === 'open' ? { resolvedSince: window } : {}) },
            'rank',
            undefined,
            DONE_PANEL_CAP,
            db,
          )
        : { items: [], nextCursor: null };
    const items = [...cards.items, ...done.items];
    const signals = await cardSignals(db, {
      ids: items.map((item) => item.id),
      viewer: access.caller.userId,
      since: query.since ?? lastVisit,
      from: scope === 'sprint' && active ? active.startDate : window,
      // Only an open card in an in-progress status can be stuck: the aggregate runs only then.
      usual: items.some((item) => item.status.category === 'in_progress')
        ? await usualStays(db, project.id)
        : new Map(),
    });
    const withSignals = (item: IssueListItem) => {
      const found = signals.get(item.id);
      if (!found) throw new Error(`No signals for ${item.key}.`);
      return { ...item, ...found };
    };
    return {
      ...head,
      cards: cards.items.map(withSignals),
      nextCursor: cards.nextCursor,
      done: done.items.map(withSignals),
      doneMore: done.nextCursor !== null,
    };
  }

  // Stamps the caller's visit with the time the board was read (decision 18): the answer's readAt, never later than the database's now() and never before the stored stamp. Anyone who reads the project; not history, not audited.
  async visit(access: Access, projectKey: string, { readAt }: BoardVisit): Promise<void> {
    const project = await readableProject(this.db, access, projectKey);
    await sql`
      insert into board_visit (user_id, project_id, seen_at)
      values (${access.caller.userId}::uuid, ${project.id}::uuid, least(now(), ${readAt}::timestamptz))
      on conflict (user_id, project_id) do update set seen_at = greatest(board_visit.seen_at, excluded.seen_at)`.execute(
      this.db,
    );
  }
}
