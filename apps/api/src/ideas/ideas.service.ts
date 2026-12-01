import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  type BoardView,
  type IdeasBoard,
  type IdeasPlaces,
  type IdeaState,
  type PersonRef,
  type PutBoardView,
  type ShownView,
  type Status,
  type StatusCategory,
  viewFallback,
  type Visibility,
} from '@wilco/contracts';
import { type Kysely, sql, type Transaction } from 'kysely';
import { allowed, projectRoleOf } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { drifted, projectIdIs, readersOf, visibleProjectIds } from '../access/visible-projects.js';
import { httpsImage } from '../people/https-image.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { AuditLogService, byCaller } from '../audit/audit-log.service.js';
import { validationFailed } from '../http/api-error.js';
import { issueNotFound } from '../issues/issue.service.js';
import {
  boardIs,
  ideasBoardAt,
  ideasBoardNotFound,
  lockBoardFor,
  onTheBoard,
} from '../projects/ideas-board.js';
import { boardDefaultOf, deleteOwnView, NO_VIEW, putView } from './board-views.js';
import { parseIssueKey } from '../issues/issue-key.js';
import { settingsError } from '../projects/config-command.js';
import {
  boardFieldsOf,
  hiddenDelivery,
  ideaRowsOf,
  OPEN_CAP,
  shareFrom,
  sharesOf,
  toIdeaRow,
  visibleDelivery,
} from './ideas-rows.js';

const GROUPABLE: ReadonlySet<string> = new Set(['select', 'user']);

// One read transaction, as the board's: every statement sees the same snapshot, so an item is never both visible and hidden, and a share never mixes two moments.
const snapshot = <T>(db: Kysely<DB>, read: (trx: Transaction<DB>) => Promise<T>) =>
  db.transaction().setIsolationLevel('repeatable read').setAccessMode('read only').execute(read);

