import { createHash, randomBytes } from 'node:crypto';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import {
  type AuthorizeAnswer,
  type AuthorizeDecision,
  type AuthorizeParams,
  type AuthorizePreview,
  type CreateToken,
  OAUTH_SCOPES,
  registerClientSchema,
  tokenScopeSchema,
} from '@wilco/contracts';
import { fromNodeHeaders } from 'better-auth/node';
import { type ExpressionBuilder, type Kysely, sql } from 'kysely';
import * as z from 'zod/mini';
import { defineAbilityFor, highestRole } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { bindingsWithIdeas } from '../access/still-active.js';
import type { Caller } from '../access/caller.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError } from '../http/api-error.js';
import { FAILURES_PER_ADDRESS, Limiter } from '../http/limiter.js';
import { originOf } from '../http/request-context.js';
import { cleanClientName } from '../mcp/text.js';
import { TokenService } from '../tokens/token.service.js';
import {
  type ClientDocument,
  type ClientDocumentNet,
  fetchClientDocument,
  isClientDocumentUrl,
  PUBLIC_INTERNET,
} from './client-document.js';
import {
  addressKey,
  oauthBase,
  pkceMatches,
  readAuthorizationRequest,
  withParams,
} from './rules.js';

// An answer an OAuth route writes itself (decision 11): OAuth's own body, never wilco's error shape.
export type OauthAnswer = { status: number; body: object; retryAfter?: number };
const oauthError = (status: number, error: string, description: string): OauthAnswer => ({
  status,
  body: { error, error_description: description },
});
const NOT_FOUND: OauthAnswer = { status: 404, body: { error: 'not_found' } };
// A request target's path, or '' for one that is not a URL (`//[`), which no document matches.
const pathOf = (url = '/'): string =>
  URL.canParse(url, 'http://wilco') ? new URL(url, 'http://wilco').pathname : '';

const CODE_SECONDS = 60;
// Decision 4: open registration cannot grow the table without bound. Per address (an IPv6 one by its /64), and for the whole install: at most this many registered clients have no token, a new one making room by dropping the oldest (security review A2-6: refusing it let about 50 addresses block registration for everyone until the daily cleanup).
const REGISTRATIONS = { max: 20, windowMs: 3_600_000 } as const;
export const UNUSED_CLIENTS_MAX = 1000;
// CIMD: a fetched document is kept 5 minutes (claude.ai's own max-age), so the preview and the Allow seconds later fetch it once; each person fetches at most 30 new documents in 10 minutes.
const DOCUMENT_TTL_MS = 300_000;
const DOCUMENTS_KEPT = 200;
const DOCUMENT_FETCHES = { max: 30, windowMs: 600_000 } as const;
const tokenless = (eb: ExpressionBuilder<DB, 'oauth_client'>) =>
  eb.not(
    eb.exists(
      eb
        .selectFrom('api_token')
        .select(sql`1`.as('one'))
        .whereRef('api_token.oauth_client_id', '=', 'oauth_client.id'),
    ),
  );
// No sign-in of the client is under way.
const codeless = (eb: ExpressionBuilder<DB, 'oauth_client'>) =>
  eb.not(
    eb.exists(
      eb
        .selectFrom('oauth_code')
        .select(sql`1`.as('one'))
        .whereRef('oauth_code.client_id', '=', 'oauth_client.id')
        .where('oauth_code.expires_at', '>', sql<Date>`now()`),
    ),
  );
// Clients that never got a token in a day and have no live code go, registered and CIMD alike.
const sweepUnusedClients = (db: Kysely<DB>) =>
  db
    .deleteFrom('oauth_client')
    .where('created_at', '<', sql<Date>`now() - interval '24 hours'`)
    .where(tokenless)
    .where(codeless)
    .execute();
// A registered client's row, or a CIMD client's document.
type KnownClient = ClientDocument | { id: string; name: string; redirect_uris: string[] };
const hashCode = (code: string): Buffer => createHash('sha256').update(code).digest();
const field = (body: unknown, name: string): string | undefined => {
  const value = (body as Record<string, unknown> | null | undefined)?.[name];
  return typeof value === 'string' ? value : undefined;
};
const words = {
  invalidLink:
    'This sign-in link is not valid. In your assistant, clear wilco\'s sign-in and connect again (Claude Code: /mcp, then "Clear authentication").',
};

