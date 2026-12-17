import { join } from 'node:path';
import { type Kysely, sql, type Transaction } from 'kysely';
import { type PortalCaller, refusePortal } from '../access/portal.js';
import { place } from '../attachments/storage.js';
import type { DB } from '../db/db.types.js';
import { validationFailed } from '../http/api-error.js';
import { projectClock } from '../service/project-service.service.js';
import { addWorkingMinutes } from '../service/working-time.js';
import type { Received } from './attachment.service.js';
import { actorColumns, json } from './history-rows.js';
import { rankAfterLast } from './issue.service.js';
import { lockProject } from './sprint-settle.js';

// The issue-table writes of the support portal (Customer Service design, "The portal API"; the write-path rule keeps them here). A customer's text is stored as written and never read for mentions or file links: no `issue_mention` row, no file bound by a link, whatever it holds.

// The customer may still write here, checked in the transaction: their company live (its row locked as `lock` says: `update` takes the per-company counter), they still one of its active people, and the project still one of its own with Customer Service on. Anything else is not found, as the reads answer.
async function stillCustomer(
  trx: Kysely<DB>,
  portal: PortalCaller,
  projectId: string,
  lock: 'update' | 'share',
): Promise<{ personId: string; nextNumber: number }> {
  if (portal.preview || portal.personId === null) throw refusePortal.previewOnly();
  const company = await trx
    .selectFrom('customer_company')
    .select('next_request_number')
    .where('id', '=', portal.companyId)
    .where('archived_at', 'is', null)
    .$if(lock === 'update', (query) => query.forUpdate())
    .$if(lock === 'share', (query) => query.forShare())
    .executeTakeFirst();
  const person = await trx
    .selectFrom('customer_person as p')
    .innerJoin('user as u', 'u.id', 'p.user_id')
    .select('p.user_id')
    .where('p.user_id', '=', portal.personId)
    .where('p.company_id', '=', portal.companyId)
    .where('u.disabled_at', 'is', null)
    .executeTakeFirst();
  const access = await trx
    .selectFrom('customer_company_project as a')
    .innerJoin('project_service as s', 's.project_id', 'a.project_id')
    .innerJoin('project as p', 'p.id', 'a.project_id')
    .select('a.project_id')
    .where('a.company_id', '=', portal.companyId)
    .where('a.project_id', '=', projectId)
    .where('s.enabled', '=', true)
    .where('p.archived_at', 'is', null)
    .executeTakeFirst();
  if (!company || !person || !access) throw refusePortal.notFound();
  return { personId: person.user_id, nextNumber: company.next_request_number };
}