// The Ideas board's reads (Ideas design, "API"): GET /ideas and GET /ideas/:key, and MCP's list_ideas and get_issue on an idea. The shares and the hidden epics' titles are the transparency exception; every other read keeps the visibility filter and `allowed(read)`.
@Injectable()
export class IdeasService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  /** The board the caller reads, with every open idea (at most 1,000 by rank) and the done ones of the last 90 days, each with its state and share, and the caller's view or the board's. Six statements whatever the board's size, and a seventh for the people when a person field holds a value. */
  board(access: Access, key?: string): Promise<IdeasBoard> {
    return snapshot(this.db, async (db) => {
      const at = key === undefined ? undefined : await ideasBoardAt(db, access, key);
      const project = await boardIs(
        db
          .selectFrom('project')
          .select(['id', 'key', 'name', 'visibility', 'archived_at'])
          .where('kind', '=', 'ideas')
          .where('id', 'in', visibleProjectIds(db, access)),
        at,
      ).executeTakeFirst();
      if (!project) throw ideasBoardNotFound();
      const visibility = project.visibility as Visibility;
      const role = projectRoleOf(access.bindings, { id: project.id, visibility });
      if (
        role === null ||
        !allowed(access.ability, 'read', subject('Project', { id: project.id, visibility }))
      )
        throw drifted('project', project.id);
      const statuses = await db
        .selectFrom('status')
        .select(['id', 'name', 'category', 'color', 'resolutions'])
        .where('project_id', '=', project.id)
        .where('retired_at', 'is', null)
        .orderBy('position')
        .orderBy('id')
        .execute();
      const fields = await boardFieldsOf(db, project.id, access);
      const views = await db
        .selectFrom('board_view')
        .select(['user_id', 'columns', 'group_by', 'sort_by'])
        .where('project_id', '=', project.id)
        .where((eb) => eb.or([eb('user_id', 'is', null), eb('user_id', '=', access.caller.userId)]))
        .execute();
      const raw = await ideaRowsOf(db, { projectId: project.id });
      const open = raw.filter((row) => row.open);
      const rows = [...open.slice(0, OPEN_CAP), ...raw.filter((row) => !row.open)];
      const shares = await sharesOf(
        db,
        rows.map((row) => row.id),
      );

      const asView = (row: (typeof views)[number] | undefined): BoardView | undefined =>
        row && {
          columns: row.columns as BoardView['columns'],
          group: row.group_by,
          sort: row.sort_by,
        };
      const boardView = viewFallback(
        asView(views.find((v) => v.user_id === null)) ?? NO_VIEW,
        fields,
        NO_VIEW,
      );
      const mine = asView(views.find((v) => v.user_id !== null));
      const shownIds = new Set(fields.map((field) => field.id));
      const people = await namedPeople(
        db,
        project.id,
        fields.filter((field) => field.type === 'user').map((field) => field.id),
        rows,
      );
      return {
        project: { key: project.key, name: project.name, archived: project.archived_at !== null },
        you: { onBoard: onTheBoard(role), admin: role === 'Admin' },
        statuses: statuses.map((s): Status => ({ ...s, category: s.category as StatusCategory })),
        fields,
        view: { ...viewFallback(mine ?? boardView, fields, boardView), mine: mine !== undefined },
        boardView,
        items: rows.map((row) =>
          toIdeaRow(row, project.key, shownIds, shares.get(row.id) ?? shareFrom(undefined)),
        ),
        truncated: open.length > OPEN_CAP,
        people,
      };
    });
  }

  /** GET /ideas/places (Ideas per project design, "The API"; Workspace › Ideas): the Ideas the caller reads by the visibility filter, as `Me.ideasBoards`, the organisation's first (archived too: `/ideas` draws its archived state), then each project's live one by its project's name; each with its newest live update among its live ideas (`newestUpdateOf`'s order); and the live delivery projects the caller administers with no live Ideas (one archived by Undo starts again). Three statements in one snapshot whatever the caller reads. */
  places(access: Access): Promise<IdeasPlaces> {
    return snapshot(this.db, async (db) => {
      const boards = await db
        .selectFrom('project as p')
        .leftJoin('project as parent', 'parent.id', 'p.parent_id')
        .select(['p.id', 'p.key', 'p.name', 'parent.key as parent_key'])
        .where('p.kind', '=', 'ideas')
        .where('p.id', 'in', visibleProjectIds(db, access))
        .where((eb) => eb.or([eb('p.parent_id', 'is', null), eb('p.archived_at', 'is', null)]))
        .orderBy(sql`p.parent_id is not null`)
        .orderBy('p.name')
        .orderBy('p.key')
        .execute();
      const { rows: latest } = await sql<{
        project_id: string;
        at: Date;
        id: string;
        name: string | null;
        image: string | null;
      }>`
        select distinct on (i.project_id) i.project_id, e.occurred_at as at, u.id, u.name, u.image
        from issue i
        join issue_comment c on c.issue_id = i.id and c.health is not null and c.deleted_at is null
        join issue_event e on e.comment_id = c.id and e.kind = 'commented'
        join "user" u on u.id = c.author_id
        where i.project_id = any(${boards.map((board) => board.id)}::uuid[]) and i.deleted_at is null
        order by i.project_id, e.occurred_at desc, e.id desc`.execute(db);
      const projects = await db
        .selectFrom('project as p')
        .select(['p.id', 'p.key', 'p.name', 'p.visibility'])
        .where('p.kind', '=', 'delivery')
        .where('p.archived_at', 'is', null)
        .where('p.id', 'in', visibleProjectIds(db, access))
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('project as c')
                .select('c.id')
                .whereRef('c.parent_id', '=', 'p.id')
                .where('c.archived_at', 'is', null),
            ),
          ),
        )
        .orderBy('p.name')
        .orderBy('p.key')
        .execute();
      return {
        places: boards.map((board) => {
          const update = latest.find((row) => row.project_id === board.id);
          return {
            key: board.key,
            parentKey: board.parent_key,
            name: board.name,
            readers: board.parent_key === null ? 'organisation' : 'project',
            latest: update
              ? {
                  by: { id: update.id, name: update.name ?? '', image: httpsImage(update.image) },
                  at: update.at.toISOString(),
                }
              : null,
          };
        }),
        startable: projects
          .filter((project) =>
            allowed(
              access.ability,
              'administer',
              subject('Project', { id: project.id, visibility: project.visibility as Visibility }),
            ),
          )
          .map((project) => ({ key: project.key, name: project.name })),
      };
    });
  }

  /** One idea's state for its page and MCP: its newest update, a done idea's words, its share, the delivery the caller may open, the hidden epics' titles and whether other hidden work is attached. 404 `issue_not_found` for an issue that is hidden, deleted, missing or not an idea. */
  idea(access: Access, issueKey: string): Promise<IdeaState> {
    const parsed = parseIssueKey(issueKey);
    if (!parsed) return Promise.reject(issueNotFound());
    return snapshot(this.db, async (db) => {
      const found = await db
        .selectFrom('issue')
        .innerJoin('project', 'project.id', 'issue.project_id')
        .select(['issue.id', 'issue.project_id', 'project.key', 'project.visibility'])
        .where('project.key', '=', parsed.projectKey)
        .where('project.kind', '=', 'ideas')
        .where('issue.number', '=', parsed.number)
        .where('issue.deleted_at', 'is', null)
        .where('issue.project_id', 'in', visibleProjectIds(db, access))
        .executeTakeFirst();
      if (
        !found ||
        !allowed(
          access.ability,
          'read',
          subject('Issue', {
            id: found.id,
            projectId: found.project_id,
            projectVisibility: found.visibility as Visibility,
          }),
        )
      )
        throw issueNotFound();
      const [row] = await ideaRowsOf(db, { ideaId: found.id });
      if (!row) throw issueNotFound();
      const delivery = (await sharesOf(db, [found.id])).get(found.id) ?? shareFrom(undefined);
      const { latestUpdate, doneWords } = toIdeaRow(row, found.key, new Set(), delivery);
      const visible = await visibleDelivery(db, access, found.id);
      const hidden = await hiddenDelivery(db, access, found.id);
      return {
        latestUpdate,
        doneWords,
        delivery,
        items: [
          ...visible,
          ...hidden.epicTitles.map((title) => ({
            visible: false as const,
            level: 'epic' as const,
            title,
          })),
        ],
        otherHiddenWork: hidden.otherWork,
      };
    });
  }

  /** PUT /ideas/view: the caller's own view, whether or not they are on the board (a reader's view is theirs too), answered as kept; 409 `project_archived` on an archived board. */
  saveView(access: Access, view: PutBoardView, key?: string): Promise<ShownView> {
    return this.db.transaction().execute(async (trx) => {
      const board = await readBoard(trx, access, key);
      const kept = await keptView(trx, board.id, view);
      await putView(trx, board.id, access.caller.userId, kept, access.caller.userId);
      return { ...kept, mine: true };
    });
  }

  /** DELETE /ideas/view: back to the board's view; with no own view, the same answer; 409 `project_archived` on an archived board. */
  resetView(access: Access, key?: string): Promise<ShownView> {
    return this.db.transaction().execute(async (trx) => {
      const board = await readBoard(trx, access, key);
      await deleteOwnView(trx, board.id, access.caller.userId);
      return { ...(await boardDefaultOf(trx, board.id)), mine: false };
    });
  }

  /** PUT /ideas/view/default: anyone on the board makes the view sent the board's (`plan`; Ideas design, "The owner's decisions" 6), recorded with its column, group and sort ids. The last write wins and nobody's own row changes. */
  makeDefault(access: Access, view: PutBoardView, key?: string): Promise<BoardView> {
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        await trx.selectFrom('organisation').select('id').forShare().executeTakeFirstOrThrow();
        const board = await lockBoardFor(
          trx,
          access,
          'key share',
          { action: 'board_view_default_changed', details: {} },
          key === undefined ? undefined : await ideasBoardAt(trx, access, key),
        );
        const kept = await keptView(trx, board.id, view);
        await putView(trx, board.id, null, kept, access.caller.userId);
        await this.audit.record(
          {
            action: 'board_view_default_changed',
            outcome: 'success',
            ...byCaller(access.caller),
            target: { type: 'project', id: board.id },
            details: { columns: [...kept.columns], group: kept.group, sort: kept.sort },
          },
          trx,
        );
        return kept;
      }),
    );
  }
}

