import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  type BoardView,
  type IdeasBoard,
  type IdeaState,
  type Status,
  type StatusCategory,
  viewFallback,
  type Visibility,
} from '@wilco/contracts';
import type { Kysely, Transaction } from 'kysely';
import { allowed, projectRoleOf } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { drifted, visibleProjectIds } from '../access/visible-projects.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError } from '../http/api-error.js';
import { issueNotFound } from '../issues/issue.service.js';
import { onTheBoard } from '../projects/ideas-board.js';
import { parseIssueKey } from '../issues/issue-key.js';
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

export const ideasBoardNotFound = () =>
  apiError(404, 'ideas_board_not_found', 'Ideas board not found');
// A board with no default row reads as stage groups in our order; the template always writes one.
const NO_VIEW: BoardView = { columns: [], group: 'stage', sort: 'rank' };

// One read transaction, as the board's: every statement sees the same snapshot, so an item is never both visible and hidden, and a share never mixes two moments.
const snapshot = <T>(db: Kysely<DB>, read: (trx: Transaction<DB>) => Promise<T>) =>
  db.transaction().setIsolationLevel('repeatable read').setAccessMode('read only').execute(read);

// The Ideas board's reads (Ideas design, "API"): GET /ideas and GET /ideas/:key, and MCP's list_ideas and get_issue on an idea. The shares and the hidden epics' titles are the transparency exception; every other read keeps the visibility filter and `allowed(read)`.
@Injectable()
export class IdeasService {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  /** The board the caller reads, with every open idea (at most 1,000 by rank) and the done ones of the last 90 days, each with its state and share, and the caller's view or the board's. Six statements whatever the board's size. */
  board(access: Access): Promise<IdeasBoard> {
    return snapshot(this.db, async (db) => {
      const project = await db
        .selectFrom('project')
        .select(['id', 'key', 'name', 'visibility', 'archived_at'])
        .where('kind', '=', 'ideas')
        .where('id', 'in', visibleProjectIds(db, access))
        .executeTakeFirst();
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
      const fields = await boardFieldsOf(db, project.id);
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
}