// A new request: the issue (the customer's title and description, which the team cannot edit on a request; the kind's type or the first live standard type when it was retired, the first To do status, medium), its `created` event, and the request's row with the company's next number and due times fixed now from the project's targets in its clock. Every watcher of the project follows it. Under the project lock (the issue number and rank) and the company row's (its request number).
export async function createRequestIssue(
  trx: Transaction<DB>,
  portal: PortalCaller,
  input: {
    project: string;
    kind: string;
    title: string;
    message: string;
    follows?: number | undefined;
  },
): Promise<{ issueId: string; number: number }> {
  if (!portal.projectIds.includes(input.project)) throw refusePortal.notFound();
  const project = await lockProject(trx, input.project);
  if (project.archived_at !== null || project.importing_since !== null)
    throw refusePortal.notFound();
  const { personId, nextNumber } = await stillCustomer(trx, portal, project.id, 'update');
  const kind = await trx
    .selectFrom('service_request_kind as k')
    .leftJoin('issue_type as t', (join) =>
      join.onRef('t.id', '=', 'k.issue_type_id').on('t.retired_at', 'is', null),
    )
    .select(['t.id as type_id'])
    .where('k.id', '=', input.kind)
    .where('k.project_id', '=', project.id)
    .executeTakeFirst();
  const follows =
    input.follows === undefined
      ? null
      : await trx
          .selectFrom('service_request')
          .select('issue_id')
          .where('company_id', '=', portal.companyId)
          .where('number', '=', input.follows)
          .executeTakeFirst();
  const fields: Record<string, string> = {};
  if (!kind) fields.kind = 'unknown';
  if (follows === undefined) fields.follows = 'unknown';
  if (Object.keys(fields).length > 0) throw validationFailed(fields);
  const [fallback, status, service, now] = await Promise.all([
    trx
      .selectFrom('issue_type')
      .select('id')
      .where('project_id', '=', project.id)
      .where('level', '=', 'standard')
      .where('retired_at', 'is', null)
      .orderBy('position')
      .limit(1)
      .executeTakeFirstOrThrow(),
    trx
      .selectFrom('status')
      .select('id')
      .where('project_id', '=', project.id)
      .where('category', '=', 'todo')
      .where('retired_at', 'is', null)
      .orderBy('position')
      .limit(1)
      .executeTakeFirstOrThrow(),
    trx
      .selectFrom('project_service')
      .select(['first_reply_target_minutes', 'solve_target_minutes', 'working_hours', 'time_zone'])
      .where('project_id', '=', project.id)
      .executeTakeFirstOrThrow(),
    sql<{ now: Date }>`select now() as now`.execute(trx).then(({ rows }) => rows[0]!.now),
  ]);
  const { number } = await trx
    .updateTable('project')
    .set((eb) => ({ next_issue_number: eb('next_issue_number', '+', 1) }))
    .where('id', '=', project.id)
    .returning(sql<number>`next_issue_number - 1`.as('number'))
    .executeTakeFirstOrThrow();
  const { id: issueId } = await trx
    .insertInto('issue')
    .values({
      project_id: project.id,
      number,
      type_id: kind?.type_id ?? fallback.id,
      status_id: status.id,
      title: input.title,
      description: input.message,
      reporter_id: personId,
      requester_id: personId,
      customer_company_id: portal.companyId,
      priority: 'medium',
      rank: await rankAfterLast(trx, project.id),
      created_via: 'portal',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await trx
    .insertInto('issue_event')
    .values({
      ...actorColumns(portal.caller),
      issue_id: issueId,
      project_id: project.id,
      kind: 'created',
    })
    .execute();
  await trx
    .updateTable('customer_company')
    .set({ next_request_number: nextNumber + 1 })
    .where('id', '=', portal.companyId)
    .execute();
  const clock = await projectClock(trx, service);
  const due = (minutes: number | null) =>
    minutes === null ? null : addWorkingMinutes(now, minutes, clock);
  await trx
    .insertInto('service_request')
    .values({
      issue_id: issueId,
      company_id: portal.companyId,
      number: nextNumber,
      kind_id: input.kind,
      waiting_since: now,
      first_reply_due_at: due(service.first_reply_target_minutes),
      solve_due_at: due(service.solve_target_minutes),
      clock: clock === null ? null : JSON.stringify(clock),
      follows_issue_id: follows?.issue_id ?? null,
    })
    .execute();
  // Who hears about requests follows each one as it arrives (design, "Finding requests").
  await sql`
    insert into issue_follow (user_id, issue_id, state, changed_at)
    select w.user_id, ${issueId}::uuid, 'follow', now()
    from project_service_watcher w
    join "user" u on u.id = w.user_id and u.disabled_at is null
    where w.project_id = ${project.id}::uuid
    on conflict (user_id, issue_id) do nothing`.execute(trx);
  return { issueId, number: nextNumber };
}

// A customer's message on their request: a public comment by them and its `commented` event, nothing read from its text.
export async function addCustomerComment(
  trx: Transaction<DB>,
  portal: PortalCaller,
  request: { issueId: string; projectId: string },
  text: string,
): Promise<string> {
  const { personId } = await stillCustomer(trx, portal, request.projectId, 'share');
  const { id } = await trx
    .insertInto('issue_comment')
    .values({
      issue_id: request.issueId,
      project_id: request.projectId,
      author_id: personId,
      body: text,
      visibility: 'public',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await trx
    .insertInto('issue_event')
    .values({
      ...actorColumns(portal.caller),
      issue_id: request.issueId,
      project_id: request.projectId,
      kind: 'commented',
      comment_id: id,
    })
    .execute();
  return id;
}

// A file the customer side sent, stored as any upload is, marked as the customer's, with the message it goes with (a public comment of the customer side on this request) or none (the request itself: one of the issue's attachments, in the strip's group of the customer's files), and its `attachment_added` event. Its bytes are placed before the commit; the caller removes them if the commit fails.
export async function addCustomerFile(
  trx: Transaction<DB>,
  portal: PortalCaller,
  request: { issueId: string; projectId: string },
  file: Received & { name: string; message: string | undefined; dir: string },
): Promise<{ id: string; path: string }> {
  const { personId } = await stillCustomer(trx, portal, request.projectId, 'share');
  if (file.message !== undefined) {
    const message = await trx
      .selectFrom('issue_comment as c')
      .innerJoin('customer_person as p', 'p.user_id', 'c.author_id')
      .select('c.id')
      .where('c.id', '=', file.message)
      .where('c.issue_id', '=', request.issueId)
      .where('c.visibility', '=', 'public')
      .where('c.deleted_at', 'is', null)
      .where('p.company_id', '=', portal.companyId)
      .executeTakeFirst();
    if (!message) throw validationFailed({ message: 'unknown' });
  }
  const { id } = await trx
    .insertInto('attachment')
    .values({
      issue_id: request.issueId,
      project_id: request.projectId,
      comment_id: file.message ?? null,
      uploader_id: personId,
      name: file.name,
      kind: file.kind,
      size: String(file.size),
      sha256: file.sha256,
      thumb: file.image,
      width: file.pixels?.width ?? null,
      height: file.pixels?.height ?? null,
      from_customer: true,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await trx
    .insertInto('issue_event')
    .values({
      ...actorColumns(portal.caller),
      issue_id: request.issueId,
      project_id: request.projectId,
      kind: 'attachment_added',
      new_value: json(id),
      new_display: file.name,
    })
    .execute();
  const path = join(file.dir, id);
  await place(file.tmp, path, file.image);
  return { id, path };
}

// A request the team may still reply to: Customer Service on in its project, its company live and still with access.
export async function isLiveRequest(trx: Kysely<DB>, issueId: string): Promise<boolean> {
  const found = await trx
    .selectFrom('service_request as r')
    .innerJoin('issue as i', 'i.id', 'r.issue_id')
    .innerJoin('project_service as s', 's.project_id', 'i.project_id')
    .innerJoin('customer_company as c', 'c.id', 'r.company_id')
    .innerJoin('customer_company_project as a', (join) =>
      join.onRef('a.company_id', '=', 'r.company_id').onRef('a.project_id', '=', 'i.project_id'),
    )
    .select('r.issue_id')
    .where('r.issue_id', '=', issueId)
    .where('s.enabled', '=', true)
    .where('c.archived_at', 'is', null)
    .executeTakeFirst();
  return found !== undefined;
}
