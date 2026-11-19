import { STATUS_CODES, type ServerResponse } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  ConsoleLogger,
  type ExceptionFilter,
  HttpException,
  type INestApplication,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { Config } from './config/config.js';

function sendError(
  response: ServerResponse,
  body: { statusCode: number; code: string; message: string },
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

// An exception whose response carries a string `code` keeps its own body; any other gets the generic body for its status.
@Catch(HttpException)
class HttpErrorFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost): void {
    const statusCode = exception.getStatus();
    const body = exception.getResponse() as { code?: unknown; message?: unknown };
    sendError(
      host.switchToHttp().getResponse<ServerResponse>(),
      typeof body === 'object' && typeof body.code === 'string'
        ? {
            statusCode,
            code: body.code,
            message:
              typeof body.message === 'string' ? body.message : genericBody(statusCode).message,
          }
        : genericBody(statusCode),
    );
  }
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
};

export function configureApp(app: INestApplication, _config: Config): void {
  (app.getHttpAdapter().getInstance() as { disable(setting: string): void }).disable(
    'x-powered-by',
  );
  // Registered before anything else, so every response carries these, the 404s included.
  app.use((_request: unknown, response: ServerResponse, next: () => void) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.setHeader(name, value);
    next();
  });
  app.setGlobalPrefix('api/v1', { exclude: ['healthz', 'readyz'] });
  app.enableShutdownHooks();
  app.useGlobalFilters(new HttpErrorFilter());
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
