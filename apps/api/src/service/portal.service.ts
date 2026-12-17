import { Inject, Injectable } from '@nestjs/common';
import type {
  PortalFile,
  PortalMe,
  PortalProject,
  PortalRequest,
  PortalRequestList,
} from '@wilco/contracts';
import { type Kysely, sql, type SqlBool } from 'kysely';
import * as z from 'zod';
import { type PortalCaller, refusePortal } from '../access/portal.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { decodeCursor, encodeCursor } from '../http/cursor.js';
import { httpsImage } from '../people/https-image.js';
import {
  replyText,
  stateOf,
  toPortalFile,
  toPortalMessage,
  toPortalProject,
  toPortalRow,
} from './portal-mappers.js';

const PAGE = 50;
const listCursor = z.tuple([z.iso.datetime(), z.number().int().positive()]);

// A request of the caller's company that the portal may show now: its issue live and in a project of `portal.projectIds` (its company's, with Customer Service on). Anything else (another company's, deleted, moved out, its project switched off or its access taken) is not found, the same answer as a number that never was.
export async function liveRequest(db: Kysely<DB>, portal: PortalCaller, number: number) {
  if (portal.projectIds.length === 0) return undefined;
  return db
    .selectFrom('service_request as r')
    .innerJoin('issue as i', 'i.id', 'r.issue_id')
    .innerJoin('status as s', 's.id', 'i.status_id')
    .innerJoin('project as p', 'p.id', 'i.project_id')
    .leftJoin('project_service as ps', 'ps.project_id', 'p.id')
    .innerJoin('user as u', 'u.id', 'i.requester_id')
    .select([
      'r.issue_id',
      'r.number',
      'r.title',
      'r.message',
      'r.created_at',
      'r.waiting_since',
      'i.project_id',
      'i.resolution',
      's.category',
      'u.name as raised_by',
      'u.image as raised_by_image',
      sql<string>`coalesce(ps.public_name, p.name)`.as('project_name'),
    ])
    .where('r.company_id', '=', portal.companyId)
    .where('r.number', '=', number)
    .where('i.deleted_at', 'is', null)
    .where(sql<SqlBool>`i.project_id = any(${[...portal.projectIds]}::uuid[])`)
    .executeTakeFirst();
}
export type LiveRequest = NonNullable<Awaited<ReturnType<typeof liveRequest>>>;

// The support portal's reads (Customer Service design, "The portal API"): scoped by the caller's company and `portal.projectIds`, answered through the portal's own mappers. Nothing of the issue's title, description, status names, fields, labels or history is read: what the customer sent is kept on `service_request`, the conversation is the public comments.
@Injectable()
export class PortalService {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  async me(portal: PortalCaller): Promise<PortalMe> {
    const [company, organisation] = await Promise.all([
      this.db
        .selectFrom('customer_company')
        .select('name')
        .where('id', '=', portal.companyId)
        .executeTakeFirstOrThrow(),
      this.db.selectFrom('organisation').select('name').executeTakeFirstOrThrow(),
    ]);
    // A preview naming nobody shows the company's first active person by name.
    const person = await this.db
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
    return {
      person: person ? { id: person.id, name: person.name, image: httpsImage(person.image) } : null,
      email: portal.preview ? null : (person?.email ?? null),
      company: { name: company.name },
      organisation: { name: organisation.name },
      preview: portal.preview ? { cut: portal.cut } : null,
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
    const { rows } = await sql<{
      number: number;
      title: string;
      project_id: string;
      project_name: string;
      raised_by: string;
      last_by: string;
      last_at: Date;
      category: string;
      resolution: string | null;
      waiting_since: Date | null;
    }>`
      select * from (
        select r.number, r.title, i.project_id, coalesce(ps.public_name, p.name) as project_name,
          requester.name as raised_by, coalesce(author.name, requester.name) as last_by,
          coalesce(last.occurred_at, r.created_at) as last_at,
          s.category, i.resolution, r.waiting_since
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
      items: page.map(toPortalRow),
      nextCursor:
        rows.length > PAGE && last ? encodeCursor([last.last_at.toISOString(), last.number]) : null,
    };
  }

  // One request: what the customer sent, as sent, with the files it came with, then the public comments oldest first, a team reply's file links pointing at the portal's copies.
  async request(portal: PortalCaller, number: number): Promise<PortalRequest> {
    const request = await liveRequest(this.db, portal, number);
    if (!request) throw refusePortal.notFound();
    const comments = await this.db
      .selectFrom('issue_comment as c')
      .innerJoin('issue_event as e', (join) =>
        join.onRef('e.comment_id', '=', 'c.id').on('e.kind', '=', 'commented'),
      )
      .innerJoin('user as u', 'u.id', 'c.author_id')
      .select(['c.id', 'c.body', 'e.occurred_at', 'u.name', 'u.image', 'u.kind'])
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
    return {
      number: request.number,
      title: request.title,
      project: { id: request.project_id, name: request.project_name },
      raisedBy: request.raised_by,
      state: stateOf(request),
      messages: [
        toPortalMessage({
          id: request.issue_id,
          name: request.raised_by,
          image: request.raised_by_image,
          team: false,
          at: request.created_at,
          text: request.message,
          files: filesOf(null),
        }),
        ...comments.map((comment) => {
          const own = filesOf(comment.id);
          const team = comment.kind !== 'customer';
          return toPortalMessage({
            id: comment.id,
            name: comment.name,
            image: comment.image,
            team,
            at: comment.occurred_at,
            text: team
              ? replyText(comment.body, new Set(own.map((file) => file.id)))
              : comment.body,
            files: own,
          });
        }),
      ],
    };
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
