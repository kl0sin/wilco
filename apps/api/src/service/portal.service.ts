import type { IncomingHttpHeaders } from 'node:http';
import type { Readable } from 'node:stream';
import { Inject, Injectable } from '@nestjs/common';
import type {
  CreatePortalRequest,
  AttachmentKind,
  PortalMessage,
  PortalUploadQuery,
  PortalFile,
  PortalMe,
  PortalProject,
  PortalRequest,
  PortalRequestList,
} from '@wilco/contracts';
import { type Kysely, sql, type SqlBool } from 'kysely';
import * as z from 'zod';
import { type PortalCaller, refusePortal } from '../access/portal.js';
import { removeAll } from '../attachments/storage.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import { apiError } from '../http/api-error.js';
import { receiveUpload } from '../issues/attachment.service.js';
import { mailSite } from '../mail/outbox.js';
import { addCustomerComment, addCustomerFile, createRequestIssue } from '../issues/requests.js';
import { afterCustomerMessage, requestTold, requestZone } from './request-hooks.js';
import { writeUntilOf, wroteAfterDone } from './request-reads.js';
import type { DB } from '../db/db.types.js';
import { decodeCursor, encodeCursor } from '../http/cursor.js';
import { httpsImage } from '../people/https-image.js';
import {
  replyText,
  toPortalCompany,
  toPortalFile,
  toPortalMessage,
  toPortalProject,
  toPortalRequest,
  toPortalRow,
} from './portal-mappers.js';

const PAGE = 50;
const listCursor = z.tuple([z.iso.datetime(), z.number().int().positive()]);

// A request of the caller's company that the portal may show now: its issue live and in a project of `portal.projectIds` (its company's, with Customer Service on). Anything else (another company's, deleted, moved out, its project switched off or its access taken) is not found, the same answer as a number that never was.
export async function liveRequest(
  db: Kysely<DB>,
  portal: PortalCaller,
  number: number,
  lock = false,
) {
  if (portal.projectIds.length === 0) return undefined;
  return (
    db
      .selectFrom('service_request as r')
      .innerJoin('issue as i', 'i.id', 'r.issue_id')
      .innerJoin('status as s', 's.id', 'i.status_id')
      .innerJoin('project as p', 'p.id', 'i.project_id')
      .leftJoin('project_service as ps', 'ps.project_id', 'p.id')
      .innerJoin('user as u', 'u.id', 'i.requester_id')
      // The kind the customer chose (0042), null once the product dropped it.
      .leftJoin('service_request_kind as k', 'k.id', 'r.kind_id')
      .leftJoin('service_request as earlier', 'earlier.issue_id', 'r.follows_issue_id')
      .select([
        'r.issue_id',
        'r.number',
        'i.title',
        'i.description',
        'r.created_at',
        'r.waiting_since',
        'i.project_id',
        'i.resolution',
        'i.resolved_at',
        'i.requester_id',
        's.category',
        'r.told_at',
        'r.told_release_id',
        requestTold('r', 'i').as('told'),
        wroteAfterDone('r', 'i').as('wrote_after_done'),
        sql<Date>`now()`.as('now'),
        requestZone.as('zone'),
        'u.name as raised_by',
        'u.image as raised_by_image',
        sql<string>`coalesce(ps.public_name, p.name)`.as('project_name'),
        'k.label as kind',
        'earlier.number as follows',
      ])
      .where('r.company_id', '=', portal.companyId)
      .where('r.number', '=', number)
      .where('i.deleted_at', 'is', null)
      .where(sql<SqlBool>`i.project_id = any(${[...portal.projectIds]}::uuid[])`)
      // A write holds the issue as an issue command does, so a move into done waits for it or is seen by it.
      .$if(lock, (query) => query.forNoKeyUpdate('i'))
      .executeTakeFirst()
  );
}
export type LiveRequest = NonNullable<Awaited<ReturnType<typeof liveRequest>>>;

// A request the customer may still write on (a reply or a file): theirs, and open, or Done while its fix is on its way and its customer not told, or told within its week (solved-when-shipped design, "The portal", decision 3); decided by the stamps, never the state word. Otherwise "Raise a new request".
async function openRequest(
  db: Kysely<DB>,
  portal: PortalCaller,
  number: number,
  lock = false,
): Promise<LiveRequest> {
  const request = await liveRequest(db, portal, number, lock);
  if (!request) throw refusePortal.notFound();
  if (
    request.category === 'done' &&
    request.told &&
    writeUntilOf(request.told_at, request.told, request.now, request.zone) === null
  )
    throw apiError(409, 'request_solved', 'This request is finished. Raise a new request.');
  return request;
}

