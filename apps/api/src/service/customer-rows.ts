import type { Kysely } from 'kysely';
import type { DB } from '../db/db.types.js';

// A customer's session lasts 30 days from the sign-in (Customer Service design, "Sign-in for customers"), the guard's cap for everyone, so a customer is not signed out after seven idle days.
export const CUSTOMER_SESSION_SECONDS = 30 * 24 * 60 * 60;

export type CustomerStanding = { companyId: string } | 'disabled' | 'removed' | 'archived';

// Whether a customer person may use the portal now: their company, or why not. Read at session creation and on every portal request. A user who is not a customer person reads as removed.
export async function customerStanding(db: Kysely<DB>, userId: string): Promise<CustomerStanding> {
  const row = await db
    .selectFrom('user as u')
    .leftJoin('customer_person as p', 'p.user_id', 'u.id')
    .leftJoin('customer_company as c', 'c.id', 'p.company_id')
    .select(['u.disabled_at', 'p.company_id', 'c.archived_at'])
    .where('u.id', '=', userId)
    .where('u.kind', '=', 'customer')
    .executeTakeFirst();
  if (row?.disabled_at) return 'disabled';
  if (!row?.company_id) return 'removed';
  if (row.archived_at) return 'archived';
  return { companyId: row.company_id };
}