// wilco's own small authorization server for MCP sign-in (design 2026-12-03-wilco-mcp-oauth): registration, the consent page's preview and decision, and the token endpoint. What it issues is an ordinary personal token. Logs never hold a code, a verifier, a secret or a redirect's query.
@Injectable()
export class OauthService {
  private readonly logger = new Logger('OAuth');
  private readonly registrations = new Limiter(REGISTRATIONS.max, REGISTRATIONS.windowMs);
  private readonly failures = new Limiter(FAILURES_PER_ADDRESS.max, FAILURES_PER_ADDRESS.windowMs);
  // `<base>/mcp/oauth`: the resource and the issuer; null where OAuth is off.
  readonly issuer: string | null;
  private readonly documents: Map<string, object>;
  // CIMD (decision 4, "CIMD"): on where the install allows it, the network it fetches through, and the documents fetched lately.
  private readonly clientDocuments: boolean;
  private readonly net: ClientDocumentNet;
  private readonly fetched = new Map<string, { until: number; client: ClientDocument }>();
  private readonly fetches = new Limiter(DOCUMENT_FETCHES.max, DOCUMENT_FETCHES.windowMs);

  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) config: Config,
    private readonly tokens: TokenService,
  ) {
    this.issuer = oauthBase(config.baseUrl);
    this.clientDocuments = config.clientDocuments;
    if (config.clientDocumentNet && config.nodeEnv === 'production')
      throw new Error('clientDocumentNet is a test hook and is refused in production.');
    this.net = config.clientDocumentNet ?? PUBLIC_INTERNET;
    const at = (path: string) => new URL(path, config.baseUrl).href;
    // Decision 2: path-inserted only, never at the root. No refresh, revocation or OIDC in v1; CIMD where the install allows it.
    this.documents = new Map(
      this.issuer === null
        ? []
        : [
            [
              '/.well-known/oauth-protected-resource/mcp/oauth',
              {
                resource: this.issuer,
                authorization_servers: [this.issuer],
                scopes_supported: OAUTH_SCOPES,
                bearer_methods_supported: ['header'],
                resource_name: 'wilco',
              },
            ],
            [
              '/.well-known/oauth-authorization-server/mcp/oauth',
              {
                issuer: this.issuer,
                authorization_endpoint: at('/connect/authorize'),
                token_endpoint: at('/api/v1/oauth/token'),
                registration_endpoint: at('/api/v1/oauth/register'),
                response_types_supported: ['code'],
                grant_types_supported: ['authorization_code'],
                code_challenge_methods_supported: ['S256'],
                token_endpoint_auth_methods_supported: ['none'],
                scopes_supported: OAUTH_SCOPES,
                authorization_response_iss_parameter_supported: true,
                ...(config.clientDocuments ? { client_id_metadata_document_supported: true } : {}),
              },
            ],
          ],
    );
  }

  // The two metadata documents, on their exact paths, GET and HEAD only; everything else goes on, to the JSON 404 for every other /.well-known path. Mounted before Nest.
  readonly wellKnown = (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    const document =
      req.method === 'GET' || req.method === 'HEAD'
        ? this.documents.get(pathOf(req.url))
        : undefined;
    if (!document) return next();
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(document));
  };

  // POST /api/v1/oauth/register (decision 4): public, JSON only, its own limit per address, and every registration clears clients that never got a token. JSON only, checked before the limit: a page on another site can post a form or plain text without asking, so it cannot register clients or spend the visitor's address limit; JSON would need a preflight, which no CORS answers.
  async register(body: unknown, ip: string, contentType: string | undefined): Promise<OauthAnswer> {
    if (this.issuer === null) return NOT_FOUND;
    if (contentType?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
      return oauthError(400, 'invalid_client_metadata', 'The body must be JSON.');
    const limit = this.registrations.hit(`ip:${addressKey(ip)}`);
    if (!limit.allowed) {
      this.logger.warn({ msg: 'oauth registration rate limited', ip });
      return {
        ...oauthError(429, 'rate_limited', 'Too many registrations from this address.'),
        retryAfter: limit.retryAfter,
      };
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body))
      return oauthError(400, 'invalid_client_metadata', 'The body must be a JSON object.');
    const parsed = z.safeParse(registerClientSchema, body);
    if (!parsed.success)
      return oauthError(
        400,
        'invalid_redirect_uri',
        'redirect_uris must be 1 to 5 https addresses, or http addresses on localhost, without a fragment.',
      );
    const name = cleanClientName(parsed.data.client_name) ?? 'Assistant';
    const id = randomBytes(24).toString('base64url');
    await sweepUnusedClients(this.db);
    // Room for this one: registered clients with no token and no sign-in under way beyond the newest UNUSED_CLIENTS_MAX - 1 go, oldest first. Registered clients only: a CIMD row comes from a member's Allow, and must not use up the room DCR keeps for everyone. ponytail: under a flood a client registered moments ago, its person still on the consent page, can go too and its sign-in starts over; registrations at the same moment may pass the ceiling by a few.
    const dropped = await this.db
      .deleteFrom('oauth_client')
      .where('id', 'in', (eb) =>
        eb
          .selectFrom('oauth_client')
          .select('id')
          .where(tokenless)
          .where(codeless)
          .where('id', 'not like', 'https://%')
          .orderBy('created_at', 'desc')
          .orderBy('id', 'desc')
          .offset(UNUSED_CLIENTS_MAX - 1),
      )
      .executeTakeFirst();
    if (dropped.numDeletedRows > 0n)
      this.logger.warn({
        msg: 'oauth registration made room: dropped clients without a token',
        dropped: Number(dropped.numDeletedRows),
        ip,
      });
    const row = await this.db
      .insertInto('oauth_client')
      .values({ id, name, redirect_uris: parsed.data.redirect_uris })
      .returning('created_at')
      .executeTakeFirstOrThrow();
    this.logger.log({ msg: 'oauth client registered', clientId: id, ip });
    return {
      status: 201,
      body: {
        client_id: id,
        client_id_issued_at: Math.floor(row.created_at.getTime() / 1000),
        client_name: name,
        redirect_uris: parsed.data.redirect_uris,
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code'],
        response_types: ['code'],
      },
    };
  }

  // GET /api/v1/oauth/authorize: what the consent page shows, or where its error goes (decision 7).
  async preview(access: Access, params: AuthorizeParams): Promise<AuthorizePreview> {
    const { read, client } = await this.read(params, access.caller.userId);
    if (read.kind === 'invalid') return { error: 'invalid_request', redirect: null };
    if (read.kind === 'error')
      return {
        error: new URL(read.redirect).searchParams.get('error') ?? 'invalid_request',
        redirect: read.redirect,
      };
    // Every install of a CIMD client shares its client id, so a new connection replaces nothing (decision 8, "CIMD").
    const earlier = isClientDocumentUrl(read.clientId)
      ? undefined
      : await this.tokens.earlier(access.caller.userId, read.clientId);
    // A CIMD client's name and host stand apart on the page, with its whole client id quietly below.
    const document =
      client && 'host' in client
        ? { name: client.said ?? client.host, document: { host: client.host, url: client.id } }
        : { name: client?.name ?? '' };
    return {
      client: { ...document, redirectHost: new URL(read.redirectUri).hostname },
      access: read.access,
      earlier: earlier ?? null,
    };
  }

  // POST /api/v1/oauth/authorize: Deny, or Allow after the checks the token's create will run, which stores a code bound to the request and the page's choices (decisions 6 and 7).
  async decide(access: Access, decision: AuthorizeDecision): Promise<AuthorizeAnswer> {
    const { read, client } = await this.read(decision.params, access.caller.userId);
    if (read.kind === 'invalid')
      throw apiError(400, 'invalid_authorization_request', words.invalidLink);
    if (read.kind === 'error') return { redirect: read.redirect };
    const iss = this.issuer ?? '';
    if (decision.decision === 'deny')
      return {
        redirect: withParams(read.redirectUri, {
          error: 'access_denied',
          error_description: 'The person did not allow the connection.',
          state: read.state,
          iss,
        }),
      };
    const { caller } = access;
    if (caller.credential.kind !== 'session') throw new Error('A consent came without a session.');
    await this.tokens.check(access, decision.token, { clientId: read.clientId });
    const code = randomBytes(32).toString('base64url');
    await this.db.transaction().execute(async (trx) => {
      await trx
        .deleteFrom('oauth_code')
        .where('expires_at', '<', sql<Date>`now() - interval '1 hour'`)
        .execute();
      // A CIMD client gets its row here, for the code's and the token's reference, renewed so the cleanup of unused clients leaves it alone for a day. That cleanup runs here too, so CIMD rows never wait for a registration to go.
      if (client && isClientDocumentUrl(client.id)) {
        await sweepUnusedClients(trx);
        await trx
          .insertInto('oauth_client')
          .values({ id: client.id, name: client.name, redirect_uris: client.redirect_uris })
          .onConflict((oc) =>
            oc.column('id').doUpdateSet({
              name: client.name,
              redirect_uris: client.redirect_uris,
              created_at: sql<Date>`now()`,
            }),
          )
          .execute();
      }
      await trx
        .insertInto('oauth_code')
        .values({
          code_hash: hashCode(code),
          client_id: read.clientId,
          user_id: caller.userId,
          session_id: caller.credential.id,
          redirect_uri: read.redirectUri,
          code_challenge: read.codeChallenge,
          resource: read.resource,
          name: decision.token.name,
          scope: decision.token.scope,
          project_ids: decision.token.projectIds ? [...new Set(decision.token.projectIds)] : null,
          expires_in_days: decision.token.expiresInDays,
          expires_at: sql<Date>`now() + make_interval(secs => ${CODE_SECONDS})`,
        })
        .execute();
    });
    this.logger.log({ msg: 'oauth consent', clientId: read.clientId, userId: caller.userId });
    return { redirect: withParams(read.redirectUri, { code, state: read.state, iss }) };
  }

  // POST /api/v1/oauth/token (decision 10). The code is consumed first and stays consumed whatever follows: its checks and the mint run in the same transaction, and a refusal is answered as a value so that transaction still commits. A code presented again revokes the token minted from it.
  async exchange(body: unknown, headers: IncomingHttpHeaders): Promise<OauthAnswer> {
    if (this.issuer === null) return NOT_FOUND;
    const ip = String(headers['x-wilco-client-ip'] ?? '') || 'unknown';
    const answer = await this.exchangeOnce(body, headers, this.issuer);
    if (answer.status === 200) return answer;
    const limit = this.failures.hit(`ip:${ip}`);
    this.logger.warn({
      msg: 'oauth token refused',
      error: (answer.body as { error: string }).error,
      ip,
    });
    if (!limit.allowed)
      return {
        ...oauthError(429, 'rate_limited', 'Too many failed exchanges from this address.'),
        retryAfter: limit.retryAfter,
      };
    return answer;
  }

  private async exchangeOnce(
    body: unknown,
    headers: IncomingHttpHeaders,
    issuer: string,
  ): Promise<OauthAnswer> {
    if (field(body, 'grant_type') !== 'authorization_code')
      return oauthError(400, 'unsupported_grant_type', 'Only authorization_code is supported.');
    const code = field(body, 'code');
    const verifier = field(body, 'code_verifier');
    const redirectUri = field(body, 'redirect_uri');
    const clientId = field(body, 'client_id');
    const resource = field(body, 'resource');
    if (!code || !verifier || !redirectUri || !clientId)
      return oauthError(
        400,
        'invalid_request',
        'code, code_verifier, redirect_uri and client_id are required.',
      );
    const origin = originOf(fromNodeHeaders(headers));
    const grantRefused = (description: string) => oauthError(400, 'invalid_grant', description);
    const result = await this.db.transaction().execute(async (trx) => {
      const found = await trx
        .updateTable('oauth_code')
        .set({ used_at: sql<Date>`now()` })
        .where('code_hash', '=', hashCode(code))
        .where('used_at', 'is', null)
        .where('expires_at', '>', sql<Date>`now()`)
        .returningAll()
        .executeTakeFirst();
      if (!found) return { reused: true } as const;
      if (found.client_id !== clientId) {
        const known = await trx
          .selectFrom('oauth_client')
          .select('id')
          .where('id', '=', clientId)
          .executeTakeFirst();
        return known
          ? grantRefused('The code was issued to another client.')
          : oauthError(401, 'invalid_client', 'The client is not known.');
      }
      if (found.redirect_uri !== redirectUri)
        return grantRefused('redirect_uri differs from the authorization request.');
      if (!pkceMatches(verifier, found.code_challenge))
        return grantRefused('The code_verifier does not match the code_challenge.');
      if (resource !== undefined && resource !== (found.resource ?? issuer))
        return grantRefused('The resource differs from the authorization request.');
      // The grant was made by a signed-in session: a sign-out within the code's minute ends it.
      const session = await trx
        .selectFrom('session')
        .select('id')
        .where('id', '=', found.session_id)
        .where('user_id', '=', found.user_id)
        .where('expires_at', '>', sql<Date>`now()`)
        .executeTakeFirst();
      if (!session) return grantRefused('The sign-in that allowed this has ended.');
      // Read in this transaction, on its connection, as `MembershipService.bindingsOf` reads them.
      const bindings = await bindingsWithIdeas(trx, found.user_id);
      if (!highestRole(bindings)) return grantRefused('You have no role in this organisation.');
      const caller: Caller = {
        ...origin,
        via: 'web',
        userId: found.user_id,
        credential: { kind: 'session', id: found.session_id },
      };
      const input: CreateToken = {
        name: found.name,
        scope: tokenScopeSchema.parse(found.scope),
        projectIds: found.project_ids,
        expiresInDays: found.expires_in_days,
      };
      try {
        const created = await this.tokens.createIn(
          trx,
          { caller, ability: defineAbilityFor(caller, bindings), bindings },
          input,
          { clientId: found.client_id },
        );
        await trx
          .updateTable('oauth_code')
          .set({ token_id: created.token.id })
          .where('code_hash', '=', found.code_hash)
          .execute();
        return { created } as const;
      } catch (error) {
        // Every refusal of create is thrown before its first write, so the consumed code still commits.
        if (!(error instanceof HttpException)) throw error;
        const message = (error.getResponse() as { message?: unknown }).message;
        return grantRefused(typeof message === 'string' ? message : 'The token was refused.');
      }
    });
    if ('status' in result) return result;
    if ('reused' in result) {
      await this.revokeReused(code, origin);
      return grantRefused('The code is not valid: unknown, expired or already used.');
    }
    const { token, secret } = result.created;
    this.logger.log({ msg: 'oauth token issued', clientId, tokenId: token.id });
    return {
      status: 200,
      body: {
        access_token: secret,
        token_type: 'Bearer',
        expires_in: Math.max(0, Math.floor((Date.parse(token.expiresAt) - Date.now()) / 1000)),
        scope: token.scope,
      },
    };
  }

  // A code that was used before and minted a token: that token is revoked (decision 6). An unknown or expired code changes nothing.
  private async revokeReused(code: string, origin: Omit<Caller, 'userId' | 'credential'>) {
    const used = await this.db
      .selectFrom('oauth_code')
      .select(['user_id', 'session_id', 'token_id'])
      .where('code_hash', '=', hashCode(code))
      .where('used_at', 'is not', null)
      .executeTakeFirst();
    if (!used?.token_id) return;
    this.logger.warn({ msg: 'oauth code reused', tokenId: used.token_id });
    await this.tokens.revokeReused(used.token_id, {
      ...origin,
      userId: used.user_id,
      credential: { kind: 'session', id: used.session_id },
    });
  }

  // The request as decision 5 reads it, with its client: a registered one from the table, a CIMD one from its document. Where OAuth is off, the page has nothing to show.
  private async read(
    params: AuthorizeParams,
    userId: string,
  ): Promise<{
    read: ReturnType<typeof readAuthorizationRequest>;
    client: KnownClient | undefined;
  }> {
    if (this.issuer === null) throw apiError(404, 'not_found', 'Not found');
    const id = params.client_id;
    // With CIMD off, a URL is no client, even one whose row is left from when it was on.
    const client:
      ClientDocument | { id: string; name: string; redirect_uris: string[] } | undefined =
      id === undefined
        ? undefined
        : isClientDocumentUrl(id)
          ? this.clientDocuments
            ? await this.clientDocument(id, userId)
            : undefined
          : await this.db
              .selectFrom('oauth_client')
              .select(['id', 'name', 'redirect_uris'])
              .where('id', '=', id)
              .executeTakeFirst();
    return { read: readAuthorizationRequest(params, client, this.issuer), client };
  }

  // A CIMD client's document, fetched under the guards of client-document.ts or taken from the last 5 minutes. A refusal is logged with its reason and reads as an unknown client: the page shows the invalid link.
  private async clientDocument(url: string, userId: string): Promise<ClientDocument | undefined> {
    const now = Date.now();
    const kept = this.fetched.get(url);
    if (kept && kept.until > now) return kept.client;
    if (!this.fetches.hit(`user:${userId}`).allowed) {
      this.logger.warn({ msg: 'oauth client document refused: too many fetches', userId });
      return undefined;
    }
    try {
      const client = await fetchClientDocument(url, this.net);
      // ponytail: emptied when full, not least-recently-used; a few hundred clients a day never reach it.
      if (this.fetched.size >= DOCUMENTS_KEPT) this.fetched.clear();
      this.fetched.set(url, { until: now + DOCUMENT_TTL_MS, client });
      return client;
    } catch (error) {
      this.logger.warn({
        msg: 'oauth client document refused (WILCO_MCP_CIMD=false turns CIMD off where wilco cannot reach the internet)',
        clientId: url,
        reason: error instanceof Error ? error.message : String(error),
      });
      return undefined;
    }
  }
}

// Writes an OAuth route's answer: `no-store` on every one, and Retry-After with a 429.
export function sendOauth(res: ServerResponse, answer: OauthAnswer): void {
  res.statusCode = answer.status;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (answer.retryAfter !== undefined) res.setHeader('Retry-After', String(answer.retryAfter));
  res.end(JSON.stringify(answer.body));
}
