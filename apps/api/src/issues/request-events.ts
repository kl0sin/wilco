import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { DB } from '../db/db.types.js';
import { systemColumns } from './history-rows.js';

// A request passed a due time with its target unmet (Customer Service design, "Late"): one `request_late` event, by nobody (the system, through automation), its target in `meta`. Written here, as every issue_event write is (write-path.spec). History, activity and the board's last change leave it out; For you tells the assignee and the project's watchers.
export async function writeLateEvent(
  trx: Kysely<DB>,
  late: { issueId: string; projectId: string; target: 'reply' | 'solve' },
): Promise<void> {
  await trx
    .insertInto('issue_event')
    .values({
      ...systemColumns(randomUUID()),
      issue_id: late.issueId,
      project_id: late.projectId,
      kind: 'request_late',
      meta: JSON.stringify({ target: late.target }),
    })
    .execute();
}
