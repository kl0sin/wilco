import { AsyncLocalStorage } from 'node:async_hooks';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { AttachmentService } from '../issues/attachment.service.js';
import { hostHeaderValidation, originValidation, toNodeHandler } from '@modelcontextprotocol/node';
import {
  type AuthInfo,
  CLIENT_INFO_META_KEY,
  createMcpHandler,
  type Implementation,
  type McpHandlerRequestOptions,
  McpServer,
  type McpRequestContext,
} from '@modelcontextprotocol/server';
import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { highestRole } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { CONFIG, type Config } from '../config/config.js';
import { genericBody, NO_ROLE, RATE_LIMITED, sendError } from '../http/error-body.js';
import { FAILURES_PER_ADDRESS, Limiter } from '../http/limiter.js';
import { BoardService } from '../issues/board.service.js';
import { CommentService } from '../issues/comment.service.js';
import { LinkService } from '../issues/link.service.js';
import { IssueService } from '../issues/issue.service.js';
import { PlanningService } from '../issues/planning.service.js';
import { MembershipService } from '../people/membership.service.js';
import { ProjectService } from '../projects/project.service.js';
import { oauthBase } from '../oauth/rules.js';
import { bearerToken } from '../tokens/token-secret.js';
import { TokenService } from '../tokens/token.service.js';
import { Guide } from '../help/guide.js';
import { FileLinkService, tokenAccess } from './file-links.js';
import { cleanClientName, serverInstructions } from './text.js';
import { registerTools } from './tools.js';
import { IdeasService } from '../ideas/ideas.service.js';
import { CodeService } from '../code/code.service.js';
import { ReleasesService } from '../code/releases.service.js';
import { RulesService } from '../code/rules.service.js';
import { FollowService } from '../for-you/follow.service.js';
import { ForYouService } from '../for-you/for-you.service.js';
import { loggable } from '../http/loggable.js';

// What the middleware reads. Express always sets method, url and originalUrl; under exactOptionalPropertyTypes the SDK's NodeIncomingMessageLike wants them as plain strings, which IncomingMessage's optional ones are not (checked: TS2379 without this type).
export type McpRequest = IncomingMessage & {
  method: string;
  url: string;
  originalUrl: string;
  auth?: AuthInfo;
};

// The largest body the SDK reads, on both of its layers; it answers 413 past it. Read only after the bearer is checked.
const BODY_LIMIT = 512 * 1024; // add_attachment's inline file, 256 KB at most, as base64 (attachments design, "Over MCP")
// The version is apps/api's package version; the instructions are built per token (serverInstructions).
const INFO = { name: 'wilco', title: 'wilco', version: '0.2.0' };

/** The server's name with wilco's icons (MCP 2025-11-25 `icons`: PNGs, which clients must support, and the SVG) and its address, all on the install's own origin, as the spec asks of icon URLs. Whether a client shows them is its own choice. */
export function serverInfo(baseUrl: string): Implementation {
  const at = (path: string) => new URL(path, baseUrl).href;
  return {
    ...INFO,
    websiteUrl: at('/'),
    icons: [
      { src: at('/icon-192.png'), mimeType: 'image/png', sizes: ['192x192'] },
      { src: at('/icon-512.png'), mimeType: 'image/png', sizes: ['512x512'] },
      { src: at('/favicon.svg'), mimeType: 'image/svg+xml', sizes: ['any'] },
    ],
  };
}
// What one exchange is, for the transport error log: the JSON-RPC method of its (first) message, when it names one in the shape methods have, and the request's id.
type Exchange = { method: string | null; requestId: string };
const METHOD = /^[a-z][a-z0-9_/.-]{0,63}$/i;
// The plain words that open an SDK error message, with its `(cell)` when it names one ("Rejected inbound request (…)", "Invalid Host header", "Not Acceptable"): never the rest, which can quote the request.
const CAUSE = /^[A-Za-z ]{1,60}(?:\([\w./ -]{1,60}\))?/;

// Express strips the mount from `req.url`; `originalUrl` is the path as sent. `/mcp` and `/mcp/oauth`, each with or without a query, only; the second is MCP sign-in's (design 2026-12-03-wilco-mcp-oauth, decision 1).
const EXACT_PATH = /^\/mcp(\/oauth)?(?:\?|$)/;

