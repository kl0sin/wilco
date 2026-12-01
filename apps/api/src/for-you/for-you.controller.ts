import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  type ForYou,
  type ForYouLook,
  forYouLookSchema,
  type ForYouNew,
  type ForYouQuery,
  forYouQuery,
  type Release,
  releaseSchema,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { ForYouService } from './for-you.service.js';
import { SeenService } from './seen.service.js';

// For you's routes (design "The API and the contracts"). /api/v1 takes sessions only, so every caller here is a person at the app; a token never reaches them.
@Controller()
export class ForYouController {
  constructor(
    private readonly forYou: ForYouService,
    private readonly seenStamp: SeenService,
  ) {}

  @Get('me/for-you')
  read(
    @CurrentAccess() access: Access,
    @Query(new ZodPipe(forYouQuery)) query: ForYouQuery,
  ): Promise<ForYou> {
    return this.forYou.read(access, query);
  }

  @Get('me/for-you/new')
  async isNew(@CurrentAccess() access: Access): Promise<ForYouNew> {
    return { new: await this.forYou.isNew(access) };
  }

  @Post('me/for-you/look')
  @HttpCode(204)
  look(
    @CurrentAccess() access: Access,
    @Body(new ZodPipe(forYouLookSchema)) body: ForYouLook,
  ): Promise<void> {
    return this.forYou.look(access, body);
  }

  @Post('issues/:key/seen')
  @HttpCode(204)
  seen(@CurrentAccess() access: Access, @Param('key') key: string): Promise<void> {
    return this.seenStamp.seen(access, key);
  }

  @Post('issues/:key/release')
  @HttpCode(200)
  release(@CurrentAccess() access: Access, @Param('key') key: string): Promise<Release> {
    return this.seenStamp.release(access, key);
  }

  @Post('issues/:key/release/undo')
  @HttpCode(204)
  undoRelease(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(releaseSchema)) body: Release,
  ): Promise<void> {
    return this.seenStamp.undoRelease(access, key, body);
  }
}
