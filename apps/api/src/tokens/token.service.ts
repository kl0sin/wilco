import { subject } from '@casl/ability';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type CreatedToken,
  type CreateToken,
  MAX_ACTIVE_TOKENS,
  type Token,
  type TokenList,
  tokenScopeSchema,
  type Visibility,
} from '@wilco/contracts';
import { type ExpressionBuilder, type Kysely, type SqlBool, sql } from 'kysely';
import { allowed, type CallerBinding } from '../access/ability.js';
import type { Access } from '../access/access.js';
import type { Caller, TokenScope } from '../access/caller.js';
import { stillActive } from '../access/still-active.js';
import { visibleProjectIds } from '../access/visible-projects.js';
import { AuditLogService, byCaller } from '../audit/audit-log.service.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { organisationId } from '../db/organisation.js';
import { apiError, forbidden, validationFailed } from '../http/api-error.js';
import { MCPB_PATH } from '../connect/mcpb.js';
import { isClientDocumentUrl } from '../oauth/client-document.js';
import { oauthBase } from '../oauth/rules.js';
import { MembershipService } from '../people/membership.service.js';
import { TOKEN_PATTERN, hashToken, newTokenSecret } from './token-secret.js';

export type FoundToken = {
  tokenId: string;
  userId: string;
  ownerName: string; // what /mcp's instructions call the person the assistant works as
  scope: TokenScope;
  projectIds: readonly string[] | null;
  bindings: CallerBinding[];
};

// The sign-in client a token is minted for (MCP sign-in, decision 8).
export type OauthMint = { clientId: string };
// A registered client is one install, so its new token replaces the earlier one. Every install of a CIMD client shares its URL as the client id: replacing would sign out the person's other computer, so its tokens stand side by side and count toward the cap. ponytail: a consent-page choice ("replace the earlier one") would bring replacement back; it needs a prototype first.
const replaces = (oauth: OauthMint | undefined): oauth is OauthMint =>
  oauth !== undefined && !isClientDocumentUrl(oauth.clientId);

// What a token answer is made of; never the hash.
const TOKEN_COLUMNS = [
  'id',
  'user_id',
  'name',
  'prefix',
  'scope',
  'project_ids',
  'created_at',
  'expires_at',
  'last_used_at',
  'last_client',
  'revoked_at',
  'oauth_client_id',
] as const;
// The sign-in client's name, for the connect page's "Your connections"; null for a token made on the page.
const clientName = (eb: ExpressionBuilder<DB, 'api_token'>) =>
  eb
    .selectFrom('oauth_client')
    .select('oauth_client.name')
    .whereRef('oauth_client.id', '=', 'api_token.oauth_client_id')
    .as('client_name');
const tokenRows = (db: Kysely<DB>) =>
  db.selectFrom('api_token').select(TOKEN_COLUMNS).select(clientName);
type TokenRow = Awaited<ReturnType<ReturnType<typeof tokenRows>['executeTakeFirstOrThrow']>>;

const refuse = {
  limit: () =>
    apiError(
      409,
      'token_limit_reached',
      `You have ${MAX_ACTIVE_TOKENS} active tokens. Revoke one to create another.`,
    ),
  notFound: () => apiError(404, 'token_not_found', 'Token not found'),
};

