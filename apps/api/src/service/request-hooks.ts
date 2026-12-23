import { type Kysely, type RawBuilder, sql } from 'kysely';
import type { Caller } from '../access/caller.js';
import { fixOf } from '../code/release-scope.js';
import type { DB } from '../db/db.types.js';
import { writeToldEvent } from '../issues/request-events.js';
import { orgZone } from '../issues/sprint-settle.js';
import { repliedMail, solvedMail } from '../mail/mail-texts.js';
import { mailSite, queueMail } from '../mail/outbox.js';
import type { Clock } from './working-time.js';
import { workingMinutesBetween, writeUntil } from './working-time.js';

// What a request's row does when its conversation moves (Customer Service design, "Keeping requests in sight", "Email"), each in the transaction of what moved it, so its mail stands or falls with it.

// A customer's message: the request waits for the team again, since its oldest unanswered message; one written after Done starts the wait anew, as a wait from before Done was answered by the Done (solved-when-shipped design, settled 1).
export async function afterCustomerMessage(trx: Kysely<DB>, issueId: string): Promise<void> {
  await sql`
    update service_request r
    set waiting_since = case when r.waiting_since is null or r.waiting_since < i.resolved_at
      then now() else r.waiting_since end
    from issue i
    where i.id = r.issue_id and r.issue_id = ${issueId}::uuid`.execute(trx);
}

type Live = {
  issue_id: string;
  company_id: string;
  number: number;
  title: string;
  created_at: Date;
  clock: Clock;
  first_reply_minutes: number | null;
  resolution: string | null;
  requester_id: string | null;
  now: Date;
};

// The live requests among these issues (Customer Service on in their project, their company live and still with access), locked, with the database's now.
async function liveRequests(trx: Kysely<DB>, issueIds: readonly string[]): Promise<Live[]> {
  if (issueIds.length === 0) return [];
  const { rows } = await sql<Live>`
    select r.issue_id, r.company_id, r.number, i.title, r.created_at, r.clock, r.first_reply_minutes,
      i.resolution, i.requester_id, now() as now
    from service_request r
    join issue i on i.id = r.issue_id
    join project_service s on s.project_id = i.project_id and s.enabled
    join customer_company c on c.id = r.company_id and c.archived_at is null
    join customer_company_project a on a.company_id = r.company_id and a.project_id = i.project_id
    where r.issue_id = any(${[...issueIds]}::uuid[])
    for no key update of r`.execute(trx);
  return rows;
}

// Who hears about a request, over a `user` aliased `u`: its requester and each person of its company who wrote on it, while they are still active people of that company; nobody on an install that cannot send mail (`send` queues none), so no screen names someone a mail will never reach (CS D3 review). The issue page's "… get it by email", the release page and the Ship dialog read the same rule.
export const emailedAbout = (request: {
  company_id: string;
  issue_id: string;
  requester_id: string | null;
}) =>
  mailSite.ready
    ? sql<boolean>`u.disabled_at is null
  and exists (select from customer_person p where p.user_id = u.id and p.company_id = ${request.company_id}::uuid)
  and (u.id = ${request.requester_id}::uuid or exists (
    select 1 from issue_comment c
    where c.issue_id = ${request.issue_id}::uuid and c.author_id = u.id
      and c.visibility = 'public' and c.deleted_at is null))`
    : sql<boolean>`false`;

// Whether a request's customer was told it is finished for its current Done (solved-when-shipped design, "Told, stored once"), over a `service_request` and its `issue`: a reopen and a new Done gives a newer `resolved_at`, so nothing clears the stamp; an Undo or a restore brings the earlier time back, and "told" with it. False while the issue is not done (no `resolved_at`, M3's invariant).
export const requestTold = (req = 'req', issue = 'issue'): RawBuilder<boolean> =>
  sql<boolean>`coalesce(${sql.ref(`${req}.told_at`)} >= ${sql.ref(`${issue}.resolved_at`)}, false)`;

type Addressed = {
  issue_id: string;
  company_id: string;
  requester_id: string | null;
  number: number;
};

// One row each, so nobody sees another's address.
async function recipients(
  trx: Kysely<DB>,
  request: Addressed,
): Promise<{ email: string; name: string }[]> {
  const { rows } = await sql<{ email: string; name: string }>`
    select u.email, u.name from "user" u where ${emailedAbout(request)}
    order by u.email`.execute(trx);
  return rows;
}

