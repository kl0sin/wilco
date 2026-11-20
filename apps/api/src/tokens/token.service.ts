import { Inject, Injectable, Logger } from '@nestjs/common';
import { type Kysely, sql } from 'kysely';
import type { CallerBinding } from '../access/ability.js';
import type { TokenScope } from '../access/caller.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { MembershipService } from '../people/membership.service.js';
import { TOKEN_PATTERN, hashToken } from './token-secret.js';

export type FoundToken = {
  tokenId: string;
  userId: string;
  scope: TokenScope;
  projectIds: readonly string[] | null;
  bindings: CallerBinding[];
};

// Writes `api_token`; the only other writer will be `MembershipService.disable` (Task 5), which revokes a disabled person's tokens. Logs name a token by its id, never its secret.
@Injectable()
export class TokenService {
  private readonly logger = new Logger('TokenService');

  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly membership: MembershipService,
  ) {}

  // A live token (unrevoked, unexpired by the database clock) of a person who is not disabled, with the owner's bindings. Null for every other case, so no caller can tell them apart.
  async authenticate(secret: string): Promise<FoundToken | null> {
    // A direct caller may pass anything: a value of the wrong shape never reaches the database.
    if (!TOKEN_PATTERN.test(secret)) return null;
    const found = await this.db
      .selectFrom('api_token')
      .innerJoin('user', 'user.id', 'api_token.user_id')
      .select(['api_token.id', 'api_token.user_id', 'api_token.scope', 'api_token.project_ids'])
      .where('api_token.secret_hash', '=', hashToken(secret))
      .where('api_token.revoked_at', 'is', null)
      .where('api_token.expires_at', '>', sql<Date>`now()`)
      .where('user.disabled_at', 'is', null)
      .executeTakeFirst();
    if (!found) return null;
    return {
      tokenId: found.id,
      userId: found.user_id,
      scope: found.scope as TokenScope,
      projectIds: found.project_ids,
      bindings: await this.membership.bindingsOf(found.user_id),
    };
  }

  // Stamps the last use at most once a minute, so a busy assistant does not turn every read into a write. Never throws: a failure is logged with the token id and its error code only.
  async touch(tokenId: string): Promise<void> {
    try {
      await this.db
        .updateTable('api_token')
        .set({ last_used_at: sql<Date>`now()` })
        .where('id', '=', tokenId)
        .where((eb) =>
          eb.or([
            eb('last_used_at', 'is', null),
            eb('last_used_at', '<', sql<Date>`now() - interval '1 minute'`),
          ]),
        )
        .execute();
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      this.logger.warn({
        msg: 'token touch failed',
        tokenId,
        code: typeof code === 'string' ? code : null,
      });
    }
  }
}
