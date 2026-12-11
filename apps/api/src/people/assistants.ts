import { clientDisplayName, type PersonAssistant, registeredName } from '@wilco/contracts';
import { type ExpressionBuilder, type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';

// A live token by which an assistant connected (connect and people design): a sign-in finished through OAuth (the assistant itself traded the code for it), or a token that was used, and in both cases neither revoked nor expired. A person whose connections have all ended is connected nowhere, so Connect stands out again (the owner, 2026-12-10).
const connected = (eb: ExpressionBuilder<DB, 'api_token'>) =>
  eb.and([
    eb.or([
      eb('api_token.last_used_at', 'is not', null),
      eb('api_token.oauth_client_id', 'is not', null),
    ]),
    eb('api_token.revoked_at', 'is', null),
    eb.or([
      eb('api_token.expires_at', 'is', null),
      eb('api_token.expires_at', '>', sql<Date>`now()`),
    ]),
  ]);
const usedAt = sql<Date>`coalesce(api_token.last_used_at, api_token.created_at)`;

// Whether one of the person's assistants has ever connected: the sidebar's Connect row stands out until it has.
export async function hasConnected(db: Kysely<DB>, userId: string): Promise<boolean> {
  const found = await db
    .selectFrom('api_token')
    .select('id')
    .where('user_id', '=', userId)
    .where(connected)
    .limit(1)
    .executeTakeFirst();
  return found !== undefined;
}

// The assistant each of these people connected most recently, by person; a person with none is missing. For People, Owners and Admins only, by its shown name alone: the token's own name is free text its owner wrote, never sent to anyone else (as `token_created` in the audit log).
export async function assistantsOf(
  db: Kysely<DB>,
  userIds?: readonly string[],
): Promise<Map<string, PersonAssistant>> {
  const rows = await db
    .selectFrom('api_token')
    .leftJoin('oauth_client', 'oauth_client.id', 'api_token.oauth_client_id')
    .distinctOn('api_token.user_id')
    .select(['api_token.user_id', 'api_token.last_client', 'oauth_client.name as client_name'])
    .where(connected)
    .$if(userIds !== undefined, (q) => q.where('api_token.user_id', 'in', [...(userIds ?? [])]))
    .orderBy('api_token.user_id')
    .orderBy(usedAt, 'desc')
    .execute();
  return new Map(
    rows.map((row) => [
      row.user_id,
      {
        name: row.last_client
          ? clientDisplayName(row.last_client)
          : registeredName(row.client_name),
      },
    ]),
  );
}