// Queues the mail to each of the request's people; answers their names, none when the install cannot send mail.
async function send(
  trx: Kysely<DB>,
  request: Addressed,
  kind: 'replied' | 'solved',
  text: (m: { org: string; link: string }) => ReturnType<typeof repliedMail>,
): Promise<string[]> {
  // An install that cannot send mail queues none: it would go out stale once mail is set up.
  if (!mailSite.ready) return [];
  const { name: org } = await trx
    .selectFrom('organisation')
    .select('name')
    .executeTakeFirstOrThrow();
  const mail = text({
    org,
    link: new URL(`/support/requests/${request.number}`, mailSite.baseUrl).toString(),
  });
  const people = await recipients(trx, request);
  for (const { email } of people)
    await queueMail(trx, { ...mail, to: email, kind, issueId: request.issue_id });
  return people.map((person) => person.name);
}

const minutes = (request: Live) =>
  workingMinutesBetween(request.created_at, request.now, request.clock);

// The team replied to the customer: the request no longer waits, its first reply counted once in the request's own clock, and the people of the company on it told, with the reply.
export async function afterTeamReply(
  trx: Kysely<DB>,
  issueId: string,
  reply: { by: string; body: string },
): Promise<void> {
  const [request] = await liveRequests(trx, [issueId]);
  if (!request) return;
  await trx
    .updateTable('service_request')
    .set({
      waiting_since: null,
      first_replied_at: sql<Date>`coalesce(first_replied_at, now())`,
      first_reply_minutes: request.first_reply_minutes ?? minutes(request),
    })
    .where('issue_id', '=', issueId)
    .execute();
  await send(trx, request, 'replied', ({ org, link }) =>
    repliedMail({
      org,
      number: request.number,
      title: request.title,
      by: reply.by,
      // The Markdown as written: the mail draws it, a picture as its words (`mail-markdown.ts`).
      reply: reply.body,
      link,
    }),
  );
}

// These issues left the done category (a move, a board drop, a code rule, an Undo, a retired status): a request whose newest "Nothing to answer" still stands gets back the wait it cleared, so a reopen never reads "The team replied" when nobody replied (solved-when-shipped review d4, I1). It stands while it is not an Undo and no public message came on the request since: the Undo's own rule, less the move being made.
export async function afterLeftDone(trx: Kysely<DB>, issueIds: readonly string[]): Promise<void> {
  if (issueIds.length === 0) return;
  await sql`
    with mark as (
      select distinct on (e.issue_id) e.issue_id, e.old_value #>> '{}' as at, e.occurred_at,
        coalesce((e.meta ->> 'undo')::boolean, false) as undone
      from issue_event e
      where e.issue_id = any(${[...issueIds]}::uuid[]) and e.kind = 'request_settled'
      order by e.issue_id, e.occurred_at desc, e.id desc
    )
    update service_request r set waiting_since = mark.at::timestamptz
    from mark
    where r.issue_id = mark.issue_id and r.waiting_since is null and not mark.undone
      and not exists (
        select from issue_event l join issue_comment c on c.id = l.comment_id
        where l.issue_id = mark.issue_id and l.occurred_at > mark.occurred_at
          and l.kind = 'commented' and c.visibility = 'public'
      )`.execute(trx);
}

// These issues entered the done category from outside it (a move, a board drop, a code rule, an Undo, a retired status): each live request among them is solved for the team, its solve counted once and its first reply stopped if still running; its customer is told unless its fix is on its way (`tellRequests`). Leaving done tells nothing (`afterLeftDone`); entering again tells again.
export async function afterEnteredDone(
  trx: Kysely<DB>,
  issueIds: readonly string[],
): Promise<void> {
  for (const request of await liveRequests(trx, issueIds)) {
    const took = minutes(request);
    await trx
      .updateTable('service_request')
      .set({
        solved_at: sql<Date>`coalesce(solved_at, now())`,
        solve_minutes: sql<number>`coalesce(solve_minutes, ${took}::int)`,
        first_reply_minutes: sql<number>`coalesce(first_reply_minutes, ${took}::int)`,
      })
      .where('issue_id', '=', request.issue_id)
      .execute();
  }
  await tellRequests(trx, issueIds, null, null);
}

type Untold = Addressed & {
  project_id: string;
  // The request's project's time zone (the organisation's when it has none), and the database's now: the tell's own time.
  zone: string;
  now: Date;
  company: string;
  title: string;
  resolution: string | null;
  solved_when: string;
  live: boolean;
  hold_ended_at: Date | null;
  // Whether it would be told now: closed, its project tells at Done, or no issue of its fix is on its way.
  tell: boolean;
};

