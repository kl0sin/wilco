import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  ConsoleLogger,
  type ExceptionFilter,
  HttpException,
  type INestApplication,
  Logger,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { toNodeHandler } from 'better-auth/node';
import { AppModule } from './app.module.js';
import { AUTH, type Auth } from './auth/auth.js';
import type { Config } from './config/config.js';
import { genericBody, sendError } from './http/error-body.js';
import { loggable } from './http/loggable.js';
import { requestContext } from './http/request-context.js';
import { ensureWritable } from './attachments/storage.js';
import { uploadType } from './attachments/upload-type.js';
import { WebhookHandler } from './code/webhook.js';
import { mcpbDownload } from './connect/mcpb.js';
import { McpHandler } from './mcp/mcp.handler.js';
import { OauthService } from './oauth/oauth.service.js';

// An HttpException whose response carries a string `code` keeps its own body whole, with `statusCode` taken from the exception and a `message` always present; any other gets the generic body for its status. Anything else is a fault: logged here with its stack, answered with the generic 500, and nothing from it reaches the client.
@Catch()
class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('ErrorFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<ServerResponse>();
    if (!(exception instanceof HttpException) || exception.getStatus() >= 500) {
      this.logger.error(loggable(exception));
    }
    if (response.headersSent) {
      response.end();
      return;
    }
    if (!(exception instanceof HttpException)) return sendError(response, genericBody(500));
    const statusCode = exception.getStatus();
    const body = exception.getResponse() as Record<string, unknown> | string | null;
    sendError(
      response,
      typeof body === 'object' && body !== null && typeof body.code === 'string'
        ? {
            ...body,
            statusCode,
            code: body.code,
            message:
              typeof body.message === 'string' ? body.message : genericBody(statusCode).message,
          }
        : genericBody(statusCode),
    );
  }
}

// Better Auth reads a request body whole, with no limit, before any check of its own; its routes take a few hundred bytes.
const AUTH_BODY_LIMIT = 16 * 1024;

// Answers 413 for a body over the limit before Better Auth sees it. A body with a content-length is judged by the header and never read: on a kept-alive connection Node discards the rest after the answer; on a closing one it drops the connection, and a client still sending may see a reset instead of the 413. A chunked body has no announced end: it is read here, counted as it arrives and handed on as text, and once it passes the limit the 413 is written and the connection dropped.
function authBodyLimit(request: IncomingMessage, response: ServerResponse, next: () => void): void {
  const tooLarge = (): void => sendError(response, genericBody(413));
  const length = request.headers['content-length'];
  if (length !== undefined) return Number(length) > AUTH_BODY_LIMIT ? tooLarge() : next();
  if (request.headers['transfer-encoding'] === undefined) return next();
  const chunks: Buffer[] = [];
  let size = 0;
  const onData = (chunk: Buffer): void => {
    size += chunk.length;
    if (size <= AUTH_BODY_LIMIT) {
      chunks.push(chunk);
      return;
    }
    request.off('data', onData).off('end', onEnd);
    // Written first, then the connection is dropped, so the rest of the body is never read.
    response.setHeader('Connection', 'close');
    response.once('finish', () => request.destroy());
    tooLarge();
  };
  const onEnd = (): void => {
    // Better Auth takes a body that has already been read from `body`; with no content type it reads none, as before.
    if (request.headers['content-type'] !== undefined) {
      (request as IncomingMessage & { body?: string }).body = Buffer.concat(chunks).toString();
    }
    next();
  };
  request.on('data', onData).on('end', onEnd);
}

// HSTS only for an https base URL: an http one is a local install, which must stay reachable over http. Pictures from any https host only with WILCO_REMOTE_IMAGES (a reader's browser would tell the host who reads); people's Google pictures always.
const securityHeaders = (config: Config): Record<string, string> => ({
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  ...(config.baseUrl.startsWith('https:')
    ? { 'Strict-Transport-Security': 'max-age=31536000' }
    : {}),
  'Content-Security-Policy': `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src ${config.remoteImages ? "'self' data: https: blob:" : "'self' data: blob: https://*.googleusercontent.com"}; media-src 'self' blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`,
});

