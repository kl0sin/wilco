import { ConsoleLogger, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { Config } from './config/config.js';

export async function createApp(config: Config): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.forRoot(config), {
    logger: config.nodeEnv === 'test' ? false : new ConsoleLogger({ json: true }),
  });
  app.setGlobalPrefix('api/v1', {
    exclude: ['healthz', 'readyz', 'api', 'api/{*rest}', 'mcp', 'mcp/{*rest}'],
  });
  app.enableShutdownHooks();
  return app;
}
