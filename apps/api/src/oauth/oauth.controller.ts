import type { IncomingMessage, ServerResponse } from 'node:http';
import { Body, Controller, Get, HttpCode, Logger, Post, Query, Req, Res } from '@nestjs/common';
import {
  type AuthorizeAnswer,
  type AuthorizeDecision,
  authorizeDecisionSchema,
  type AuthorizeParams,
  authorizeParamsSchema,
  type AuthorizePreview,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess, Public } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { type OauthAnswer, OauthService, sendOauth } from './oauth.service.js';

type BodyRequest = IncomingMessage & { body?: unknown };

// MCP sign-in (design 2026-12-03-wilco-mcp-oauth). Register and token are public and answer OAuth's own bodies, which they write themselves (decision 11); CLI clients send no Origin, and the guard checks it only for a session. The consent page's two routes are ordinary session routes.
@Controller('oauth')
export class OauthController {
  private readonly logger = new Logger('OAuth');

  constructor(private readonly oauth: OauthService) {}

  // A fault is logged with its stack and answered `server_error`, so no wilco body reaches an OAuth client.
  private async answer(res: ServerResponse, work: () => Promise<OauthAnswer>): Promise<void> {
    try {
      sendOauth(res, await work());
    } catch (error) {
      this.logger.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
      sendOauth(res, { status: 500, body: { error: 'server_error' } });
    }
  }

  @Public()
  @Post('register')
  async register(@Req() req: BodyRequest, @Res() res: ServerResponse): Promise<void> {
    const ip = String(req.headers['x-wilco-client-ip'] ?? '') || 'unknown';
    await this.answer(res, () => this.oauth.register(req.body, ip, req.headers['content-type']));
  }

  @Get('authorize')
  preview(
    @CurrentAccess() access: Access,
    @Query(new ZodPipe(authorizeParamsSchema)) params: AuthorizeParams,
  ): Promise<AuthorizePreview> {
    return this.oauth.preview(access, params);
  }

  @Post('authorize')
  @HttpCode(200)
  decide(
    @CurrentAccess() access: Access,
    @Body(new ZodPipe(authorizeDecisionSchema)) body: AuthorizeDecision,
  ): Promise<AuthorizeAnswer> {
    return this.oauth.decide(access, body);
  }

  @Public()
  @Post('token')
  async token(@Req() req: BodyRequest, @Res() res: ServerResponse): Promise<void> {
    await this.answer(res, () => this.oauth.exchange(req.body, req.headers));
  }
}
