import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { DB } from '../db/db.types.js';

// What a request's row does when its conversation moves (Customer Service design, "Keeping requests in sight"), each in the transaction of what moved it.

// A customer's message: the request waits for the team again, since its oldest unanswered message.
export async function afterCustomerMessage(trx: Kysely<DB>, issueId: string): Promise<void> {
  await trx
    .updateTable('service_request')
    .set({ waiting_since: sql<Date>`coalesce(waiting_since, now())` })
    .where('issue_id', '=', issueId)
    .execute();
}