// The one Express middleware under /mcp, its limiters and the SDK's handler. The address limiter lives here, the per-token one with the file links that count under it too, one each per app (decision 6 of this plan). Logs name a token by its id; none ever holds a secret, the Authorization header or a tool's arguments.
@Injectable()
export class McpHandler implements OnApplicationShutdown {
  private readonly logger = new Logger('McpHandler');
  private readonly info: Implementation;
  private readonly failures = new Limiter(FAILURES_PER_ADDRESS.max, FAILURES_PER_ADDRESS.windowMs);
  private readonly validHost: (req: IncomingMessage, res: ServerResponse) => boolean;
  private readonly validOrigin: (req: IncomingMessage, res: ServerResponse) => boolean;
  // One answer for every bad bearer (decision 16), so a leaked token's state cannot be probed.
  private readonly invalidToken: { statusCode: number; code: string; message: string };
  // No bearer at all is not a token's state, so it has words of its own (live test 2): the link to /connect, and nothing that reads as a sign-in, which /mcp does not offer.
  private readonly missingToken: { statusCode: number; code: string; message: string };
  // The same words for a client that shows only the header: RFC 6750's error_description, no quote inside, and no resource_metadata, as there is no sign-in to discover.
  private readonly challenge: { invalid: string; missing: string };
  // /mcp/oauth's 401 (MCP sign-in, decision 9): where to discover the sign-in, and words that send the person to their assistant's sign-in, never to /connect for a token. Null where OAuth is off, and the path answers 404.
  private readonly signIn: {
    invalid: { statusCode: number; code: string; message: string };
    missing: { statusCode: number; code: string; message: string };
    challenge: { invalid: string; missing: string };
  } | null;
  private readonly exchange = new AsyncLocalStorage<Exchange>();
  // The SDK reports here what it refuses or fails inside it (a malformed or refused request, its own 500). Its messages can quote the request (a JSON parse error quotes the body), so only the error's name, its code, the plain words that open the message and the exchange's method are logged; our own factory logs its stack itself.
  private readonly onerror = (error: Error): void => {
    const code = (error as { code?: unknown }).code;
    const exchange = this.exchange.getStore();
    this.logger.warn({
      msg: 'mcp transport error',
      error: error.name,
      code: typeof code === 'number' || typeof code === 'string' ? code : null,
      cause: CAUSE.exec(error.message)?.[0].trim() ?? null,
      method: exchange?.method ?? null,
      requestId: exchange?.requestId ?? null,
    });
  };
  // maxSubscriptions 0 refuses every subscriptions/listen in JSON: wilco sends no change events, and a listen stream would never close, outliving its token's revoke (listen is out of this milestone, decision 46).
  private readonly handler = createMcpHandler((ctx) => this.server(ctx), {
    maxRequestBodySize: BODY_LIMIT,
    maxSubscriptions: 0,
    onerror: this.onerror,
  });
  // The SDK's fetch face, with the exchange known to its error log, and the client's own name stamped on the token (`lastClient`) when a message carries it: the 2025 handshake's clientInfo, or the 2026-07-28 envelope's on every request. The body is read from a copy; the SDK reads its own.
  private readonly node = toNodeHandler(
    {
      fetch: async (request: Request, options?: McpHandlerRequestOptions) => {
        const first = [
          await request
            .clone()
            .json()
            .catch(() => null),
        ].flat()[0] as
          | {
              method?: unknown;
              params?: { clientInfo?: { name?: unknown }; _meta?: Record<string, unknown> };
            }
          | null
          | undefined;
        const method =
          typeof first?.method === 'string' && METHOD.test(first.method) ? first.method : null;
        const envelope = first?.params?._meta?.[CLIENT_INFO_META_KEY] as
          { name?: unknown } | undefined;
        const client = cleanClientName(first?.params?.clientInfo?.name ?? envelope?.name);
        const tokenId = options?.authInfo?.token;
        if (client !== null && tokenId) void this.tokens.stampClient(tokenId, client);
        const requestId = request.headers.get('x-request-id') ?? '';
        return this.exchange.run({ method, requestId }, () => this.handler.fetch(request, options));
      },
    },
    {
      maxRequestBodySize: BODY_LIMIT,
      onerror: this.onerror,
    },
  );

