import type { ServerResponse } from 'node:http';
import { join } from 'node:path';
import { Controller, Get, Param, Res } from '@nestjs/common';
import type { HelpDoc, HelpIndex } from '@wilco/contracts';
import { apiError } from '../http/api-error.js';
import { Guide } from './guide.js';

type FileResponse = ServerResponse & {
  sendFile(path: string, options: object, done: (error?: Error) => void): void;
};

const notFound = () => apiError(404, 'help_not_found', 'There is no such help page.');

// Help for anyone signed in (help prototype, notes.md "How the app gets the pages"): the index, each page's Markdown and the guide's pictures, Admin pages included. The images route comes first, so `images/<name>` is never read as a page.
@Controller('help')
export class HelpController {
  constructor(private readonly guide: Guide) {}

  @Get()
  index(): HelpIndex {
    return this.guide.index;
  }

  @Get('images/:name')
  image(@Param('name') name: string, @Res() response: FileResponse): void {
    const image = this.guide.image(name);
    if (!image) throw notFound();
    response.setHeader('Content-Type', image.type);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    // Kept, but asked again each time: the ETag answers 304 until a new version changes the picture.
    response.setHeader('Cache-Control', 'private, no-cache');
    response.sendFile(
      image.file,
      { root: join(this.guide.dir, 'images'), cacheControl: false, dotfiles: 'deny' },
      (error) => {
        if (error && !response.headersSent) {
          response.statusCode = 404;
          response.end();
        }
      },
    );
  }

  @Get(':category/:page')
  page(@Param('category') category: string, @Param('page') page: string): HelpDoc {
    const doc = this.guide.doc(`${category}/${page}`);
    if (!doc) throw notFound();
    return doc;
  }
}