// The support portal's reads (Customer Service design, "The portal API"): scoped by the caller's company and `portal.projectIds`, answered through the portal's own mappers. The request's words are the issue's title and description, which the customer wrote and the team cannot edit on a request; nothing of its status names, fields, labels or history is read; the conversation is the public comments.
@Injectable()
export class PortalService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  get maxBytes(): number {
    return this.config.attachments.maxBytes;
  }
  get dir(): string {
    return this.config.attachments.dir;
  }

  // A new request, answered as the portal reads it.
  async create(portal: PortalCaller, body: CreatePortalRequest): Promise<PortalRequest> {
    const { number } = await this.db
      .transaction()
      .execute((trx) => createRequestIssue(trx, portal, body));
    return this.request(portal, number);
  }

  // The customer writes on their request; a solved or closed one takes no more.
  async reply(portal: PortalCaller, number: number, text: string): Promise<PortalMessage> {
    const id = await this.db.transaction().execute(async (trx) => {
      const request = await openRequest(trx, portal, number, true);
      const comment = await addCustomerComment(
        trx,
        portal,
        { issueId: request.issue_id, projectId: request.project_id },
        text,
      );
      await afterCustomerMessage(trx, request.issue_id);
      return comment;
    });
    const message = (await this.request(portal, number)).messages.find((m) => m.id === id);
    if (!message) throw new Error('The reply just written cannot be read back.');
    return message;
  }

  // A file the customer side sends with its request or one of its messages: refused before a byte is read when the request is not theirs or is solved, received and checked as any upload, stored in one transaction with its event.
  async upload(
    portal: PortalCaller,
    number: number,
    query: PortalUploadQuery,
    body: Readable & { headers: IncomingHttpHeaders },
  ): Promise<PortalFile> {
    await openRequest(this.db, portal, number);
    const received = await receiveUpload(this.config.attachments, body, query.name, this.maxBytes);
    let placed: string | undefined;
    try {
      const id = await this.db.transaction().execute(async (trx) => {
        const request = await openRequest(trx, portal, number, true);
        const stored = await addCustomerFile(
          trx,
          portal,
          { issueId: request.issue_id, projectId: request.project_id },
          { ...received, name: query.name, message: query.message, dir: this.dir },
        );
        placed = stored.path;
        return stored.id;
      });
      return toPortalFile({ id, name: query.name, kind: received.kind, size: received.size });
    } catch (error) {
      if (placed !== undefined) await removeAll(placed);
      throw error;
    } finally {
      await removeAll(received.tmp);
    }
  }

  // A file the portal serves: of a request of the caller's company it may show now, sent by the customer side or on a live public comment (a team reply). Anything else is not found.
  async file(
    portal: PortalCaller,
    id: string,
  ): Promise<{ id: string; name: string; kind: AttachmentKind; thumb: boolean }> {
    if (portal.projectIds.length === 0) throw refusePortal.notFound();
    const found = await this.db
      .selectFrom('attachment as a')
      .innerJoin('service_request as r', 'r.issue_id', 'a.issue_id')
      .innerJoin('issue as i', 'i.id', 'a.issue_id')
      .leftJoin('issue_comment as c', 'c.id', 'a.comment_id')
      .select(['a.id', 'a.name', 'a.kind', 'a.thumb'])
      .where('a.id', '=', id)
      .where('a.deleted_at', 'is', null)
      .where('a.held_until', 'is', null)
      .where('r.company_id', '=', portal.companyId)
      .where('i.deleted_at', 'is', null)
      .where(sql<SqlBool>`i.project_id = any(${[...portal.projectIds]}::uuid[])`)
      .where((eb) =>
        eb.or([
          eb.and([eb('a.comment_id', 'is', null), eb('a.from_customer', '=', true)]),
          eb.and([eb('c.visibility', '=', 'public'), eb('c.deleted_at', 'is', null)]),
        ]),
      )
      .executeTakeFirst();
    if (!found) throw refusePortal.notFound();
    return { ...found, kind: found.kind as AttachmentKind };
  }

  // The person the portal shows: the caller, or the one a preview names; a preview naming nobody shows the company's first active person by name.
  private shownPerson(portal: PortalCaller) {
    return this.db
      .selectFrom('customer_person as p')
      .innerJoin('user as u', 'u.id', 'p.user_id')
      .select(['u.id', 'u.name', 'u.image', 'u.email'])
      .where('p.company_id', '=', portal.companyId)
      .$if(portal.personId !== null, (query) => query.where('u.id', '=', portal.personId!))
      .$if(portal.personId === null, (query) => query.where('u.disabled_at', 'is', null))
      .orderBy(sql`lower(u.name)`)
      .orderBy('u.id')
      .limit(1)
      .executeTakeFirst();
  }

  // The id of the person whose messages and requests the portal calls "you".
  private async viewer(portal: PortalCaller): Promise<string | null> {
    return portal.personId ?? (await this.shownPerson(portal))?.id ?? null;
  }

  async me(portal: PortalCaller): Promise<PortalMe> {
    const [company, organisation, person, people] = await Promise.all([
      this.db
        .selectFrom('customer_company')
        .select('name')
        .where('id', '=', portal.companyId)
        .executeTakeFirstOrThrow(),
      this.db.selectFrom('organisation').select('name').executeTakeFirstOrThrow(),
      this.shownPerson(portal),
      // Enough of the company's people who can sign in to name three besides the one shown and tell whether there are more.
      this.db
        .selectFrom('customer_person as p')
        .innerJoin('user as u', 'u.id', 'p.user_id')
        .select(['u.id', 'u.name'])
        .where('p.company_id', '=', portal.companyId)
        .where('u.disabled_at', 'is', null)
        .orderBy(sql`lower(u.name)`)
        .orderBy('u.id')
        .limit(5)
        .execute(),
    ]);
    return {
      person: person ? { id: person.id, name: person.name, image: httpsImage(person.image) } : null,
      email: portal.preview ? null : (person?.email ?? null),
      company: toPortalCompany(company.name, people, person?.id ?? null),
      organisation: { name: organisation.name },
      preview: portal.preview ? { cut: portal.cut } : null,
      maxBytes: this.maxBytes,
      mail: mailSite.ready,
    };
  }

  async projects(portal: PortalCaller): Promise<PortalProject[]> {
    if (portal.projectIds.length === 0) return [];
    const ids = [...portal.projectIds];
    const [projects, kinds] = await Promise.all([
      this.db
        .selectFrom('project as p')
        .innerJoin('project_service as s', 's.project_id', 'p.id')
        .select([
          'p.id',
          'p.name',
          's.public_name',
          's.info',
          's.support_hours',
          's.contact',
          's.link',
        ])
        .where(sql<SqlBool>`p.id = any(${ids}::uuid[])`)
        .orderBy(sql`lower(coalesce(s.public_name, p.name))`)
        .orderBy('p.id')
        .execute(),
      this.db
        .selectFrom('service_request_kind')
        .select(['id', 'project_id', 'label', 'description'])
        .where(sql<SqlBool>`project_id = any(${ids}::uuid[])`)
        .orderBy('position')
        .orderBy('id')
        .execute(),
    ]);
    return projects.map((project) =>
      toPortalProject(
        project,
        kinds.filter((kind) => kind.project_id === project.id),
      ),
    );
  }

  // The company's requests, newest activity first: the latest public message (the customer side's or a team reply), else the request's arrival. Never the issue's own times, which move with notes and edits the customer never sees.
  async requests(
    portal: PortalCaller,
    project: string | undefined,
    cursor: string | undefined,
  ): Promise<PortalRequestList> {
    const after = cursor === undefined ? undefined : decodeCursor(cursor, listCursor);
    const ids =
      project === undefined
        ? [...portal.projectIds]
        : portal.projectIds.filter((id) => id === project.toLowerCase());
    if (ids.length === 0) return { items: [], nextCursor: null };
    const viewer = await this.viewer(portal);
    const { rows } = await sql<{
      number: number;
      title: string;
      project_id: string;
      project_name: string;
      raised_by: string;
      raised_by_id: string;
      last_by: string;
      last_by_id: string;
      last_by_team: boolean;
      last_at: Date;
      category: string;
      resolution: string | null;
      waiting_since: Date | null;
      told: boolean;
      wrote_after_done: boolean;
    }>`
      select * from (
        select r.number, i.title, i.project_id, coalesce(ps.public_name, p.name) as project_name,
          requester.name as raised_by, requester.id as raised_by_id,
          coalesce(author.name, requester.name) as last_by, coalesce(author.id, requester.id) as last_by_id,
          coalesce(author.kind <> 'customer', false) as last_by_team,
          coalesce(last.occurred_at, r.created_at) as last_at,
          s.category, i.resolution, r.waiting_since,
          ${requestTold('r', 'i')} as told, ${wroteAfterDone('r', 'i')} as wrote_after_done
        from service_request r
        join issue i on i.id = r.issue_id
        join status s on s.id = i.status_id
        join project p on p.id = i.project_id
        left join project_service ps on ps.project_id = p.id
        join "user" requester on requester.id = i.requester_id
        left join lateral (
          select c.author_id, e.occurred_at
          from issue_comment c
          join issue_event e on e.comment_id = c.id and e.kind = 'commented'
          where c.issue_id = i.id and c.visibility = 'public' and c.deleted_at is null
          order by e.occurred_at desc, e.id desc
          limit 1
        ) last on true
        left join "user" author on author.id = last.author_id
        where r.company_id = ${portal.companyId}::uuid
          and i.deleted_at is null
          and i.project_id = any(${ids}::uuid[])
      ) req
      ${after === undefined ? sql`` : sql`where (req.last_at, req.number) < (${after[0]}::timestamptz, ${after[1]}::int)`}
      order by req.last_at desc, req.number desc
      limit ${PAGE + 1}`.execute(this.db);
    const page = rows.slice(0, PAGE);
    const last = page.at(-1);
    return {
      items: page.map((row) => toPortalRow(row, viewer)),
      nextCursor:
        rows.length > PAGE && last ? encodeCursor([last.last_at.toISOString(), last.number]) : null,
    };
  }

  // One request: what the customer wrote (the issue's description, locked on a request) with the files it came with, then the public comments oldest first, a team reply's file links pointing at the portal's copies.
  async request(portal: PortalCaller, number: number): Promise<PortalRequest> {
    const request = await liveRequest(this.db, portal, number);
    if (!request) throw refusePortal.notFound();
    const viewer = await this.viewer(portal);
    const comments = await this.db
      .selectFrom('issue_comment as c')
      .innerJoin('issue_event as e', (join) =>
        join.onRef('e.comment_id', '=', 'c.id').on('e.kind', '=', 'commented'),
      )
      .innerJoin('user as u', 'u.id', 'c.author_id')
      .select(['c.id', 'c.author_id', 'c.body', 'e.occurred_at', 'u.name', 'u.image', 'u.kind'])
      .where('c.issue_id', '=', request.issue_id)
      .where('c.visibility', '=', 'public')
      .where('c.deleted_at', 'is', null)
      .orderBy('e.occurred_at')
      .orderBy('e.id')
      .execute();
    const files = await portalFiles(
      this.db,
      request.issue_id,
      comments.map((comment) => comment.id),
    );
    const filesOf = (commentId: string | null) =>
      files.filter((file) => file.comment_id === commentId).map(toPortalFile);
    return toPortalRequest(request, viewer, [
      toPortalMessage(
        {
          id: request.issue_id,
          author_id: request.requester_id ?? '',
          name: request.raised_by,
          image: request.raised_by_image,
          team: false,
          at: request.created_at,
          text: request.description,
          files: filesOf(null),
        },
        viewer,
      ),
      ...comments.map((comment) => {
        const own = filesOf(comment.id);
        const team = comment.kind !== 'customer';
        return toPortalMessage(
          {
            id: comment.id,
            author_id: comment.author_id,
            name: comment.name,
            image: comment.image,
            team,
            at: comment.occurred_at,
            text: team
              ? replyText(comment.body, new Set(own.map((file) => file.id)))
              : comment.body,
            files: own,
          },
          viewer,
        );
      }),
    ]);
  }
}

// The files of a request a customer may open: those the customer side sent with the request (no message) and those bound to one of `publicComments`, not deleted. A file the team put in the description or on a note is never one.
export function portalFiles(
  db: Kysely<DB>,
  issueId: string,
  publicComments: readonly string[],
): Promise<(PortalFile & { comment_id: string | null; size: number })[]> {
  return db
    .selectFrom('attachment')
    .select(['id', 'name', 'kind', 'size', 'comment_id'])
    .where('issue_id', '=', issueId)
    .where('deleted_at', 'is', null)
    .where((eb) =>
      eb.or([
        eb.and([eb('comment_id', 'is', null), eb('from_customer', '=', true)]),
        ...(publicComments.length === 0
          ? []
          : [sql<SqlBool>`comment_id = any(${[...publicComments]}::uuid[])`]),
      ]),
    )
    .orderBy('added_at')
    .orderBy('id')
    .execute()
    .then((rows) => rows.map((row) => ({ ...row, size: Number(row.size) })));
}
