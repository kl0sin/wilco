import type { IssueRequest, RequestMark, StatusCategory } from '@wilco/contracts';
import { type Kysely, type RawBuilder, sql } from 'kysely';
import type { Access } from '../access/access.js';
import { visibleProjectIds } from '../access/visible-projects.js';
import type { DB } from '../db/db.types.js';
import { httpsImage } from '../people/https-image.js';
import { portalState, requestClock } from './request-clock.js';
import { emailedAbout } from './request-hooks.js';
import { type Clock, dayMinutes, workingMinutesBetween } from './working-time.js';

// A request as the team's reads show it (Customer Service design, "Keeping requests in sight"). The clock is computed here from the row's columns, never in SQL.

// Whether a request is live, in SQL over a row aliased `req` joined to its `issue`: Customer Service on in its project, its company live and still with access.
export const requestLive = sql<boolean>`(req.issue_id is not null and exists (
  select from project_service ps
  join customer_company cc2 on cc2.id = req.company_id and cc2.archived_at is null
  join customer_company_project ca on ca.company_id = req.company_id and ca.project_id = ps.project_id
  where ps.project_id = issue.project_id and ps.enabled))`;

// Whose message a request waits on, over a `service_request` aliased `request`: the author of its oldest customer message since `waiting_since` (public, not deleted; its time is its `commented` event's), else its requester while the wait is the request itself; null while it does not wait, or when neither is left (the message deleted). A customer who left the company keeps their name.
export function waitingByName(request: string): RawBuilder<string | null> {
  const r = (column: string) => sql.ref(`${request}.${column}`);
  return sql<string | null>`(case when ${r('waiting_since')} is null then null else coalesce(
    (select u.name from issue_comment c
      join "user" u on u.id = c.author_id and u.kind = 'customer'
      join issue_event e on e.comment_id = c.id and e.kind = 'commented'
      where c.issue_id = ${r('issue_id')} and c.visibility = 'public' and c.deleted_at is null
        and e.occurred_at >= ${r('waiting_since')}
      order by e.occurred_at, c.id limit 1),
    (select u.name from issue i join "user" u on u.id = i.requester_id
      where i.id = ${r('issue_id')} and ${r('waiting_since')} <= ${r('created_at')})) end)`;
}

// The columns a list row carries for its mark.
export type MarkColumns = {
  req_mark: string | null;
  req_live: boolean;
  req_created_at: Date | null;
  req_waiting_since: Date | null;
  req_first_reply_due_at: Date | null;
  req_first_reply_minutes: number | null;
  req_solve_due_at: Date | null;
  req_solve_minutes: number | null;
  req_clock: unknown;
  req_resolved_at: Date | null;
  req_resolution: string | null;
  status_category: string;
};

const clockOf = (row: {
  resolvedAt: Date | null;
  createdAt: Date;
  waitingSince: Date | null;
  firstReplyDueAt: Date | null;
  firstReplyMinutes: number | null;
  solveDueAt: Date | null;
  solveMinutes: number | null;
  clock: unknown;
}) => requestClock({ ...row, clock: row.clock as Clock });

export function markOf(row: MarkColumns): RequestMark | null {
  if (row.req_mark === null || row.req_created_at === null) return null;
  return {
    company: row.req_mark,
    state: portalState({
      category: row.status_category as StatusCategory,
      resolution: row.req_resolution,
      waitingSince: row.req_waiting_since,
    }),
    clock: row.req_live
      ? clockOf({
          resolvedAt: row.req_resolved_at,
          createdAt: row.req_created_at,
          waitingSince: row.req_waiting_since,
          firstReplyDueAt: row.req_first_reply_due_at,
          firstReplyMinutes: row.req_first_reply_minutes,
          solveDueAt: row.req_solve_due_at,
          solveMinutes: row.req_solve_minutes,
          clock: row.req_clock,
        })
      : null,
  };
}

// The names "Who sees it" says at most: past them, "and the rest of <company>".
const SEEN_BY_CAP = 4;