// Writes `api_token`; the only other writer is `MembershipService.disable`, which revokes a disabled person's tokens. Logs name a token by its id, never its secret.
@Injectable()
export class TokenService {
  private readonly logger = new Logger('TokenService');

  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
    private readonly membership: MembershipService,
    private readonly audit: AuditLogService,
  ) {}

  // A live token (unrevoked, unexpired by the database clock) of a person who is not disabled and holds an organisation role, with the owner's bindings. Null for every other case, so no caller can tell them apart.
  async authenticate(secret: string): Promise<FoundToken | null> {
    // A direct caller may pass anything: a value of the wrong shape never reaches the database.
    if (!TOKEN_PATTERN.test(secret)) return null;
    return this.live({ hash: hashToken(secret) });
  }

  // The same live token by its id, by the same rule: what an MCP file link names (its signature already checked), so a link dies with its token.
  async byId(tokenId: string): Promise<FoundToken | null> {
    if (!/^[0-9a-f-]{36}$/.test(tokenId)) return null;
    return this.live({ id: tokenId });
  }

  private async live(by: { hash: Buffer } | { id: string }): Promise<FoundToken | null> {
    const found = await this.db
      .selectFrom('api_token')
      .innerJoin('user', 'user.id', 'api_token.user_id')
      // A token whose owner has no organisation role is dead too: the same 401 (decision 29).
      .innerJoin('role_binding as org', (join) =>
        join
          .onRef('org.principal_id', '=', 'api_token.user_id')
          .on('org.principal_type', '=', 'user')
          .on('org.scope_type', '=', 'organisation'),
      )
      .select(['api_token.id', 'api_token.user_id', 'api_token.scope', 'user.name'])
      // A limited project reaches its own Ideas too (Ideas per project design, "Tokens"): the limit as read here is what `narrowForToken`, `visibleProjectIds` and MCP use.
      .select(
        sql<
          string[] | null
        >`case when api_token.project_ids is null then null else api_token.project_ids || array(select p.id from project p where p.parent_id = any(api_token.project_ids)) end`.as(
          'project_ids',
        ),
      )
      .where((eb) =>
        'hash' in by ? eb('api_token.secret_hash', '=', by.hash) : eb('api_token.id', '=', by.id),
      )
      .where('api_token.revoked_at', 'is', null)
      .where('api_token.expires_at', '>', sql<Date>`now()`)
      .where('user.disabled_at', 'is', null)
      .executeTakeFirst();
    if (!found) return null;
    return {
      tokenId: found.id,
      userId: found.user_id,
      ownerName: found.name,
      scope: tokenScopeSchema.parse(found.scope),
      projectIds: found.project_ids,
      bindings: await this.membership.bindingsOf(found.user_id),
    };
  }

  // The keys of a token's project limit the owner can see now, in key order, as the token list names them: a project the owner lost is left out, never named. A project's own Ideas is reached through it and not listed.
  async limitKeys(access: Access, projectIds: readonly string[]): Promise<string[]> {
    const visible = await this.visibleProjects(this.db, access, projectIds, { ownIdeas: false });
    return visible.map((project) => project.key).sort();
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

  // Stamps the name the token's MCP client calls itself (`cleanClientName`'s), only when it differs from the stored one, so a client that names itself on every request writes once. Its own statement, outside any call's transaction, as `touch`. Never throws.
  async stampClient(tokenId: string, client: string): Promise<void> {
    try {
      await this.db
        .updateTable('api_token')
        .set({ last_client: client })
        .where('id', '=', tokenId)
        .where('last_client', 'is distinct from', client)
        .execute();
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      this.logger.warn({
        msg: 'token client stamp failed',
        tokenId,
        code: typeof code === 'string' ? code : null,
      });
    }
  }

  // The caller's tokens that are active, or ended (revoked or expired) within the last 30 days, newest first. Older ones stay in the table and are not listed.
  async list(access: Access): Promise<TokenList> {
    const rows = await tokenRows(this.db)
      .where('user_id', '=', access.caller.userId)
      .where(
        sql<Date>`least(coalesce(revoked_at, 'infinity'), expires_at)`,
        '>',
        sql<Date>`now() - interval '30 days'`,
      )
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .execute();
    const own = rows.filter((row) =>
      allowed(access.ability, 'read', subject('Token', { id: row.id, userId: row.user_id })),
    );
    const oauthUrl = oauthBase(this.config.baseUrl);
    return {
      mcpUrl: new URL('/mcp', this.config.baseUrl).href,
      oauthUrl,
      public: this.config.public && this.config.baseUrl.startsWith('https:'),
      mcpbUrl: oauthUrl && new URL(MCPB_PATH, this.config.baseUrl).href,
      items: await this.toTokens(this.db, access, own),
    };
  }

  // The secret is a local variable that leaves only in the answer: it is never stored, logged or recorded. With `oauth`, the token is minted for that sign-in client (MCP sign-in, decision 8): the person's live tokens of the same client are revoked in the same transaction, each recorded as `replaced`.
  async create(access: Access, input: CreateToken, oauth?: OauthMint): Promise<CreatedToken> {
    return this.db.transaction().execute((trx) => this.createIn(trx, access, input, oauth));
  }

  // The checks `create` runs, without writing anything: the consent page's Allow asks them first, so a refusal shows in the browser in the token page's own words (MCP sign-in, decision 7).
  async check(access: Access, input: CreateToken, oauth?: OauthMint): Promise<void> {
    await this.db.transaction().execute((trx) => this.checks(trx, access, input, oauth));
  }

  // `create` inside the caller's transaction (the token endpoint consumes its code in the same one). Every refusal is thrown before the first write, so a caller that catches one may still commit its own writes.
  async createIn(
    trx: Kysely<DB>,
    access: Access,
    input: CreateToken,
    oauth?: OauthMint,
  ): Promise<CreatedToken> {
    const { caller } = access;
    const projectIds = await this.checks(trx, access, input, oauth);
    if (replaces(oauth)) {
      const replaced = await trx
        .updateTable('api_token')
        .set({ revoked_at: sql<Date>`now()` })
        .where('user_id', '=', caller.userId)
        .where('oauth_client_id', '=', oauth.clientId)
        .where('revoked_at', 'is', null)
        .where('expires_at', '>', sql<Date>`now()`)
        .returning('id')
        .execute();
      for (const { id } of replaced)
        await this.audit.record(
          {
            action: 'token_revoked',
            outcome: 'success',
            ...byCaller(caller),
            target: { type: 'token', id },
            details: { reason: 'replaced' },
          },
          trx,
        );
    }
    const { secret, prefix, hash } = newTokenSecret();
    const row = await trx
      .insertInto('api_token')
      .values({
        org_id: await organisationId(trx),
        user_id: caller.userId,
        name: input.name,
        secret_hash: hash,
        prefix,
        scope: input.scope,
        project_ids: projectIds,
        // Calendar days in the database's time zone, from the database clock.
        expires_at: sql<Date>`now() + make_interval(days => ${input.expiresInDays}::int)`,
        oauth_client_id: oauth?.clientId ?? null,
      })
      .returning(TOKEN_COLUMNS)
      .returning(clientName)
      .executeTakeFirstOrThrow();
    const token = await this.toToken(trx, access, row);
    await this.audit.record(
      {
        action: 'token_created',
        outcome: 'success',
        ...byCaller(caller),
        target: { type: 'token', id: row.id },
        details: {
          scope: input.scope,
          projectIds,
          expiresAt: token.expiresAt,
          ...(oauth ? { oauthClientId: oauth.clientId } : {}),
        },
      },
      trx,
    );
    return { token, secret };
  }

  // Everything that refuses a create, read in the create's transaction; answers the limit's projects, de-duplicated.
  private async checks(
    trx: Kysely<DB>,
    access: Access,
    input: CreateToken,
    oauth: OauthMint | undefined,
  ): Promise<string[] | null> {
    const { caller } = access;
    if (!allowed(access.ability, 'create', subject('Token', { id: 'new', userId: caller.userId })))
      throw forbidden();
    // Two creates of one person queue here, so the count below cannot let a 21st token through. `stillActive` reads the same row, so they cannot deadlock.
    await trx
      .selectFrom('user')
      .select('id')
      .where('id', '=', caller.userId)
      .forNoKeyUpdate()
      .execute();
    const projectIds = input.projectIds ? [...new Set(input.projectIds)] : null;
    // With the limit: a binding in one of its projects removed or lowered since the guard read it refuses here, so the check below never runs on the snapshot's stale bindings.
    await stillActive(trx, access, projectIds ?? undefined);
    // Never says which one: a project the person cannot see answers like one that does not exist.
    if (
      projectIds &&
      (await this.visibleProjects(trx, access, projectIds, { ownIdeas: false })).length !==
        projectIds.length
    )
      throw validationFailed({ projectIds: 'not_found' });
    // The client's earlier tokens are replaced, so they do not count against the cap.
    const { active } = await trx
      .selectFrom('api_token')
      .select(sql<number>`count(*)::int`.as('active'))
      .where('user_id', '=', caller.userId)
      .where('revoked_at', 'is', null)
      .where('expires_at', '>', sql<Date>`now()`)
      .$if(replaces(oauth), (q) =>
        q.where('oauth_client_id', 'is distinct from', oauth?.clientId ?? null),
      )
      .executeTakeFirstOrThrow();
    if (active >= MAX_ACTIVE_TOKENS) throw refuse.limit();
    return projectIds;
  }

  // When the person's live token for a sign-in client was last used: the consent page says the new connection replaces it (MCP sign-in, decision 8). Undefined when there is none.
  async earlier(
    userId: string,
    clientId: string,
  ): Promise<{ lastUsedAt: string | null } | undefined> {
    const row = await this.db
      .selectFrom('api_token')
      .select('last_used_at')
      .where('user_id', '=', userId)
      .where('oauth_client_id', '=', clientId)
      .where('revoked_at', 'is', null)
      .where('expires_at', '>', sql<Date>`now()`)
      .orderBy('created_at', 'desc')
      .executeTakeFirst();
    return row && { lastUsedAt: row.last_used_at?.toISOString() ?? null };
  }

  // Revokes the token minted from an authorization code that was presented again (MCP sign-in, decision 6), recorded with the reason `code_reused`, by the person who consented, through the channel the second presentation came by. Nothing when it is already revoked or expired.
  async revokeReused(tokenId: string, caller: Caller): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const revoked = await trx
        .updateTable('api_token')
        .set({ revoked_at: sql<Date>`now()` })
        .where('id', '=', tokenId)
        .where('revoked_at', 'is', null)
        .where('expires_at', '>', sql<Date>`now()`)
        .executeTakeFirst();
      if (Number(revoked.numUpdatedRows) > 0)
        await this.audit.record(
          {
            action: 'token_revoked',
            outcome: 'success',
            ...byCaller(caller),
            target: { type: 'token', id: tokenId },
            details: { reason: 'code_reused' },
          },
          trx,
        );
    });
  }

  // Revokes a live token of the caller's and records it once. A token already revoked or expired is answered as it is, with nothing written; another person's token answers like a missing one.
  async revoke(access: Access, tokenId: string): Promise<Token> {
    return this.db.transaction().execute(async (trx) => {
      // By owner as well as id, so nobody can lock another person's row by guessing ids. Two revokes of one token queue here.
      const row = await tokenRows(trx)
        .where('id', '=', tokenId)
        .where('user_id', '=', access.caller.userId)
        .forNoKeyUpdate()
        .executeTakeFirst();
      if (
        !row ||
        !allowed(access.ability, 'revoke', subject('Token', { id: row.id, userId: row.user_id }))
      )
        throw refuse.notFound();
      const revoked = await trx
        .updateTable('api_token')
        .set({ revoked_at: sql<Date>`now()` })
        .where('id', '=', row.id)
        .where('revoked_at', 'is', null)
        .where('expires_at', '>', sql<Date>`now()`)
        .returning(TOKEN_COLUMNS)
        .returning(clientName)
        .executeTakeFirst();
      if (revoked)
        await this.audit.record(
          {
            action: 'token_revoked',
            outcome: 'success',
            ...byCaller(access.caller),
            target: { type: 'token', id: row.id },
            details: { reason: 'by_owner' },
          },
          trx,
        );
      return this.toToken(trx, access, revoked ?? row);
    });
  }

  // Revokes the person's live tokens whose project limit names the project, inside the caller's transaction, when a binding removal ends their access to it (decision 32). Answers how many.
  async revokeLimitedTo(trx: Kysely<DB>, userId: string, projectId: string): Promise<number> {
    const revoked = await trx
      .updateTable('api_token')
      .set({ revoked_at: sql<Date>`now()` })
      .where('user_id', '=', userId)
      .where('revoked_at', 'is', null)
      .where('expires_at', '>', sql<Date>`now()`)
      .where(sql<SqlBool>`${projectId}::uuid = any(project_ids)`)
      .executeTakeFirst();
    return Number(revoked.numUpdatedRows);
  }

  private async toToken(db: Kysely<DB>, access: Access, row: TokenRow): Promise<Token> {
    const [token] = await this.toTokens(db, access, [row]);
    if (!token) throw new Error('A token row did not map to a token.');
    return token;
  }

  // Rows as the contract shows them: each limit as the owner can see it now, in the token's order, and the rest only counted. Inside a transaction `db` is that transaction, so concurrent creates never wait on the pool for a second connection.
  private async toTokens(
    db: Kysely<DB>,
    access: Access,
    rows: readonly TokenRow[],
  ): Promise<Token[]> {
    const ids = [...new Set(rows.flatMap((row) => row.project_ids ?? []))];
    const visible = new Map(
      (ids.length > 0 ? await this.visibleProjects(db, access, ids) : []).map((project) => [
        project.id,
        project,
      ]),
    );
    return rows.map((row) => {
      const projects =
        row.project_ids?.flatMap((id) => {
          const project = visible.get(id);
          return project ? [{ id: project.id, key: project.key, name: project.name }] : [];
        }) ?? null;
      return {
        id: row.id,
        name: row.name,
        prefix: row.prefix,
        scope: tokenScopeSchema.parse(row.scope),
        projects,
        hiddenProjects: (row.project_ids?.length ?? 0) - (projects?.length ?? 0),
        createdAt: row.created_at.toISOString(),
        expiresAt: row.expires_at.toISOString(),
        lastUsedAt: row.last_used_at?.toISOString() ?? null,
        lastClient: row.last_client,
        revokedAt: row.revoked_at?.toISOString() ?? null,
        kind: row.oauth_client_id === null ? 'token' : 'sign-in',
        clientName: row.client_name,
      };
    });
  }

  // The projects among `ids` the caller can see, through `visibleProjectIds` and the ability on each row, as every service finds a project.
  // With `ownIdeas: false`, a project's own Ideas is left out: a limit names the project, and reaches its Ideas through it, so naming the Ideas answers as an unknown id.
  private async visibleProjects(
    db: Kysely<DB>,
    access: Access,
    ids: readonly string[],
    { ownIdeas } = { ownIdeas: true },
  ) {
    const rows = await db
      .selectFrom('project')
      .select(['id', 'key', 'name', 'visibility'])
      .where('id', 'in', [...ids])
      .$if(!ownIdeas, (q) => q.where('parent_id', 'is', null))
      .where('id', 'in', visibleProjectIds(db, access))
      .execute();
    return rows.filter((project) =>
      allowed(
        access.ability,
        'read',
        subject('Project', {
          id: project.id,
          visibility: project.visibility as Visibility,
        }),
      ),
    );
  }
}
