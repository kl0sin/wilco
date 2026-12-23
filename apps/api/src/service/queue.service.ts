import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import type { FixRelease, Queue, QueueQuery, QueueRow } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { mayRead } from '../access/may-read.js';
import { stillActive } from '../access/still-active.js';
import {
  lockVisibleProject,
  projectNotFound,
  readableProject,
  visibleProjectIds,
} from '../access/visible-projects.js';
import { AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { apiError } from '../http/api-error.js';
import { issueNotFound } from '../issues/issue.service.js';
import { parseIssueKey } from '../issues/issue-key.js';
import { writeSettledEvent } from '../issues/request-events.js';
import { isLiveRequest } from '../issues/requests.js';
import { settingsError } from '../projects/config-command.js';
import { type FixIssue, fixOf } from '../code/release-scope.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { markdownText } from '../mail/mail-markdown.js';
import { httpsImage } from '../people/https-image.js';
import { paceOf } from './pace.js';
import { projectClock } from './project-service.service.js';
import { requestClock } from './request-clock.js';
import { requestTold } from './request-hooks.js';
import {
  fixReleaseOf,
  readableAmong,
  waitingByName,
  wroteAfterDone,
  wroteAfterOf,
} from './request-reads.js';
import type { Clock } from './working-time.js';

// The start of a customer's message in the queue's note: its words without Markdown, on one line, cut at a whole word to at most 80 characters with its ellipsis.
const NOTE = 80;
export function messageStart(markdown: string): string {
  const flat = markdownText(markdown).replace(/\s+/g, ' ').trim();
  if (flat.length <= NOTE) return flat;
  const space = flat.lastIndexOf(' ', NOTE - 1);
  return `${flat.slice(0, space > 0 ? space : NOTE - 1).replace(/[\s,;:.]+$/, '')}…`;
}

// What holds a request's fix, as the reader reads it: the releases (oldest target first, a hidden one once), else the furthest environment its fix reached; and the readable blockers open again since its Done (one the reader cannot read is the hidden release).
function goesOutOf(
  fix: readonly FixIssue[],
  ownProjectId: string,
  readable: ReadonlySet<string>,
): NonNullable<QueueRow['goesOut']> {
  const onWay = fix.filter((issue) => issue.state === 'on_its_way');
  const releases = new Map<string, NonNullable<FixIssue['release']>>();
  for (const issue of onWay) if (issue.release) releases.set(issue.release.id, issue.release);
  const sorted = [...releases.values()].sort(
    (a, b) =>
      (a.target ?? '9999').localeCompare(b.target ?? '9999') || a.name.localeCompare(b.name),
  );
  const shown = sorted.filter((release) => readable.has(release.projectId));
  const named: FixRelease[] = shown.map((release) => fixReleaseOf(release, ownProjectId, readable));
  const reopened = onWay.filter((issue) => issue.reopened);
  const reached =
    releases.size === 0
      ? onWay.find((issue) => issue.environment !== null && readable.has(issue.projectId))
      : undefined;
  // Another project's environment after that project's name, as the release page says it ("Yard check dev").
  const environment =
    reached?.environment == null
      ? null
      : reached.projectId === ownProjectId
        ? reached.environment
        : `${reached.projectName} ${reached.environment}`;
  // Anything on its way the reader cannot read (an environment of another project too) is "work in another project", beside what they read, as the request page's fix says (review cs1 I1).
  const hidden =
    shown.length < sorted.length ||
    reopened.some((issue) => !readable.has(issue.projectId)) ||
    onWay.some((issue) => !readable.has(issue.projectId));
  return {
    releases: hidden ? [...named, { hidden: true }] : named,
    reopened: reopened.filter((issue) => readable.has(issue.projectId)).map((issue) => issue.key),
    environment,
  };
}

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
  replied: boolean;
  waiting_by: string | null;
  follows_number: number | null;
  follows_key: string | null;
  follows_solved_at: Date | null;
  issue_id: string;
  done: boolean;
  resolution: string | null;
  resolved_at: Date | null;
  told: boolean;
  told_at: Date | null;
  wrote_after_done: boolean;
  wrote_body: string | null;
  wrote_at: Date | null;
  solved_when: string;
};