// The issue page's request: who raised it for which company, who hears of it, and its times (its words are the issue's title and description, its files the issue's attachments); the request it follows by its key only when the reader sees that project. Null on a team issue.
export async function issueRequest(
  db: Kysely<DB>,
  access: Access,
  issueId: string,
): Promise<{ request: IssueRequest; mark: RequestMark } | null> {
  const row = await db
    .selectFrom('service_request as req')
    .innerJoin('issue', 'issue.id', 'req.issue_id')
    .innerJoin('status', 'status.id', 'issue.status_id')
    .innerJoin('customer_company as company', 'company.id', 'req.company_id')
    .leftJoin('user as requester', 'requester.id', 'issue.requester_id')
    .leftJoin('issue as earlier', (join) =>
      join.onRef('earlier.id', '=', 'req.follows_issue_id').on('earlier.deleted_at', 'is', null),
    )
    .leftJoin('project as earlier_project', 'earlier_project.id', 'earlier.project_id')
    .leftJoin('service_request as earlier_req', 'earlier_req.issue_id', 'req.follows_issue_id')
    .leftJoin('service_request_kind as kind', 'kind.id', 'req.kind_id')
    .select([
      'req.number',
      'kind.label as kind',
      waitingByName('req').as('waiting_by'),
      'req.created_at',
      'req.waiting_since',
      'req.first_reply_due_at',
      'req.first_replied_at',
      'req.first_reply_minutes',
      'req.solve_due_at',
      'req.solve_minutes',
      'req.clock',
      'issue.resolved_at',
      'issue.resolution',
      'status.category',
      'company.id as company_id',
      'company.name as company_name',
      sql<string>`coalesce(company.short_name, company.name)`.as('company_mark'),
      'requester.id as requester_id',
      'requester.name as requester_name',
      'requester.image as requester_image',
      'earlier_req.number as follows_number',
      sql<string | null>`earlier_project.key || '-' || earlier.number`.as('follows_key'),
      'earlier.title as follows_title',
      // Solved: done without a won't-do resolution (`resolved_at` is set only in done).
      sql<Date | null>`case when earlier.resolution is null then earlier.resolved_at end`.as(
        'follows_solved_at',
      ),
      // The earlier request's key only when the reader may see its project, as a link's other end.
      (eb) => eb('earlier.project_id', 'in', visibleProjectIds(db, access)).as('follows_visible'),
      requestLive.as('live'),
    ])
    .where('req.issue_id', '=', issueId)
    .executeTakeFirst();
  if (!row) return null;
  // `limit` null: everyone (Postgres reads `limit null` as no limit).
  const people = (where: ReturnType<typeof sql<boolean>>, limit: number | null) =>
    sql<{ id: string; name: string; image: string | null }>`
      select u.id, u.name, u.image from "user" u where ${where}
      order by lower(u.name), u.id limit ${limit}`
      .execute(db)
      .then((found) =>
        found.rows.map((person) => ({ ...person, image: httpsImage(person.image) })),
      );
  const [emailed, seenBy, followedBy] = await Promise.all([
    people(
      emailedAbout({
        company_id: row.company_id,
        issue_id: issueId,
        requester_id: row.requester_id,
      }),
      null,
    ),
    // Everyone active at the company reads it in the portal while it is live; a few names, never a count.
    row.live
      ? people(
          sql<boolean>`u.disabled_at is null and exists (select from customer_person p where p.user_id = u.id and p.company_id = ${row.company_id}::uuid)`,
          SEEN_BY_CAP,
        )
      : Promise.resolve([]),
    // The requests that follow it, by number, deleted ones left out; each by its key and title only for a reader of that project.
    db
      .selectFrom('service_request as later_req')
      .innerJoin('issue as later', 'later.id', 'later_req.issue_id')
      .innerJoin('project as later_project', 'later_project.id', 'later.project_id')
      .select([
        'later_req.number',
        sql<string>`later_project.key || '-' || later.number`.as('key'),
        'later.title',
        (eb) => eb('later.project_id', 'in', visibleProjectIds(db, access)).as('visible'),
      ])
      .where('later_req.follows_issue_id', '=', issueId)
      .where('later.deleted_at', 'is', null)
      .orderBy('later_req.number')
      .execute(),
  ]);
  const clock = row.clock as Clock;
  const times = {
    resolvedAt: row.resolved_at,
    createdAt: row.created_at,
    waitingSince: row.waiting_since,
    firstReplyDueAt: row.first_reply_due_at,
    firstReplyMinutes: row.first_reply_minutes,
    solveDueAt: row.solve_due_at,
    solveMinutes: row.solve_minutes,
    clock,
  };
  const shown = row.live ? clockOf(times) : null;
  const state = portalState({
    category: row.category as StatusCategory,
    resolution: row.resolution,
    waitingSince: row.waiting_since,
  });
  const targetMinutes = (due: Date | null) =>
    due === null ? null : workingMinutesBetween(row.created_at, due, clock);
  return {
    mark: { company: row.company_mark, state, clock: shown },
    request: {
      number: row.number,
      kind: row.kind,
      state,
      requester:
        row.requester_id === null
          ? null
          : {
              id: row.requester_id,
              name: row.requester_name ?? '',
              image: httpsImage(row.requester_image),
            },
      company: { id: row.company_id, name: row.company_name, mark: row.company_mark },
      emailed,
      seenBy,
      sentAt: row.created_at.toISOString(),
      follows:
        row.follows_number === null
          ? null
          : row.follows_visible
            ? {
                number: row.follows_number,
                key: row.follows_key,
                title: row.follows_title,
                solvedAt: row.follows_solved_at?.toISOString() ?? null,
              }
            : { number: row.follows_number, key: null, title: null, solvedAt: null },
      followedBy: followedBy.map((later) =>
        later.visible
          ? { number: later.number, key: later.key, title: later.title }
          : { number: later.number, key: null, title: null },
      ),
      clock: shown,
      waitingSince: row.waiting_since?.toISOString() ?? null,
      waitingBy: row.waiting_by,
      firstReplyDueAt: row.first_reply_due_at?.toISOString() ?? null,
      firstRepliedAt: row.first_replied_at?.toISOString() ?? null,
      firstReplyMinutes: row.first_reply_minutes,
      firstReplyTargetMinutes: targetMinutes(row.first_reply_due_at),
      solveDueAt: row.solve_due_at?.toISOString() ?? null,
      solveMinutes: row.solve_minutes,
      solveTargetMinutes: targetMinutes(row.solve_due_at),
      dayMinutes: dayMinutes(clock),
      live: row.live,
      done: row.category === 'done',
      toldAt: null,
      toldWith: null,
      solvedWhen: 'ships',
      fix: [],
    },
  };
}