/** The people the rows' person field values name, among the board's readers (`GET /projects/:key/people`'s people), by name: a statement only when a value names someone. A person who no longer reads the board (disabled) is left out; the row says "Someone", as the rail does. */
async function namedPeople(
  db: Kysely<DB>,
  boardId: string,
  personFields: readonly string[],
  rows: readonly { custom_values: unknown }[],
): Promise<PersonRef[]> {
  const ids = new Set<string>();
  for (const row of rows) {
    const values = (row.custom_values ?? {}) as Record<string, unknown>;
    for (const field of personFields) {
      const value = values[field];
      if (typeof value === 'string' && value !== '') ids.add(value);
    }
  }
  if (ids.size === 0) return [];
  const found = await readersOf(db, projectIdIs(db, boardId))
    .where('user.id', 'in', [...ids])
    .orderBy('user.name')
    .orderBy('user.id')
    .execute();
  return found.map((row) => ({ id: row.id, name: row.name, image: httpsImage(row.image) }));
}

/** The Ideas board the caller reads, held for key share so an archive waits for the command (or the command for it), else 404 `ideas_board_not_found`; 409 `project_archived` on an archived board, which changes no view (Ideas design, "Permissions and visibility"). */
async function readBoard(db: Kysely<DB>, access: Access, key?: string): Promise<{ id: string }> {
  const at = key === undefined ? undefined : await ideasBoardAt(db, access, key);
  const board = await boardIs(
    db
      .selectFrom('project')
      .select(['id', 'visibility', 'archived_at'])
      .where('kind', '=', 'ideas')
      .where('id', 'in', visibleProjectIds(db, access)),
    at,
  )
    .forKeyShare()
    .executeTakeFirst();
  if (
    !board ||
    !allowed(
      access.ability,
      'read',
      subject('Project', { id: board.id, visibility: board.visibility as Visibility }),
    )
  )
    throw ideasBoardNotFound();
  if (board.archived_at !== null) throw settingsError.archived();
  return { id: board.id };
}

/** A view as it is kept (Ideas design, "A stored view never breaks the list"): a group on a shown field that cannot group (several of a list, text, number, date, a checkbox) is refused, 422; ids of fields not shown in Ideas are dropped (a column skipped, a group fallen back to the board's, a sort to our order), so a page loaded before a field was retired still saves; a column sent twice is kept once. */
async function keptView(db: Kysely<DB>, projectId: string, view: PutBoardView): Promise<BoardView> {
  const fields = await boardFieldsOf(db, projectId);
  const grouping = view.group.startsWith('field:')
    ? fields.find((f) => f.id === view.group.slice(6))
    : undefined;
  if (grouping && !GROUPABLE.has(grouping.type)) throw validationFailed({ group: 'not_groupable' });
  return viewFallback(
    { ...view, columns: [...new Set(view.columns)] },
    fields,
    await boardDefaultOf(db, projectId),
  );
}
