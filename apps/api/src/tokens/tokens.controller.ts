import type { ServerResponse } from 'node:http';
import { Body, Controller, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import {
  type CreatedToken,
  type CreateToken,
  createTokenSchema,
  type Token,
  type TokenList,
} from '@wilco/contracts';
import * as z from 'zod';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { TokenService } from './token.service.js';

// Session only, like every route under /api/v1: the guard never reads a bearer, and its Origin check covers the two POSTs.
@Controller('tokens')
export class TokensController {
  constructor(private readonly tokens: TokenService) {}

  @Get()
  list(@CurrentAccess() access: Access): Promise<TokenList> {
    return this.tokens.list(access);
  }

  // The only answer that carries a secret, so no cache may keep it.
  @Post()
  create(
    @CurrentAccess() access: Access,
    @Body(new ZodPipe(createTokenSchema)) body: CreateToken,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<CreatedToken> {
    response.setHeader('Cache-Control', 'no-store');
    return this.tokens.create(access, body);
  }

  @Post(':id/revoke')
  @HttpCode(200)
  revoke(
    @CurrentAccess() access: Access,
    @Param('id', new ZodPipe(z.uuid())) id: string,
  ): Promise<Token> {
    return this.tokens.revoke(access, id);
  }
}
