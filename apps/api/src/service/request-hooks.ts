import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';
import { repliedMail, solvedMail } from '../mail/mail-texts.js';
import { mailSite, queueMail } from '../mail/outbox.js';
import type { Clock } from './working-time.js';
import { workingMinutesBetween } from './working-time.js';

// What a request's row does when its conversation moves (Customer Service design, "Keeping requests in sight", "Email"), each in the transaction of what moved it, so its mail stands or falls with it.

// A customer's message: the request waits for the team again, since its oldest unanswered message.
export async function afterCustomerMessage(trx: Kysely<DB>, issueId: string): Promise<void> {
  await trx
    .updateTable('service_request')
    .set({ waiting_since: sql<Date>`coalesce(waiting_since, now())` })
    .where('issue_id', '=', issueId)
    .execute();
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

// Who hears about a request, over a `user` aliased `u`: its requester and each person of its company who wrote on it, while they are still active people of that company. The issue page's "… get it by email" reads the same rule.
export const emailedAbout = (request: {
  company_id: string;
  issue_id: string;
  requester_id: string | null;
}) => sql<boolean>`u.disabled_at is null
  and exists (select from customer_person p where p.user_id = u.id and p.company_id = ${request.company_id}::uuid)
  and (u.id = ${request.requester_id}::uuid or exists (
    select 1 from issue_comment c
    where c.issue_id = ${request.issue_id}::uuid and c.author_id = u.id
      and c.visibility = 'public' and c.deleted_at is null))`;

// One row each, so nobody sees another's address.
async function recipients(trx: Kysely<DB>, request: Live): Promise<string[]> {
  const { rows } = await sql<{ email: string }>`
    select u.email from "user" u where ${emailedAbout(request)}
    order by u.email`.execute(trx);
  return rows.map((row) => row.email);
}

async function send(
  trx: Kysely<DB>,
  request: Live,
  kind: 'replied' | 'solved',
  text: (m: { org: string; link: string }) => ReturnType<typeof repliedMail>,
): Promise<void> {
  // An install that cannot send mail queues none: it would go out stale once mail is set up.
  if (!mailSite.ready) return;
  const { name: org } = await trx
    .selectFrom('organisation')
    .select('name')
    .executeTakeFirstOrThrow();
  const mail = text({
    org,
    link: new URL(`/support/requests/${request.number}`, mailSite.baseUrl).toString(),
  });
  for (const to of await recipients(trx, request))
    await queueMail(trx, { ...mail, to, kind, issueId: request.issue_id });
}

const minutes = (request: Live) =>
  workingMinutesBetween(request.created_at, request.now, request.clock);

// A picture in a reply reaches the mail as its alt text; the rest is the Markdown as written.
const mailText = (body: string) => body.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');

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
      reply: mailText(reply.body),
      link,
    }),
  );
}

// These issues entered the done category from outside it (a move, a board drop, a code rule, an Undo, a retired status): each live request among them is solved, its solve counted once, its first reply stopped if still running, and its people told, naming nobody and quoting nothing. Leaving done changes nothing; entering again tells again.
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
    await send(trx, request, 'solved', ({ org, link }) =>
      solvedMail({
        org,
        number: request.number,
        title: request.title,
        closed: request.resolution !== null,
        link,
      }),
    );
  }
}