const refuse = {
  nothingWaits: () =>
    apiError(409, 'nothing_waits', 'Nothing from the customer waits for an answer here.'),
  // The planning refusal (undo.service.ts): something moved since, or there is nothing to take back; `wrote`, who wrote again when that is what put the wait back (review d4, minor 6).
  movedMeanwhile: (wrote: string | null = null) =>
    wrote === null
      ? apiError(409, 'moved_meanwhile', 'The issue was moved meanwhile.')
      : apiError(409, 'moved_meanwhile', `${wrote} wrote again; it waits for the team.`, {
          wrote,
        }),
  notARequest: () => apiError(422, 'not_a_request', 'Only a request has replies to the customer.'),
};

// The Customer requests queue (Customer Service design, "The Customer requests queue"): read by whoever reads the project, not there while Customer Service is off.
@Injectable()
export class QueueService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  /** "Nothing to answer" (solved-when-shipped design): ends the wait of a done request whose customer wrote after Done, with no mail and no comment; the request reads solved, closed or fixed again for its customer. 409 `nothing_waits` when nothing waits. Whoever may reply to the customer. */
  settle(access: Access, key: string): Promise<void> {
    return this.mark(access, key, false);
  }

  /** Its Undo: puts back the wait the newest "Nothing to answer" cleared; 409 `moved_meanwhile` when the request moved or someone wrote to the customer or from them since, or nothing is left to take back. */
  unsettle(access: Access, key: string): Promise<void> {
    return this.mark(access, key, true);
  }

  private mark(access: Access, key: string, undo: boolean): Promise<void> {
    const parsed = parseIssueKey(key);
    if (!parsed) throw issueNotFound();
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        const project = await lockVisibleProject(trx, access, parsed.projectKey, 'key share');
        if (!project) throw issueNotFound();
        await stillActive(trx, access, project.id);
        mayRead(access, project, issueNotFound);
        // The issue held as an issue command holds it: a move waits for this, or is seen by it.
        const issue = await trx
          .selectFrom('issue')
          .select('id')
          .where('project_id', '=', project.id)
          .where('number', '=', parsed.number)
          .where('deleted_at', 'is', null)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!issue) throw issueNotFound();
        if (
          !allowed(
            access.ability,
            'update',
            subject('Issue', {
              id: issue.id,
              projectId: project.id,
              projectVisibility: project.visibility,
            }),
          )
        )
          throw new Denied({
            action: 'issue_updated',
            outcome: 'denied',
            ...byCaller(access.caller),
            target: { type: 'issue', id: issue.id },
            details: { key: `${parsed.projectKey}-${parsed.number}` },
          });
        if (!(await isLiveRequest(trx, issue.id))) throw refuse.notARequest();
        if (project.archived_at !== null) throw settingsError.archived();
        if (!undo) {
          // The request held as a reply holds it; whether its customer waits after Done (settled 1), and since when, to the microsecond, so an Undo puts back exactly that.
          const { rows } = await sql<{ waits: boolean; at: string | null }>`
            select coalesce(s.category = 'done' and ${wroteAfterDone('r', 'i')}, false) as waits,
              to_jsonb(r.waiting_since) #>> '{}' as at
            from service_request r
            join issue i on i.id = r.issue_id
            join status s on s.id = i.status_id
            where r.issue_id = ${issue.id}::uuid
            for no key update of r`.execute(trx);
          const request = rows[0];
          if (!request?.waits || request.at === null) throw refuse.nothingWaits();
          await trx
            .updateTable('service_request')
            .set({ waiting_since: null })
            .where('issue_id', '=', issue.id)
            .execute();
          await writeSettledEvent(trx, {
            issueId: issue.id,
            projectId: project.id,
            cleared: request.at,
            undo: false,
            caller: access.caller,
          });
          return;
        }
        await sql`select from service_request where issue_id = ${issue.id}::uuid for no key update`.execute(
          trx,
        );
        // The newest mark, kept only while it is a "Nothing to answer" (not its Undo) and nothing moved since: no transition, no public message either way. With no transition since and the request waiting again, a customer's message put the wait back: who wrote it.
        const { rows: last } = await sql<{
          at: string;
          undone: boolean;
          moved: boolean;
          wrote: string | null;
        }>`
          select e.old_value #>> '{}' as at, coalesce((e.meta ->> 'undo')::boolean, false) as undone,
            exists (
              select from issue_event l
              left join issue_comment c on c.id = l.comment_id
              where l.issue_id = e.issue_id and l.occurred_at > e.occurred_at
                and (l.kind = 'transitioned' or (l.kind = 'commented' and c.visibility = 'public'))
            ) as moved,
            case when not exists (
              select from issue_event l
              where l.issue_id = e.issue_id and l.occurred_at > e.occurred_at and l.kind = 'transitioned'
            ) then (select ${waitingByName('r')} from service_request r where r.issue_id = e.issue_id) end as wrote
          from issue_event e
          where e.issue_id = ${issue.id}::uuid and e.kind = 'request_settled'
          order by e.occurred_at desc, e.id desc limit 1`.execute(trx);
        const mark = last[0];
        if (!mark || mark.undone || mark.moved)
          throw refuse.movedMeanwhile(mark?.moved && !mark.undone ? mark.wrote : null);
        await sql`update service_request set waiting_since = ${mark.at}::timestamptz
          where issue_id = ${issue.id}::uuid`.execute(trx);
        await writeSettledEvent(trx, {
          issueId: issue.id,
          projectId: project.id,
          cleared: mark.at,
          undo: true,
          caller: access.caller,
        });
      }),
    );
  }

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
    // The live requests, not deleted, their company live and still with access: open ones; done ones whose customer wrote after Done; and held ones (done, not told, no won't-do resolution, the project telling when the fix ships), kept below only while their fix is on its way (solved-when-shipped design, "The queue"). Waiting first by one key, the due time shown (the reply's while it is unmet and has one, else the solve's while it is unmet) or, without one, since when it waited: the same time requestClock shows, so the order and the clocks never disagree.
    const { rows } = await sql<Row>`
      select i.number, i.title, c.id as company_id, c.name as company_name,
        coalesce(c.short_name, c.name) as company_mark,
        rq.id as requester_id, rq.name as requester_name, rq.image as requester_image,
        a.id as assignee_id, a.name as assignee_name, a.image as assignee_image,
        r.created_at, r.waiting_since, r.first_reply_due_at, r.first_reply_minutes, r.solve_due_at, r.solve_minutes, r.clock,
        coalesce((select max(e.occurred_at) from issue_event e
          where e.issue_id = i.id and e.field_key is distinct from 'rank' and e.kind not in ('request_late', 'request_told', 'request_settled')), r.created_at) as last_at,
        r.first_replied_at is not null as replied, ${waitingByName('r')} as waiting_by,
        fr.number as follows_number,
        -- The earlier request by its key only for a reader of its project; solved while done without a won't-do resolution.
        case when f.project_id in ${visibleProjectIds(this.db, access)} then fp.key || '-' || f.number end as follows_key,
        case when f.project_id in ${visibleProjectIds(this.db, access)} and f.resolution is null and ${requestTold('fr', 'f')} then fr.told_at end as follows_solved_at,
        i.id as issue_id, st.category = 'done' as done, i.resolution, i.resolved_at,
        ${requestTold('r', 'i')} as told, r.told_at, ${wroteAfterDone('r', 'i')} as wrote_after_done,
        wrote.body as wrote_body, wrote.occurred_at as wrote_at,
        coalesce(ps.solved_when, 'ships') as solved_when
      from service_request r
      join issue i on i.id = r.issue_id and i.deleted_at is null
      join status st on st.id = i.status_id
      left join project_service ps on ps.project_id = i.project_id
      join customer_company c on c.id = r.company_id and c.archived_at is null
      join customer_company_project ca on ca.company_id = r.company_id and ca.project_id = i.project_id
      left join "user" rq on rq.id = i.requester_id
      left join "user" a on a.id = i.assignee_id
      left join service_request fr on fr.issue_id = r.follows_issue_id
      left join issue f on f.id = r.follows_issue_id and f.deleted_at is null
      left join project fp on fp.id = f.project_id
      -- The customer's newest message after Done, for the note.
      left join lateral (
        select cm.body, e.occurred_at from issue_comment cm
        join "user" u on u.id = cm.author_id and u.kind = 'customer'
        join issue_event e on e.comment_id = cm.id and e.kind = 'commented'
        where cm.issue_id = i.id and cm.visibility = 'public' and cm.deleted_at is null
          and e.occurred_at > i.resolved_at
        order by e.occurred_at desc, e.id desc limit 1
      ) wrote on true
      where i.project_id = ${project.id}::uuid
        and (i.resolved_at is null or ${wroteAfterDone('r', 'i')}
          or (i.resolution is null and not ${requestTold('r', 'i')} and coalesce(ps.solved_when, 'ships') = 'ships'))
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
    // The held ones, kept while their fix is on its way; each fix's issues and releases named only to a reader of their project.
    const candidates = rows.filter((row) => row.done && !row.wrote_after_done);
    const fixes = await fixOf(
      this.db,
      candidates.map((row) => row.issue_id),
    );
    const held = candidates.filter((row) =>
      (fixes.get(row.issue_id) ?? []).some((issue) => issue.state === 'on_its_way'),
    );
    const readable = await readableAmong(
      this.db,
      access,
      held.flatMap((row) =>
        (fixes.get(row.issue_id) ?? []).flatMap((issue) => [
          issue.projectId,
          ...(issue.release ? [issue.release.projectId] : []),
        ]),
      ),
    );
    const noteOf = (row: Row, inFixed: boolean): QueueRow['note'] => {
      const after = wroteAfterOf({
        wroteAfterDone: row.done && row.wrote_after_done,
        told: row.told,
        toldAt: row.told_at,
        resolution: row.resolution,
        wroteAt: row.wrote_at,
      });
      if (after !== null && row.wrote_body !== null)
        return { kind: 'wrote', after, text: messageStart(row.wrote_body) };
      if (row.follows_number !== null)
        return {
          kind: 'follows',
          number: row.follows_number,
          key: row.follows_key,
          solvedAt: row.follows_solved_at?.toISOString() ?? null,
        };
      if (!inFixed || row.resolved_at === null) return null;
      // A blocker open again since the request's Done is not its fix yet: Goes out says it waits for it.
      const blockers = (fixes.get(row.issue_id) ?? []).filter(
        (issue) => !issue.self && !issue.reopened,
      );
      return {
        kind: 'fixed',
        by: blockers.filter((issue) => readable.has(issue.projectId)).map((issue) => issue.key),
        hidden: blockers.some((issue) => !readable.has(issue.projectId)),
        doneAt: row.resolved_at.toISOString(),
      };
    };
    const toRow = (row: Row, inFixed = false): QueueRow => ({
      key: `${project.key}-${row.number}`,
      title: row.title,
      company: { id: row.company_id, name: row.company_name, mark: row.company_mark },
      requester: person(row.requester_id, row.requester_name, row.requester_image),
      assignee: person(row.assignee_id, row.assignee_name, row.assignee_image),
      clock: requestClock({
        resolvedAt: row.resolved_at,
        createdAt: row.created_at,
        waitingSince: row.waiting_since,
        firstReplyDueAt: row.first_reply_due_at,
        firstReplyMinutes: row.first_reply_minutes,
        solveDueAt: row.solve_due_at,
        solveMinutes: row.solve_minutes,
        clock: row.clock as Clock,
      }),
      lastActivityAt: row.last_at.toISOString(),
      waitingSince: row.waiting_since?.toISOString() ?? null,
      waitingBy: row.waiting_by,
      replied: row.replied,
      done: row.done,
      note: noteOf(row, inFixed),
      goesOut: inFixed ? goesOutOf(fixes.get(row.issue_id) ?? [], project.id, readable) : null,
    });
    return {
      waiting: rows
        .filter((row) => (row.done ? row.wrote_after_done : row.waiting_since !== null))
        .map((row) => toRow(row)),
      // Oldest Done first: who has waited longest for the fix.
      fixed: held
        .sort((a, b) => a.resolved_at!.getTime() - b.resolved_at!.getTime())
        .map((row) => toRow(row, true)),
      replied: rows
        .filter((row) => !row.done && row.waiting_since === null)
        .map((row) => toRow(row)),
      pace: await paceOf(this.db, project.id, {
        firstReplyTarget: service.first_reply_target_minutes !== null,
        solveTarget: service.solve_target_minutes !== null,
        clock: await projectClock(this.db, service),
      }),
      companies,
    };
  }
}
