import type {
  FixRelease,
  IssueRequest,
  RequestMark,
  SolvedWhen,
  StatusCategory,
} from '@wilco/contracts';
import { type Kysely, type RawBuilder, sql, type SqlBool } from 'kysely';
import type { Access } from '../access/access.js';
import { visibleProjectIds } from '../access/visible-projects.js';
import { type FixIssue, fixOf } from '../code/release-scope.js';
import type { DB } from '../db/db.types.js';
import { httpsImage } from '../people/https-image.js';
import { portalState, requestClock } from './request-clock.js';
import { emailedAbout, requestTold, requestZone } from './request-hooks.js';
import { type Clock, dayMinutes, workingMinutesBetween, writeUntil } from './working-time.js';

// A request as the team's reads show it (Customer Service design, "Keeping requests in sight"). The clock is computed here from the row's columns, never in SQL.

// Whether a request is live, in SQL over a row aliased `req` joined to its `issue`: Customer Service on in its project, its company live and still with access.
export const requestLive = sql<boolean>`(req.issue_id is not null and exists (
  select from project_service ps
  join customer_company cc2 on cc2.id = req.company_id and cc2.archived_at is null
  join customer_company_project ca on ca.company_id = req.company_id and ca.project_id = ps.project_id
  where ps.project_id = issue.project_id and ps.enabled))`;

// Whose message a request waits on, over a `service_request` aliased `request`: its requester while the wait is the request itself (another customer who writes before the first reply does not take it over: CS D1 review), else the author of its oldest customer message since `waiting_since` (public, not deleted; its time is its `commented` event's); null while it does not wait, or when neither is left (the message deleted). A customer who left the company keeps their name.
export function waitingByName(request: string): RawBuilder<string | null> {
  const r = (column: string) => sql.ref(`${request}.${column}`);
  return sql<string | null>`(case when ${r('waiting_since')} is null then null else coalesce(
    (select u.name from issue i join "user" u on u.id = i.requester_id
      where i.id = ${r('issue_id')} and ${r('waiting_since')} <= ${r('created_at')}),
    (select u.name from issue_comment c
      join "user" u on u.id = c.author_id and u.kind = 'customer'
      join issue_event e on e.comment_id = c.id and e.kind = 'commented'
      where c.issue_id = ${r('issue_id')} and c.visibility = 'public' and c.deleted_at is null
        and e.occurred_at >= ${r('waiting_since')}
      order by e.occurred_at, c.id limit 1)) end)`;
}

// Whether the customer waits on the team after Done (solved-when-shipped design, settled 1), over a `service_request` and its `issue`: the request waits and a public customer message came after its current Done. A wait from before Done is answered by the Done; an Undo of a mistaken Done keeps it. The portal's state, the queue and the portal's writes read this one condition.
export const wroteAfterDone = (req = 'req', issue = 'issue'): RawBuilder<boolean> => {
  const r = (column: string) => sql.ref(`${req}.${column}`);
  return sql<boolean>`(${r('waiting_since')} is not null and exists (
    select from issue_comment c
    join "user" u on u.id = c.author_id and u.kind = 'customer'
    join issue_event e on e.comment_id = c.id and e.kind = 'commented'
    where c.issue_id = ${r('issue_id')} and c.visibility = 'public' and c.deleted_at is null
      and e.occurred_at > ${sql.ref(`${issue}.resolved_at`)}))`;
};

// What a done request's customer wrote after (solved-when-shipped design, "The queue"), by their newest public message after its current Done (`wroteAt`): after the tell of that Done, solved or closed by its resolution, else while its fix was on its way; null while nothing of theirs waits after Done. The queue's note, the request page and MCP read this one rule (review d4, minor 5).
export function wroteAfterOf(row: {
  wroteAfterDone: boolean;
  told: boolean;
  toldAt: Date | null;
  resolution: string | null;
  wroteAt: Date | null;
}): IssueRequest['after'] {
  if (!row.wroteAfterDone || row.wroteAt === null) return null;
  if (!row.told || row.toldAt === null || row.wroteAt < row.toldAt) return 'fixed';
  return row.resolution === null ? 'solved' : 'closed';
}

// The time of the newest public customer message on a request after its issue's current Done, over a `service_request` and its `issue`; null when there is none.
export const wroteAtAfterDone = (req = 'req', issue = 'issue'): RawBuilder<Date | null> =>
  sql<Date | null>`(select e.occurred_at from issue_comment c
    join "user" u on u.id = c.author_id and u.kind = 'customer'
    join issue_event e on e.comment_id = c.id and e.kind = 'commented'
    where c.issue_id = ${sql.ref(`${req}.issue_id`)} and c.visibility = 'public' and c.deleted_at is null
      and e.occurred_at > ${sql.ref(`${issue}.resolved_at`)}
    order by e.occurred_at desc, e.id desc limit 1)`;

// A week to answer (solved-when-shipped design, decision 3): a request its customer was told is finished for its current Done takes their messages until the end of the seventh day after the tell in its zone (`writeUntil`); that last day while it has not ended, else null. The portal's answers, its writes and the issue page read this one rule.
// ponytail: the day is worked out from `told_at` and the zone as it is now, never stored, so a change of the project's or the organisation's zone during a request's last week moves its last day by up to one day from what the mail named (review cs1 B1, accepted). Store the day at the tell (`service_request.write_until`) if that ever matters.
export function writeUntilOf(
  toldAt: Date | null,
  told: boolean,
  now: Date,
  zone: string,
): string | null {
  return told && toldAt !== null ? writeUntil(toldAt, now, zone) : null;
}

