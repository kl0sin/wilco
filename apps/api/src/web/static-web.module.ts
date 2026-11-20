import type { ServerResponse } from 'node:http';
import { relative, sep } from 'node:path';
import { type DynamicModule, Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';

// Angular's build emits content-hashed files (main-BJ7SZHEL.js) at the root of its output and under media/, so those never change and are cached for a year; index.html names the current ones and is always revalidated. Anything else, such as a file copied from public/, gets no cache rule.
const HASHED = /^(media\/)?[^/]+-[A-Z0-9]{8}\.[a-z0-9]+$/;

function cacheHeaders(webDist: string) {
  return (response: ServerResponse, path: string): void => {
    const file = relative(webDist, path).split(sep).join('/');
    if (file === 'index.html') response.setHeader('Cache-Control', 'no-cache');
    else if (HASHED.test(file)) {
      response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  };
}

// Paths the web app never answers: everything under /api and /mcp (in any letter case, as Express routes match), and a path whose last segment has a file extension, which names a file, not a page: a file missing from the build (an old chunk asked for by a tab opened before a redeploy) gets the JSON 404, not index.html with status 200. Files that exist are served before this is consulted.
const NOT_THE_APP = /^\/(?:api|mcp)(?:\/|$)|\.[a-z0-9]+$/i;

// Serves the built web app, answering every other GET with its index.html so deep links work.
@Module({})
export class StaticWebModule {
  static forRoot(webDist: string): DynamicModule {
    return {
      module: StaticWebModule,
      imports: [
        ServeStaticModule.forRoot({
          rootPath: webDist,
          exclude: NOT_THE_APP,
          serveStaticOptions: { setHeaders: cacheHeaders(webDist) },
        }),
      ],
    };
  }
}