  constructor(
    @Inject(CONFIG) config: Config,
    private readonly tokens: TokenService,
    private readonly projects: ProjectService,
    private readonly issues: IssueService,
    private readonly comments: CommentService,
    private readonly links: LinkService,
    private readonly ideas: IdeasService,
    private readonly planning: PlanningService,
    private readonly board: BoardService,
    private readonly people: MembershipService,
    private readonly forYou: ForYouService,
    private readonly follows: FollowService,
    private readonly code: CodeService,
    private readonly releases: ReleasesService,
    private readonly rules: RulesService,
    private readonly attachments: AttachmentService,
    private readonly fileLinks: FileLinkService,
    private readonly guide: Guide,
  ) {
    this.info = serverInfo(config.baseUrl);
    // The base URL's hostname, any port (decision 6).
    const hostname = new URL(config.baseUrl).hostname;
    this.validHost = hostHeaderValidation([hostname]);
    this.validOrigin = originValidation([hostname]);
    const connect = new URL('/connect', config.baseUrl).href;
    this.invalidToken = {
      statusCode: 401,
      code: 'invalid_token',
      message: `This token is not valid. Create a new one in wilco under "Connect your assistant": ${connect}.`,
    };
    this.missingToken = {
      statusCode: 401,
      code: 'token_required',
      message: `No token was sent. wilco's /mcp takes a personal token, not a sign-in: create one in wilco under "Connect your assistant": ${connect}, and send it as the header Authorization: Bearer <token>.`,
    };
    const oauth = oauthBase(config.baseUrl);
    const signInWords =
      'Sign in again from your assistant: in Claude Code run /mcp, in Codex run codex mcp login wilco.';
    const discover = `Bearer resource_metadata="${new URL('/.well-known/oauth-protected-resource/mcp/oauth', config.baseUrl).href}", scope="issues:read issues:write"`;
    this.signIn =
      oauth === null
        ? null
        : {
            invalid: { statusCode: 401, code: 'invalid_token', message: signInWords },
            missing: { statusCode: 401, code: 'token_required', message: signInWords },
            challenge: { invalid: `${discover}, error="invalid_token"`, missing: discover },
          };
    const header = (words: string) => `Bearer realm="wilco", error_description="${words}"`;
    this.challenge = {
      invalid: header(
        `This token is not valid. Create a new one under Connect your assistant: ${connect}`,
      ),
      missing: header(`No token was sent. Create one under Connect your assistant: ${connect}`),
    };
  }

  // In order: the exact path (anything else under /mcp is wilco's JSON 404), the SDK's Host and Origin guards (403 with their JSON-RPC body), the bearer (401 token_required without one, invalid_token for a bad one, or 429 past the failure limit per address), the per-token limit (429), the owner's role (403 no_organisation_role), then the SDK's node handler, which reads the body itself under 100 kB. Synchronous for Express.
  readonly middleware = (req: McpRequest, res: ServerResponse): void => {
    void this.handle(req, res);
  };

  async onApplicationShutdown(): Promise<void> {
    await this.handler.close();
  }

  private async handle(req: McpRequest, res: ServerResponse): Promise<void> {
    const requestId = String(req.headers['x-request-id'] ?? '');
    try {
      const path = EXACT_PATH.exec(req.originalUrl);
      const signIn = path?.[1] === undefined ? null : this.signIn;
      if (!path || (path[1] !== undefined && signIn === null))
        return sendError(res, genericBody(404));
      if (!this.validHost(req, res) || !this.validOrigin(req, res)) return;
      const ip = String(req.headers['x-wilco-client-ip'] ?? '') || 'unknown';
      const secret = bearerToken(req.headers.authorization);
      const found = secret === null ? null : await this.tokens.authenticate(secret);
      // A malformed bearer is a bad token, as every other: only a request with no bearer at all is told it sent none.
      const none = !/^bearer\s/i.test(req.headers.authorization ?? '');
      // On /mcp/oauth no bearer is the first step of every sign-in, and behind a VPN a whole office may share one address: it does not count toward the failure limit (decision 9).
      if (!found && signIn && none) {
        res.setHeader('WWW-Authenticate', signIn.challenge.missing);
        return sendError(res, signIn.missing);
      }
      if (!found) {
        const limit = this.failures.hit(`ip:${ip}`);
        if (!limit.allowed) {
          this.logger.warn({ msg: 'mcp rate limited', limiter: 'address', ip, requestId });
          return this.tooMany(res, limit.retryAfter, true);
        }
        this.logger.warn({ msg: 'mcp bearer refused', ip, requestId });
        if (signIn) {
          res.setHeader('WWW-Authenticate', signIn.challenge.invalid);
          return sendError(res, signIn.invalid);
        }
        res.setHeader('WWW-Authenticate', none ? this.challenge.missing : this.challenge.invalid);
        return sendError(res, none ? this.missingToken : this.invalidToken);
      }
      const limit = this.fileLinks.perToken.hit(`token:${found.tokenId}`);
      if (!limit.allowed) {
        this.logger.warn({
          msg: 'mcp rate limited',
          limiter: 'token',
          tokenId: found.tokenId,
          ip,
          requestId,
        });
        return this.tooMany(res, limit.retryAfter);
      }
      if (!highestRole(found.bindings)) return sendError(res, NO_ROLE);
      // Fire and forget, outside any transaction of the call: the stamp holds the row for its one statement only, so a write's stillActive (`for share` on this row) waits at most for that statement, and the call never waits for the stamp. `touch` never throws.
      void this.tokens.touch(found.tokenId);
      const access = tokenAccess(found, req.headers, null);
      // The token's id, never its secret.
      req.auth = {
        token: found.tokenId,
        clientId: 'wilco',
        scopes: [found.scope],
        extra: { access, owner: found.ownerName },
      };
      await this.node(req, res);
    } catch (error) {
      this.logger.error(loggable(error));
      if (!res.headersSent) sendError(res, genericBody(500));
      else res.end();
    }
  }

