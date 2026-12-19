import { Inject, Injectable } from '@nestjs/common';
import type { Queue, QueueQuery, QueueRow } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { Access } from '../access/access.js';
import { projectNotFound, readableProject } from '../access/visible-projects.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { httpsImage } from '../people/https-image.js';
import { paceOf } from './pace.js';
import { projectClock } from './project-service.service.js';
import { requestClock } from './request-clock.js';
import type { Clock } from './working-time.js';

type Row = {
  number: number;
  title: string;
  company_id: string;
  company_name: string;
  company_mark: string;
  requester_id: string | null;
  requester_name: string | null;
  requester_image: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  assignee_image: string | null;
  created_at: Date;
  waiting_since: Date | null;
  first_reply_due_at: Date | null;
  first_reply_minutes: number | null;
  solve_due_at: Date | null;
  solve_minutes: number | null;
  clock: unknown;
  last_at: Date;
};

// The Customer requests queue (Customer Service design, "The Customer requests queue"): read by whoever reads the project, not there while Customer Service is off.
@Injectable()
export class QueueService {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  async read(access: Access, key: string, query: QueueQuery): Promise<Queue> {
    const project = await readableProject(this.db, access, key);
    const service = await this.db
      .selectFrom('project_service')
      .select([
        'enabled',
        'first_reply_target_minutes',
        'solve_target_minutes',
        'working_hours',
        'time_zone',
      ])
      .where('project_id', '=', project.id)
      .executeTakeFirst();
    if (!service?.enabled) throw projectNotFound();
    // The open live requests: not done, not deleted, their company live and still with access. Waiting first by one key, the due time shown (the reply's while it is unmet and has one, else the solve's while it is unmet) or, without one, since when it waited: the same time requestClock shows, so the order and the clocks never disagree.
    const { rows } = await sql<Row>`
      select i.number, i.title, c.id as company_id, c.name as company_name,
        coalesce(c.short_name, c.name) as company_mark,
        rq.id as requester_id, rq.name as requester_name, rq.image as requester_image,
        a.id as assignee_id, a.name as assignee_name, a.image as assignee_image,
        r.created_at, r.waiting_since, r.first_reply_due_at, r.first_reply_minutes, r.solve_due_at, r.solve_minutes, r.clock,
        coalesce((select max(e.occurred_at) from issue_event e
          where e.issue_id = i.id and e.field_key is distinct from 'rank' and e.kind <> 'request_late'), r.created_at) as last_at
      from service_request r
      join issue i on i.id = r.issue_id and i.deleted_at is null and i.resolved_at is null
      join customer_company c on c.id = r.company_id and c.archived_at is null
      join customer_company_project ca on ca.company_id = r.company_id and ca.project_id = i.project_id
      left join "user" rq on rq.id = i.requester_id
      left join "user" a on a.id = i.assignee_id
      where i.project_id = ${project.id}::uuid
        ${query.company === undefined ? sql`` : sql`and r.company_id = ${query.company}::uuid`}
      order by
        r.waiting_since is null,
        case when r.waiting_since is not null then coalesce(
          case when r.first_reply_minutes is null and r.first_reply_due_at is not null then r.first_reply_due_at
            when r.solve_minutes is null then r.solve_due_at end,
          r.waiting_since) end,
        last_at desc, i.number`.execute(this.db);
    const companies = await this.db
      .selectFrom('customer_company as c')
      .innerJoin('customer_company_project as a', 'a.company_id', 'c.id')
      .select(['c.id', 'c.name'])
      .where('a.project_id', '=', project.id)
      .where('c.archived_at', 'is', null)
      .orderBy(sql`lower(c.name)`)
      .orderBy('c.id')
      .execute();
    const person = (id: string | null, name: string | null, image: string | null) =>
      id === null ? null : { id, name: name ?? '', image: httpsImage(image) };
    const toRow = (row: Row): QueueRow => ({
      key: `${project.key}-${row.number}`,
      title: row.title,
      company: { id: row.company_id, name: row.company_name, mark: row.company_mark },
      requester: person(row.requester_id, row.requester_name, row.requester_image),
      assignee: person(row.assignee_id, row.assignee_name, row.assignee_image),
      clock: requestClock({
        resolvedAt: null,
        createdAt: row.created_at,
        waitingSince: row.waiting_since,
        firstReplyDueAt: row.first_reply_due_at,
        firstReplyMinutes: row.first_reply_minutes,
        solveDueAt: row.solve_due_at,
        solveMinutes: row.solve_minutes,
        clock: row.clock as Clock,
      }),
      lastActivityAt: row.last_at.toISOString(),
    });
    return {
      waiting: rows.filter((row) => row.waiting_since !== null).map(toRow),
      replied: rows.filter((row) => row.waiting_since === null).map(toRow),
      pace: await paceOf(this.db, project.id, {
        firstReplyTarget: service.first_reply_target_minutes !== null,
        solveTarget: service.solve_target_minutes !== null,
        clock: await projectClock(this.db, service),
      }),
      companies,
    };
  }
}
