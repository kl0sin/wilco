import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { type Kysely, sql } from 'kysely';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { writeLateEvent } from '../issues/request-events.js';
import { failureOf } from '../mail/outbox.js';
import { tellRequests, untoldRequests } from './request-hooks.js';

const EVERY = 60_000;
// How long a hold must have ended without a ship before the pass tells it (solved-when-shipped design, call 21).
const SLIP = 10 * 60_000;

// Notices late requests (Customer Service design, "Late"): every minute, each open live request past a due time with its target unmet gets one `request_late` entry per target, ever (`late_notified`). Rows are claimed `for update skip locked`, so two passes together write each entry once.
@Injectable()
export class LateWatch implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('LateWatch');
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  onApplicationBootstrap(): void {
    // The tests run a pass themselves, when they mean to.
    if (this.config.nodeEnv === 'test') return;
    const pass = () => {
      if (this.running) return;
      this.running = true;
      void this.run()
        .then(() => this.holds())
        .catch((error: unknown) =>
          this.logger.error({ msg: 'request pass failed', error: failureOf(error) }),
        )
        .finally(() => (this.running = false));
    };
    this.timer = setInterval(pass, EVERY).unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  // One pass at `now`: answers how many late entries it wrote.
  async run(now: Date = new Date()): Promise<number> {
    return this.db.transaction().execute(async (trx) => {
      const { rows } = await sql<{
        issue_id: string;
        project_id: string;
        reply: boolean;
        solve: boolean;
      }>`
        select r.issue_id, i.project_id,
          (r.first_reply_due_at < ${now} and r.first_reply_minutes is null
            and not ('reply' = any(r.late_notified))) as reply,
          (r.solve_due_at < ${now} and r.solved_at is null
            and not ('solve' = any(r.late_notified))) as solve
        from service_request r
        join issue i on i.id = r.issue_id and i.deleted_at is null and i.resolved_at is null
        join project_service s on s.project_id = i.project_id and s.enabled
        join customer_company c on c.id = r.company_id and c.archived_at is null
        join customer_company_project a on a.company_id = r.company_id and a.project_id = i.project_id
        where (r.first_reply_due_at < ${now} and r.first_reply_minutes is null
            and not ('reply' = any(r.late_notified)))
          or (r.solve_due_at < ${now} and r.solved_at is null
            and not ('solve' = any(r.late_notified)))
        for no key update of r skip locked`.execute(trx);
      let written = 0;
      for (const row of rows) {
        const targets = [
          ...(row.reply ? (['reply'] as const) : []),
          ...(row.solve ? (['solve'] as const) : []),
        ];
        for (const target of targets)
          await writeLateEvent(trx, { issueId: row.issue_id, projectId: row.project_id, target });
        await trx
          .updateTable('service_request')
          .set({ late_notified: sql<string[]>`late_notified || ${targets}::text[]` })
          .where('issue_id', '=', row.issue_id)
          .execute();
        written += targets.length;
      }
      return written;
    });
  }

  // The second pass (solved-when-shipped design, "Telling" 3): a request in the done category, not told for its current Done, whose hold ended without a ship (a take-out, an unlink, a blocker deleted or moved, the setting switched, a project unarchived) is told once that end has lasted 10 minutes. The first pass that finds it stamps `hold_ended_at`; a fix on its way again clears it, so a slip undone within that time tells nobody. Rows are claimed `for no key update skip locked`. Answers how many it told.
  async holds(now: Date = new Date()): Promise<number> {
    return this.db.transaction().execute(async (trx) => {
      const due = new Date(now.getTime() - SLIP);
      const ready: string[] = [];
      // ponytail: reads every untold done request each minute (in practice the held ones); index or narrow by project if that set grows large.
      for (const request of await untoldRequests(trx, null, true)) {
        const ended = request.tell ? (request.hold_ended_at ?? now) : null;
        if (ended?.getTime() !== request.hold_ended_at?.getTime())
          await trx
            .updateTable('service_request')
            .set({ hold_ended_at: ended })
            .where('issue_id', '=', request.issue_id)
            .execute();
        if (ended !== null && ended <= due) ready.push(request.issue_id);
      }
      return (await tellRequests(trx, ready, null, null)).length;
    });
  }
}
