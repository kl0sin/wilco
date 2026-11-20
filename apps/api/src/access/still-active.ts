import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';
import { forbidden } from '../http/api-error.js';
import type { Caller } from './caller.js';

// The ability is the guard's (or the /mcp middleware's): a caller disabled since then, or a token revoked or expired since then, is stopped here with nothing written. `for share` waits for a disable or a revoke that is being written and then reads it, so none can commit between this read and the command's own commit.
export async function stillActive(trx: Kysely<DB>, caller: Caller): Promise<void> {
  const active = await trx
    .selectFrom('user')
    .select(sql<number>`1`.as('one'))
    .where('id', '=', caller.userId)
    .where('disabled_at', 'is', null)
    .forShare()
    .executeTakeFirst();
  if (!active) throw forbidden();
  if (caller.credential.kind !== 'token') return;
  const live = await trx
    .selectFrom('api_token')
    .select(sql<number>`1`.as('one'))
    .where('id', '=', caller.credential.id)
    .where('user_id', '=', caller.userId)
    .where('revoked_at', 'is', null)
    .where('expires_at', '>', sql<Date>`now()`)
    .forShare()
    .executeTakeFirst();
  if (!live) throw forbidden();
}