export function configureApp(app: INestApplication, config: Config): void {
  const express = app.getHttpAdapter().getInstance() as {
    disable(setting: string): void;
    set(setting: string, value: unknown): void;
    use(handler: typeof requestContext): void;
    use(path: string, handler: ReturnType<typeof toNodeHandler> | typeof authBodyLimit): void;
    use(path: string, handler: McpHandler['middleware']): void;
    use(path: string, handler: WebhookHandler['middleware']): void;
    use(handler: typeof uploadType): void;
    use(handler: OauthService['wellKnown']): void;
    use(handler: ReturnType<typeof mcpbDownload>): void;
  };
  express.disable('x-powered-by');
  // Node closes an idle kept-alive socket after 5 s, and a client reusing it at that moment gets a reset: the socket outlives common clients' and proxies' idle pools (60 s), and the headers' timeout stands just above it, as Node asks.
  const server = app.getHttpServer() as { keepAliveTimeout: number; headersTimeout: number };
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  // Registered before anything else, so every response carries these, the 404s included.
  const headers = Object.entries(securityHeaders(config));
  app.use((_request: unknown, response: ServerResponse, next: () => void) => {
    for (const [name, value] of headers) response.setHeader(name, value);
    next();
  });
  // Private answers stay out of every cache, errors included: set first, so a route that sets its own (a file, a help picture) replaces it.
  app.use(
    ['/api/v1', '/api/auth'],
    (_request: unknown, response: ServerResponse, next: () => void) => {
      response.setHeader('Cache-Control', 'no-store');
      next();
    },
  );
  // Before Better Auth and every Nest route: they take the client address and the request id from the headers this sets.
  express.set('trust proxy', config.trustedProxies);
  express.use(requestContext);
  // Before the Nest routes and the final 404 handler. Better Auth's allowlist answers every route it does not open.
  express.use('/api/auth', authBodyLimit);
  express.use('/api/auth', toNodeHandler(app.get<Auth>(AUTH)));
  // MCP sign-in's two metadata documents, on their exact paths under /.well-known (design 2026-12-03-wilco-mcp-oauth, decision 2); every other path goes on to the JSON 404.
  express.use(app.get(OauthService).wellKnown);
  // Claude Desktop's add-on, made once here; on its exact path, before the web app, which would answer it with its page.
  express.use(mcpbDownload(config));
  // Before setGlobalPrefix and finishApp, so Nest's body parser never reads an /mcp body: the SDK reads it itself, under its own limit.
  express.use('/mcp', app.get(McpHandler).middleware);
  // GitHub's webhook, also before Nest's body parser: its HMAC is checked on the raw body (code and releases design, "Security").
  express.use('/api/v1/code/github/webhook', app.get(WebhookHandler).middleware);
  // Also before Nest's body parser: a file's upload is read by its route as a stream, so no parser may read it first (attachments design, "Routes").
  express.use(uploadType);
  app.setGlobalPrefix('api/v1', { exclude: ['healthz', 'readyz'] });
  app.enableShutdownHooks();
  app.useGlobalFilters(new ErrorFilter());
}

export async function createApp(config: Config): Promise<INestApplication> {
  // The attachments directory, created when missing; the API does not start when it cannot write there.
  ensureWritable(config.attachments.dir);
  const app = await NestFactory.create(AppModule.forRoot(config), {
    // Tests keep the errors only: an unexpected 500 then prints its cause instead of nothing.
    logger: config.nodeEnv === 'test' ? ['error'] : new ConsoleLogger({ json: true }),
  });
  configureApp(app, config);
  await finishApp(app);
  return app;
}

// Initialises the app, then registers the final handler after every Nest route and the static web handler, so it answers only what nothing else matched. Middleware added after this never runs.
export async function finishApp(app: INestApplication): Promise<void> {
  await app.init();
  app.use((_request: unknown, response: ServerResponse) => sendError(response, genericBody(404)));
}