// The projects among `ids` the reader may read.
export async function readableAmong(
  db: Kysely<DB>,
  access: Access,
  ids: readonly string[],
): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db
    .selectFrom('project')
    .select('id')
    .where(sql<SqlBool>`id = any(${[...new Set(ids)]}::uuid[])`)
    .where('id', 'in', visibleProjectIds(db, access))
    .execute();
  return new Set(rows.map((row) => row.id));
}

// A release holding a request's fix as the reader reads it: by name and target, with its project's name when it is not the request's own; only `hidden` when the reader cannot read its project (settled 4).
export const fixReleaseOf = (
  release: NonNullable<FixIssue['release']>,
  ownProjectId: string,
  readable: ReadonlySet<string>,
): FixRelease =>
  readable.has(release.projectId)
    ? {
        name: release.name,
        target: release.target,
        project: release.projectId === ownProjectId ? null : release.projectName,
      }
    : { hidden: true };

// The issues of a request's fix on their way, as the reader reads them: an issue of a project the reader cannot read is one `hidden` entry, however many there are.
export function fixWords(
  fix: readonly FixIssue[],
  ownProjectId: string,
  readable: ReadonlySet<string>,
): IssueRequest['fix'] {
  const onWay = fix.filter((issue) => issue.state === 'on_its_way');
  const shown = onWay
    .filter((issue) => readable.has(issue.projectId))
    .map((issue) => ({
      key: issue.key,
      self: issue.self,
      release: issue.release && fixReleaseOf(issue.release, ownProjectId, readable),
      environment: issue.environment,
      reopened: issue.reopened,
    }));
  return onWay.some((issue) => !readable.has(issue.projectId))
    ? [...shown, { hidden: true as const }]
    : shown;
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
  req_told: boolean;
  req_wrote_after_done: boolean;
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
      told: row.req_told,
      wroteAfterDone: row.req_wrote_after_done,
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
    .leftJoin('project_service as ps', 'ps.project_id', 'issue.project_id')
    .leftJoin('code_release as told_release', 'told_release.id', 'req.told_release_id')
    .leftJoin('project as told_project', 'told_project.id', 'told_release.project_id')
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
      'issue.project_id',
      'status.category',
      'req.told_at',
      requestTold('req', 'issue').as('told'),
      // Who got the email at its last tell, as the told row says it (CS D2 review, minor 1).
      sql<
        string[] | null
      >`(select array(select jsonb_array_elements_text(e.meta -> 'people')) from issue_event e
        where e.issue_id = req.issue_id and e.kind = 'request_told' order by e.occurred_at desc, e.id desc limit 1)`.as(
        'told_people',
      ),
      wroteAfterDone('req', 'issue').as('wrote_after_done'),
      wroteAtAfterDone('req', 'issue').as('wrote_at'),
      sql<SolvedWhen>`coalesce(ps.solved_when, 'ships')`.as('solved_when'),
      'told_release.name as told_release_name',
      sql<string | null>`told_release.target_date::text`.as('told_release_target'),
      'told_release.project_id as told_release_project_id',
      'told_project.name as told_release_project_name',
      'company.id as company_id',
      'company.name as company_name',
      sql<string>`coalesce(company.short_name, company.name)`.as('company_mark'),
      'requester.id as requester_id',
      'requester.name as requester_name',
      'requester.image as requester_image',
      'earlier_req.number as follows_number',
      sql<string | null>`earlier_project.key || '-' || earlier.number`.as('follows_key'),
      'earlier.title as follows_title',
      // Solved: its customer told for its current Done, without a won't-do resolution.
      sql<Date | null>`case when earlier.resolution is null and ${requestTold('earlier_req', 'earlier')} then earlier_req.told_at end`.as(
        'follows_solved_at',
      ),
      // The earlier request's key only when the reader may see its project, as a link's other end.
      (eb) => eb('earlier.project_id', 'in', visibleProjectIds(db, access)).as('follows_visible'),
      requestLive.as('live'),
      sql<Date>`now()`.as('now'),
      requestZone.as('zone'),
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
    told: row.told,
    wroteAfterDone: row.wrote_after_done,
  });
  // Its fix as if it were Done (the Move panel's question), and the release whose ship told it, each named only to a reader of its project.
  const fix = (await fixOf(db, [issueId], true)).get(issueId) ?? [];
  const readable = await readableAmong(db, access, [
    ...fix.flatMap((issue) => [
      issue.projectId,
      ...(issue.release ? [issue.release.projectId] : []),
    ]),
    ...(row.told_release_project_id ? [row.told_release_project_id] : []),
  ]);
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
      toldAt: row.told ? (row.told_at?.toISOString() ?? null) : null,
      toldTo: row.told ? (row.told_people ?? []) : [],
      toldWith:
        row.told && row.told_release_name !== null && row.told_release_project_id !== null
          ? fixReleaseOf(
              {
                id: '',
                name: row.told_release_name,
                target: row.told_release_target,
                projectId: row.told_release_project_id,
                projectName: row.told_release_project_name ?? '',
              },
              row.project_id,
              readable,
            )
          : null,
      solvedWhen: row.solved_when,
      fix: fixWords(fix, row.project_id, readable),
      writeUntil: writeUntilOf(row.told_at, row.told, row.now, row.zone),
      after: wroteAfterOf({
        wroteAfterDone: row.wrote_after_done,
        told: row.told,
        toldAt: row.told_at,
        resolution: row.resolution,
        wroteAt: row.wrote_at,
      }),
    },
  };
}
