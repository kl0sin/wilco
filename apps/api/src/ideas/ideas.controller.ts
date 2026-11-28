import type { ServerResponse } from 'node:http';
import { Controller, Get, Param, Res } from '@nestjs/common';
import type { IdeasBoard, IdeaState } from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { IdeasService } from './ideas.service.js';

// The Ideas board's reads (Ideas design, "API"). They answer no-store, as the stream does: a share or an update taken back must not stay in a browser's cache.
@Controller('ideas')
export class IdeasController {
  constructor(private readonly ideas: IdeasService) {}

  @Get()
  board(
    @CurrentAccess() access: Access,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<IdeasBoard> {
    response.setHeader('Cache-Control', 'no-store');
    return this.ideas.board(access);
  }

  @Get(':key')
  idea(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<IdeaState> {
    response.setHeader('Cache-Control', 'no-store');
    return this.ideas.idea(access, key);
  }
}