  // The address window is ten minutes, not one: its answer says the minutes left, as Retry-After does in seconds (live test 2).
  private tooMany(res: ServerResponse, retryAfter: number, address = false): void {
    res.setHeader('Retry-After', String(retryAfter));
    const minutes = Math.ceil(retryAfter / 60);
    sendError(
      res,
      address
        ? {
            ...RATE_LIMITED,
            message: `Too many requests. Try again in ${minutes === 1 ? 'a minute' : `${minutes} minutes`}.`,
          }
        : RATE_LIMITED,
    );
  }

  // One server per request, with the tools the token's scope allows. Writes the request's log line (decision 9 of this plan). A failure is logged here with its stack and rethrown for the SDK to answer 500.
  private async server(ctx: McpRequestContext): Promise<McpServer> {
    try {
      return await this.build(ctx);
    } catch (error) {
      this.logger.error(loggable(error));
      throw error;
    }
  }

  private async build({ era, authInfo, requestInfo }: McpRequestContext): Promise<McpServer> {
    const access = authInfo?.extra?.['access'] as Access | undefined;
    if (!access) throw new Error('An /mcp request reached the SDK without the bearer middleware.');
    const userAgent = requestInfo?.headers.get('user-agent') ?? null;
    this.logger.log({
      msg: 'mcp request',
      era,
      protocolVersion: requestInfo?.headers.get('mcp-protocol-version') ?? null,
      userAgent: cleanClientName(userAgent),
      tokenId: access.caller.credential.id,
      requestId: access.caller.requestId,
    });
    const { credential } = access.caller;
    if (credential.kind !== 'token')
      throw new Error('An /mcp request reached the SDK without a token.');
    const { scope, projectIds } = credential;
    // The limit's keys are read only for a limited token: one query, the token list's rule.
    const keys = projectIds === null ? null : await this.tokens.limitKeys(access, projectIds);
    const server = new McpServer(this.info, {
      // wilco never tells a client its lists changed (a server lives for one request), so it does not say it might: advertised, Claude Code opens a subscriptions/listen that maxSubscriptions 0 refuses, three or four times a session, each a logged transport error (MCP connect, delivery A1).
      capabilities: {
        tools: { listChanged: false },
        prompts: { listChanged: false },
        resources: { listChanged: false },
      },
      instructions: serverInstructions(
        typeof authInfo?.extra?.['owner'] === 'string' ? authInfo.extra['owner'] : '',
        scope === 'issues:write',
        keys,
      ),
    });
    registerTools(server, {
      access,
      userAgent,
      projects: this.projects,
      issues: this.issues,
      comments: this.comments,
      links: this.links,
      ideas: this.ideas,
      planning: this.planning,
      board: this.board,
      people: this.people,
      forYou: this.forYou,
      follows: this.follows,
      code: this.code,
      releases: this.releases,
      rules: this.rules,
      attachments: this.attachments,
      fileLinks: this.fileLinks,
      guide: this.guide,
      calls: this.fileLinks.perToken,
      logger: this.logger,
    });
    return server;
  }
}