// The requests among these not told for their current Done, in the done category, not deleted, in a project not archived, locked as `liveRequests` locks (the pass skips those another holds), each with whether it would be told now. Not from `liveRequests`: a request that is not live is stamped all the same, with no mail.
export async function untoldRequests(
  trx: Kysely<DB>,
  issueIds: readonly string[] | null,
  skipLocked = false,
): Promise<Untold[]> {
  if (issueIds?.length === 0) return [];
  const { rows } = await sql<Omit<Untold, 'tell'>>`
    select r.issue_id, i.project_id, r.company_id, c.name as company, r.number, i.title, i.resolution,
      i.requester_id, coalesce(ps.solved_when, 'ships') as solved_when, r.hold_ended_at,
      ${requestZone} as zone, now() as now,
      (coalesce(ps.enabled, false) and c.archived_at is null and exists (
        select from customer_company_project a where a.company_id = r.company_id and a.project_id = i.project_id)) as live
    from service_request r
    join issue i on i.id = r.issue_id and i.deleted_at is null
    join status s on s.id = i.status_id and s.category = 'done'
    join project p on p.id = i.project_id and p.archived_at is null
    join customer_company c on c.id = r.company_id
    left join project_service ps on ps.project_id = i.project_id
    where not ${requestTold('r', 'i')}
      ${issueIds === null ? sql`` : sql`and r.issue_id = any(${[...issueIds]}::uuid[])`}
    order by r.issue_id
    for no key update of r ${skipLocked ? sql`skip locked` : sql``}`.execute(trx);
  const fixes = await fixOf(
    trx,
    rows
      .filter((row) => row.resolution === null && row.solved_when === 'ships')
      .map((row) => row.issue_id),
  );
  return rows.map((row) => ({
    ...row,
    tell:
      row.resolution !== null ||
      row.solved_when === 'done' ||
      !(fixes.get(row.issue_id) ?? []).some((issue) => issue.state === 'on_its_way'),
  }));
}

// The zone a request's days are said in (its last day to answer, `writeUntil`), over its `project_service` aliased `ps`, left joined: the project's, else the organisation's, else UTC. Read by one request at a time.
export const requestZone = sql<string>`coalesce(ps.time_zone, ${orgZone})`;

// The last day the customer can answer, as a mail says it ("Thu 31 Dec"): the day the portal and the team's reads name.
function lastDay(toldAt: Date, zone: string): string {
  return new Date(`${writeUntil(toldAt, toldAt, zone)}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

// Who a telling reached, for the ship that told it.
export type Told = {
  issueId: string;
  number: number;
  company: string;
  people: string[];
  closed: boolean;
};

// Tells the customers of these requests that their request is finished (solved-when-shipped design, "Telling"), for each in the done category and not told for its current Done whose project is not archived: when it is closed, its project says "When it is Done", or its fix has shipped. Stamps `told_at` (the database's now, so a tell in the Done's own transaction equals its `resolved_at`) with the release whose ship told it, writes the history row, and while the request is live queues the "solved" or "closed" mail. Idempotent. Called at Done (both sites), at a ship (both kinds, with the release), and by the minute pass; nowhere else.
export async function tellRequests(
  trx: Kysely<DB>,
  issueIds: readonly string[],
  release: { id: string; name: string } | null,
  by: Caller | null,
): Promise<Told[]> {
  const told: Told[] = [];
  for (const request of await untoldRequests(trx, issueIds)) {
    if (!request.tell) continue;
    const closed = request.resolution !== null;
    await trx
      .updateTable('service_request')
      .set({
        told_at: sql<Date>`now()`,
        told_release_id: release?.id ?? null,
        hold_ended_at: null,
      })
      .where('issue_id', '=', request.issue_id)
      .execute();
    const people = request.live
      ? await send(trx, request, 'solved', ({ org, link }) =>
          solvedMail({
            org,
            number: request.number,
            title: request.title,
            closed,
            update: release !== null,
            until: lastDay(request.now, request.zone),
            link,
          }),
        )
      : [];
    await writeToldEvent(trx, {
      issueId: request.issue_id,
      projectId: request.project_id,
      release,
      people,
      closed,
      by,
    });
    told.push({
      issueId: request.issue_id,
      number: request.number,
      company: request.company,
      people,
      closed,
    });
  }
  return told;
}
