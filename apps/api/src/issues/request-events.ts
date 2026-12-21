import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { Caller } from '../access/caller.js';
import type { DB } from '../db/db.types.js';
import { actorColumns, json, systemColumns } from './history-rows.js';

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

// A request's customer was told it is finished (solved-when-shipped design, "Telling"): one `request_told` event, by whoever shipped the release that told it, else by nobody (the system); the release by id (`new_value`) and name (`new_display`, shown only to a reader of its project), who got the mail and whether it was closed in `meta`. Not a For you act.
export async function writeToldEvent(
  trx: Kysely<DB>,
  told: {
    issueId: string;
    projectId: string;
    release: { id: string; name: string } | null;
    people: string[];
    closed: boolean;
    by: Caller | null;
  },
): Promise<void> {
  await trx
    .insertInto('issue_event')
    .values({
      ...(told.by === null ? systemColumns(randomUUID()) : actorColumns(told.by)),
      issue_id: told.issueId,
      project_id: told.projectId,
      kind: 'request_told',
      new_value: told.release === null ? null : json(told.release.id),
      new_display: told.release?.name ?? null,
      meta: JSON.stringify({ people: told.people, closed: told.closed }),
    })
    .execute();
}

// The team said a customer's message after Done needs no answer, or took that back (solved-when-shipped design, "Nothing to answer"): one `request_settled` event by whoever pressed it, the wait it cleared (or put back) as `old_value`, `meta { undo }`. Neither is a For you act.
export async function writeSettledEvent(
  trx: Kysely<DB>,
  settled: { issueId: string; projectId: string; cleared: string; undo: boolean; caller: Caller },
): Promise<void> {
  await trx
    .insertInto('issue_event')
    .values({
      ...actorColumns(settled.caller),
      issue_id: settled.issueId,
      project_id: settled.projectId,
      kind: 'request_settled',
      old_value: json(settled.cleared),
      meta: JSON.stringify({ undo: settled.undo }),
    })
    .execute();
}
