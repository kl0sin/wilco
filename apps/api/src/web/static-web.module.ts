import type { ServerResponse } from 'node:http';
import { relative, sep } from 'node:path';
import { type DynamicModule, Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';

// Angular's build emits content-hashed files, which never change and are cached for a year; index.html names the current ones and is always revalidated. Anything else, such as a file copied from public/ (editor.css, theme-boot.js), gets no cache rule. Two shapes: the entry files and media/ carry eight upper-case letters or digits (main-BJ7SZHEL.js, media/font-5B7MZNUA.woff2), and the lazy chunks at the root carry eight base64url characters (chunk-u8I8U6q0.js, chunk-C-JTNzxy.js). A chunk hash must hold an upper-case letter or a digit, so a plain word of eight letters (chunk-settings.js) is not taken for one; the rare real hash of lower-case letters only is then merely revalidated. Nothing in public/ may be named chunk- followed by eight such characters.
const HASHED = /^(media\/)?[^/]+-[A-Z0-9]{8}\.[a-z0-9]+$/;
const HASHED_CHUNK = /^chunk-(?=[\w-]*[A-Z0-9])[\w-]{8}\.js$/;

export function isContentHashed(file: string): boolean {
  return HASHED.test(file) || HASHED_CHUNK.test(file);
}

function cacheHeaders(webDist: string) {
  return (response: ServerResponse, path: string): void => {
    const file = relative(webDist, path).split(sep).join('/');
    if (file === 'index.html') response.setHeader('Cache-Control', 'no-cache');
    else if (isContentHashed(file)) {
      response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  };
}

// Paths the web app never answers: everything under /api, /mcp and /.well-known (in any letter case, as Express routes match; wilco publishes no discovery document, so a client probing for OAuth metadata gets a plain 404, not the app's page), and a file name with an extension where the build puts its files (the root and media/), which names a file, not a page: a file missing from the build (an old chunk asked for by a tab opened before a redeploy) gets the JSON 404, not index.html with status 200. Deeper paths are pages even with a dot in their last segment: a release's page ends in its name (`/projects/DSP/releases/2.4`). Files that exist are served before this is consulted.
const NOT_THE_APP = /^\/(?:api|mcp|\.well-known)(?:\/|$)|^\/(?:media\/)?[^/]*\.[a-z0-9]+$/i;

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
