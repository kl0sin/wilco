import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  BOARD_DAYS,
  BOARD_PAGE,
  type Board,
  type BoardMove,
  type BoardMoved,
  type BoardQuery,
  type BoardVisit,
  DONE_PANEL_CAP,
  type IssueListItem,
  type Visibility,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { stillActive } from '../access/still-active.js';
import { readableProject } from '../access/visible-projects.js';
import { AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError, validationFailed } from '../http/api-error.js';
import { settingsError } from '../projects/config-command.js';
import { cardSignals, usualStays } from './board-cards.js';
import { openBlockers } from './link-rows.js';
import {
  assigneeIds,
  decodeListCursor,
  type IssueFilter,
  IssueService,
  issueNotFound,
} from './issue.service.js';
import { parseIssueKey } from './issue-key.js';
import { neighbours, placeBlock, placeOf, rankRow } from './rank.js';
import {
  addDays,
  lockProject,
  settleIn,
  settleSprints,
  sprintList,
  stillMay,
  todayOf,
} from './sprint-settle.js';
import { applyTransition } from './transition-step.js';

const refuse = {
  issueNotFound,
  statusChanged: () => apiError(409, 'status_changed', 'Somebody moved this issue meanwhile.'),
};

// The board of a project (decisions 3 to 8, 18): a read of the one order through IssueService.search, the card signals, and the visit. The visit writes board_visit, which is not history; the move writes issue and issue_event through the shared transition and rank steps.
@Injectable()
export class BoardService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly issues: IssueService,
    private readonly audit: AuditLogService,
  ) {}

  // `visit: false` (get_board: a token has no visit, decision 24) leaves board_visit unread: lastVisit is null and `changed` compares with `query.since` only.
  async read(
    access: Access,
    projectKey: string,
    query: BoardQuery,
    { visit = true }: { visit?: boolean } = {},
  ): Promise<Board> {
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
      .execute((trx) => this.readIn(trx, access, project, query, visit));
  }

  private async readIn(
    db: Kysely<DB>,
    access: Access,
    project: { id: string; key: string; sprints: boolean },
    query: BoardQuery,
    withVisit: boolean,
  ): Promise<Board> {
    // The transaction's now(), the first statement, so the snapshot is no older than it: the visit is stamped with it (decision 18), and a change the cards miss is marked next time.
    const { rows: clock } = await sql<{ now: Date }>`select now() as now`.execute(db);
    const now = clock[0]?.now;
    if (!now) throw new Error('The database answered no time.');
    // A project with sprints off has the Kanban scope only, whatever its hidden sprints' dates say (sprints switch design): no switch, every open issue.
    const { today, sprints, lastEnded } = project.sprints
      ? await sprintList(db, project.id)
      : { today: await todayOf(db), sprints: [], lastEnded: null };
    const active = sprints.find((sprint) => sprint.state === 'active') ?? null;
    const next = sprints.find((sprint) => sprint.state === 'planned') ?? null;
    const scope = project.sprints ? (query.scope ?? (active ? 'sprint' : 'open')) : 'open';
    const visit = withVisit
      ? await db
          .selectFrom('board_visit')
          .select('seen_at')
          .where('user_id', '=', access.caller.userId)
          .where('project_id', '=', project.id)
          .executeTakeFirst()
      : undefined;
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
      runsSprints: sprints.length > 0 || lastEnded !== null,
      today,
      lastVisit,
      readAt: now.toISOString(),
    };
    // No sprint runs: nothing to show on the Scrum view (decision 5).
    if (scope === 'sprint' && !active)
      return {
        ...head,
        changedOutside: false,
        cards: [],
        nextCursor: null,
        done: [],
        doneMore: false,
      };

    const filter: IssueFilter = {
      projectKey: project.key,
      text: query.text,
      types: query.type,
      assignees: query.assignee && assigneeIds(access, query.assignee),
      priorities: query.priority,
      labels: query.label,
      epics: query.epic,
      customer: query.customer === '1' || undefined,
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
    // The open blockers the reader may see, one query for the page, in the same snapshot (links design, "The board's blockers"). A done card is never asked about: it gets none.
    const blockers = await openBlockers(
      db,
      access,
      cards.items.filter((item) => item.status.category !== 'done').map((item) => item.id),
    );
    const withSignals = (item: IssueListItem) => {
      const found = signals.get(item.id);
      if (!found) throw new Error(`No signals for ${item.key}.`);
      return { ...item, ...found, blockedBy: blockers.get(item.id) ?? [] };
    };
    return {
      ...head,
      changedOutside: await this.changedOutside(db, access, project.id, query, filter, {
        since: query.since ?? lastVisit,
        window: scope === 'open' ? window : undefined,
      }),
      cards: cards.items.map(withSignals),
      nextCursor: cards.nextCursor,
      done: done.items.map(withSignals),
      doneMore: done.nextCursor !== null,
    };
  }

  // Whether filters were asked for and an issue of the scope that they leave out was changed by someone else since the visit (views design): a yes or no, never a count. The issues changed since are found first (the probe of cardSignals' `changed`), then held against the scope alone and against the filters; only issues of the project already read are looked at.
  private async changedOutside(
    db: Kysely<DB>,
    access: Access,
    projectId: string,
    query: BoardQuery,
    filter: IssueFilter,
    { since, window }: { since: string | null; window: string | undefined },
  ): Promise<boolean> {
    const filtered = [
      query.text,
      query.type,
      query.assignee,
      query.priority,
      query.label,
      query.epic,
      query.customer,
    ];
    if (since === null || filtered.every((value) => value === undefined)) return false;
    // ponytail: at most 200 changed issues are looked at; a busier board since the visit says false for the rest.
    const { rows } = await sql<{ id: string }>`
      select i.id from issue i
      where i.project_id = ${projectId}::uuid and i.deleted_at is null and exists (
        select from issue_event e
        where e.issue_id = i.id and e.occurred_at > ${since}::timestamptz
          and e.field_key is distinct from 'rank' and e.actor_id is distinct from ${access.caller.userId}::uuid
          and e.kind not in ('commented', 'comment_edited', 'comment_deleted', 'request_late', 'request_told', 'request_settled') and e.link_id is null)
      limit 200`.execute(db);
    if (rows.length === 0) return false;
    const ids = rows.map((row) => row.id);
    const inScope = async (wanted: IssueFilter): Promise<Set<string>> => {
      const found = await Promise.all([
        this.issues.search(access, { ...wanted, ids, open: true }, 'rank', undefined, 200, db),
        this.issues.search(
          access,
          { ...wanted, ids, open: false, ...(window ? { resolvedSince: window } : {}) },
          'rank',
          undefined,
          200,
          db,
        ),
      ]);
      return new Set(found.flatMap((list) => list.items.map((item) => item.id)));
    };
    const scope = {
      projectKey: filter.projectKey,
      ...(filter.sprint !== undefined ? { sprint: filter.sprint } : {}),
    };
    const [all, shown] = [await inScope(scope), await inScope(filter)];
    return [...all].some((id) => !shown.has(id));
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

  // A drop or a keyboard move (decisions 10 to 12): a transition from the status the card showed, a place next to one card of the target column, or both, in one transaction under the project lock.
  async move(access: Access, projectKey: string, input: BoardMove): Promise<BoardMoved> {
    const { caller } = access;
    const project = await readableProject(this.db, access, projectKey);
    const card = parseIssueKey(input.key);
    // A key of another project is not a card of this board.
    if (!card || card.projectKey !== project.key) throw refuse.issueNotFound();
    const anchorField =
      input.before !== undefined ? 'before' : input.after !== undefined ? 'after' : undefined;
    const anchorKey =
      anchorField === undefined ? undefined : parseIssueKey(input[anchorField] ?? '');
    if (anchorField !== undefined && (!anchorKey || anchorKey.projectKey !== project.key))
      throw validationFailed({ [anchorField]: 'unknown' });
    const changesStatus = input.toStatusId !== input.fromStatusId;

    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        const locked = await lockProject(trx, project.id);
        await stillActive(trx, access, project.id);
        // A project made private while this waited is a missing one (p2a 37), answered before any issue is looked up, so a key that exists and one that does not answer the same.
        stillMay(access, locked, 'read');
        // A sprint whose last day passed is settled first, as part A's planning commands do (decision 11).
        await settleIn(trx, this.audit, project.id);
        const current = await trx
          .selectFrom('issue')
          .select(['id', 'project_id', 'number', 'status_id', 'resolution', 'rank', 'version'])
          .where('project_id', '=', project.id)
          .where('number', '=', card.number)
          .where('deleted_at', 'is', null)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!current) throw refuse.issueNotFound();
        const row = subject('Issue', {
          id: current.id,
          projectId: project.id,
          projectVisibility: locked.visibility as Visibility,
        });
        const denied = (action: 'issue_transitioned' | 'issue_updated') =>
          new Denied({
            action,
            outcome: 'denied',
            ...byCaller(caller),
            target: { type: 'issue', id: current.id },
            details: { key: input.key },
          });
        if (changesStatus && !allowed(access.ability, 'transition', row))
          throw denied('issue_transitioned');
        if (anchorField !== undefined && !allowed(access.ability, 'update', row))
          throw denied('issue_updated');
        // After the ability, so a Viewer's refusal is still recorded (M7 decision 17). An import refuses nothing here: moves of existing issues stay allowed while one runs (M4 decision 7).
        if (locked.archived_at !== null) throw settingsError.archived();

        // The move an Undo names (undo design): this request when it writes a row; a repeat that writes nothing names the earlier move.
        let move: string | null = null;
        let earlier: string | null = null;
        if (current.status_id === input.fromStatusId) {
          // An older client's Undo sends the drop's version: a change since the drop (even a move away and back) would be overwritten.
          if (input.version !== undefined && input.version !== current.version)
            throw refuse.statusChanged();
          if (changesStatus) {
            await applyTransition(trx, caller, current, input);
            move = caller.requestId;
          }
        } else {
          earlier =
            current.status_id === input.toStatusId
              ? await sameMoveAgain(trx, caller.userId, current, input)
              : null;
          if (earlier === null) throw refuse.statusChanged();
        }

        if (anchorField !== undefined && anchorKey) {
          // The anchor must be a live card of the target column (decision 16): any other is unknown. The self-anchor check is a guard only: boardMoveSchema refuses a card as its own neighbour first.
          const anchor = await trx
            .selectFrom('issue')
            .select('id')
            .where('project_id', '=', project.id)
            .where('number', '=', anchorKey.number)
            .where('status_id', '=', input.toStatusId)
            .where('deleted_at', 'is', null)
            .executeTakeFirst();
          if (!anchor || anchor.id === current.id)
            throw validationFailed({ [anchorField]: 'unknown' });
          const between = await neighbours(
            trx,
            project,
            [current.id],
            undefined,
            { field: anchorField, number: anchorKey.number },
            undefined,
          );
          // Where the card sat, read before it moves (undo design).
          const was = await placeOf(trx, project.id, current.rank);
          // The backlog's block placement for a block of one (decision 13): nothing when the card already sits there.
          const [rank] =
            (between ? await placeBlock(trx, project.id, [current], between) : null) ?? [];
          if (between && rank !== undefined) {
            await trx
              .insertInto('issue_event')
              .values(rankRow(caller, project.id, current, rank, between.words, { between: was }))
              .execute();
            // A repeat that wrote a new place: neither move can be put back alone.
            move = earlier === null ? caller.requestId : null;
            earlier = null;
          }
        }

        // Read back in the transaction, through the read path (the caller still reads the project: stillMay above), so a delete or a privacy change after the commit cannot turn a written move into a 404.
        const issue = await this.issues.get(access, input.key, trx);
        const signals = await cardSignals(trx, {
          ids: [issue.id],
          viewer: caller.userId,
          since: null,
          from: '9999-12-31',
          usual: new Map(),
        });
        return {
          key: issue.key,
          status: issue.status,
          resolution: issue.resolution,
          lastChange: signals.get(issue.id)?.lastChange ?? null,
          version: issue.version,
          move: move ?? earlier,
        };
      }),
    );
  }
}

// The same move sent twice (decision 10): the newest transition is the caller's own from `fromStatusId` to `toStatusId`, and the resolution is the one sent. Answers that move's request, null when it is no repeat. Through issue_event_issue.
async function sameMoveAgain(
  trx: Kysely<DB>,
  userId: string,
  current: { id: string; resolution: string | null },
  input: BoardMove,
): Promise<string | null> {
  if ((input.resolution ?? null) !== current.resolution) return null;
  const last = await trx
    .selectFrom('issue_event')
    .select(['actor_id', 'old_value', 'new_value', 'request_id'])
    .where('issue_id', '=', current.id)
    .where('kind', '=', 'transitioned')
    .orderBy('occurred_at', 'desc')
    .orderBy('id', 'desc')
    .limit(1)
    .executeTakeFirst();
  return last?.actor_id === userId &&
    last.old_value === input.fromStatusId &&
    last.new_value === input.toStatusId
    ? last.request_id
    : null;
}
