import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { type Follow, type FollowBody, followBodySchema } from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { FollowService } from './follow.service.js';

// Following's routes (design "The API and the contracts"): a reader of the issue, session callers only (/api/v1).
@Controller('issues/:key/follow')
export class FollowController {
  constructor(private readonly follows: FollowService) {}

  @Get()
  read(@CurrentAccess() access: Access, @Param('key') key: string): Promise<Follow> {
    return this.follows.read(access, key);
  }

  @Put()
  put(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(followBodySchema)) body: FollowBody,
  ): Promise<Follow> {
    return this.follows.put(access, key, body);
  }
}
