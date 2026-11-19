import type { ServerResponse } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  ConsoleLogger,
  type ExceptionFilter,
  type INestApplication,
  NotFoundException,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { Config } from './config/config.js';

const NOT_FOUND = JSON.stringify({ statusCode: 404, code: 'not_found', message: 'Not found' });

function sendNotFound(response: ServerResponse): void {
  response.statusCode = 404;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(NOT_FOUND);
}

// Nest answers unknown paths under the global prefix itself; this gives them the same body as every other 404.
@Catch(NotFoundException)
class NotFoundFilter implements ExceptionFilter {
  catch(_exception: NotFoundException, host: ArgumentsHost): void {
    sendNotFound(host.switchToHttp().getResponse<ServerResponse>());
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
  app.useGlobalFilters(new NotFoundFilter());
}

export async function createApp(config: Config): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.forRoot(config), {
    logger: config.nodeEnv === 'test' ? false : new ConsoleLogger({ json: true }),
  });
  configureApp(app, config);
  await app.init();
  // Registered after init, so every Nest route and the static web handler come first; this answers only what nothing else matched.
  app.use((_request: unknown, response: ServerResponse) => sendNotFound(response));
  return app;
}
