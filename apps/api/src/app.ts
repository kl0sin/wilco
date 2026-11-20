import { type IncomingMessage, STATUS_CODES, type ServerResponse } from 'node:http';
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
import { requestContext } from './http/request-context.js';

function sendError(
  response: ServerResponse,
  body: { statusCode: number; code: string; message: string; [key: string]: unknown },
): void {
  response.statusCode = body.statusCode;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(body));
}

// The body for a status with no code of its own: its reason phrase, never the exception's message, so nothing internal leaks. 401 is named for what it means here.
function genericBody(statusCode: number): { statusCode: number; code: string; message: string } {
  const phrase = statusCode === 401 ? 'Unauthenticated' : (STATUS_CODES[statusCode] ?? 'Error');
  const message = phrase.charAt(0) + phrase.slice(1).toLowerCase();
  return { statusCode, code: message.toLowerCase().replaceAll(/\W+/g, '_'), message };
}

// An HttpException whose response carries a string `code` keeps its own body whole, with `statusCode` taken from the exception and a `message` always present; any other gets the generic body for its status. Anything else is a fault: logged here with its stack, answered with the generic 500, and nothing from it reaches the client.
@Catch()
class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('ErrorFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<ServerResponse>();
    if (!(exception instanceof HttpException) || exception.getStatus() >= 500) {
      this.logger.error(
        exception instanceof Error ? (exception.stack ?? exception.message) : String(exception),
      );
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

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
};

export function configureApp(app: INestApplication, config: Config): void {
  const express = app.getHttpAdapter().getInstance() as {
    disable(setting: string): void;
    set(setting: string, value: unknown): void;
    use(handler: typeof requestContext): void;
    use(path: string, handler: ReturnType<typeof toNodeHandler> | typeof authBodyLimit): void;
  };
  express.disable('x-powered-by');
  // Registered before anything else, so every response carries these, the 404s included.
  app.use((_request: unknown, response: ServerResponse, next: () => void) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.setHeader(name, value);
    next();
  });
  // Before Better Auth and every Nest route: they take the client address and the request id from the headers this sets.
  express.set('trust proxy', config.trustedProxies);
  express.use(requestContext);
  // Before the Nest routes and the final 404 handler. Better Auth's allowlist answers every route it does not open.
  express.use('/api/auth', authBodyLimit);
  express.use('/api/auth', toNodeHandler(app.get<Auth>(AUTH)));
  app.setGlobalPrefix('api/v1', { exclude: ['healthz', 'readyz'] });
  app.enableShutdownHooks();
  app.useGlobalFilters(new ErrorFilter());
}

export async function createApp(config: Config): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.forRoot(config), {
    logger: config.nodeEnv === 'test' ? false : new ConsoleLogger({ json: true }),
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
