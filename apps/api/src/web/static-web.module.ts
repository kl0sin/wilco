import type { ServerResponse } from 'node:http';
import { basename } from 'node:path';
import { type DynamicModule, Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';

// Angular puts a content hash in the names of the files it emits (main-BJ7SZHEL.js), so they never change; index.html names the current ones.
function setCacheHeaders(response: ServerResponse, path: string): void {
  const name = basename(path);
  if (name === 'index.html') response.setHeader('Cache-Control', 'no-cache');
  else if (/-[A-Z0-9]{8}\.[a-z0-9]+$/.test(name)) {
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
}

// Serves the built web app, answering every other GET outside the reserved paths with its index.html so deep links work.
@Module({})
export class StaticWebModule {
  static forRoot(webDist: string): DynamicModule {
    return {
      module: StaticWebModule,
      imports: [
        ServeStaticModule.forRoot({
          rootPath: webDist,
          exclude: ['/api{/*path}', '/mcp{/*path}'],
          serveStaticOptions: { setHeaders: setCacheHeaders },
        }),
      ],
    };
  }
}
