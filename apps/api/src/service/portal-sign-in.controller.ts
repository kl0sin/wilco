import type { IncomingMessage, ServerResponse } from 'node:http';
import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import {
  type PortalHello,
  type PortalSignedIn,
  type PortalSignIn,
  portalSignInSchema,
} from '@wilco/contracts';
import { isAPIError } from 'better-auth/api';
import { fromNodeHeaders } from 'better-auth/node';
import type { Kysely } from 'kysely';
import { originAllowed, Public } from '../access/auth.guard.js';
import { AUTH, type Auth } from '../auth/auth.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError } from '../http/api-error.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { CUSTOMER_SESSION_SECONDS } from './customer-rows.js';

// A page of the portal to open after sign-in; anything else opens the portal's start.
const portalPage = (next: string | undefined): string =>
  next !== undefined && /^\/support(\/[^/\\]|$|\?)/.test(next) ? next : '/support';

// The portal's two routes before sign-in (Customer Service design, "Sign-in for customers"). The link in the email opens the portal's page, whose one button posts the token here: only that click starts a session, so a mail scanner that opens links cannot use one up.
@Controller('portal')
export class PortalSignInController {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(KYSELY) private readonly db: Kysely<DB>,
  ) {}

  @Public()
  @Get('hello')
  async hello(): Promise<PortalHello> {
    const { name } = await this.db
      .selectFrom('organisation')
      .select('name')
      .executeTakeFirstOrThrow();
    return {
      organisation: name,
      mail: this.config.mail !== undefined,
      ...(this.config.emailSignIn ? { teamMail: true } : {}),
    };
  }

  // Runs Better Auth's check of the token in process and hands its session cookie on, made to last the customer's 30 days. A used, unknown or expired token is 400 `link_expired`; a person who may not sign in (disabled, removed, an archived company, a team member) is 403 `cannot_sign_in`.
  @Public()
  @Post('sign-in')
  @HttpCode(200)
  async signIn(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: ServerResponse,
    @Body(new ZodPipe(portalSignInSchema)) body: PortalSignIn,
  ): Promise<PortalSignedIn> {
    // Public, so the guard's origin rule is applied here: no other site may sign a visitor in to someone's account.
    if (!originAllowed('POST', req.headers.origin, this.config.baseUrl))
      throw apiError(403, 'origin_not_allowed', 'This request did not come from wilco.');
    const cannot = () => apiError(403, 'cannot_sign_in', 'This address cannot sign in.');
    const expired = () => apiError(400, 'link_expired', 'This link has expired. Send a new one.');
    // `as` is for the check before Better Auth's own (team-link.ts), which drops it.
    const query = { token: body.token, as: body.as };
    const answer = await this.auth.api
      .magicLinkVerify({
        query,
        headers: fromNodeHeaders(req.headers),
        asResponse: true,
      })
      // A team member's link, or one whose page shows another address, refused before Better Auth's check (team-link.ts): thrown, not answered.
      .catch((error: unknown) => {
        if (isAPIError(error) && error.statusCode === 403) throw cannot();
        throw isAPIError(error) && error.statusCode === 400 ? expired() : error;
      });
    // The session hook's refusal.
    if (answer.status === 403) throw cannot();
    // Better Auth answers a token it does not take with a redirect that names the error.
    if (/[?&]error=/.test(answer.headers.get('location') ?? '')) throw expired();
    if (answer.status !== 200) throw new Error(`The link check answered ${answer.status}.`);
    for (const cookie of answer.headers.getSetCookie())
      res.appendHeader(
        'Set-Cookie',
        cookie.includes('session_token=')
          ? cookie.replace(/Max-Age=\d+/i, `Max-Age=${CUSTOMER_SESSION_SECONDS}`)
          : cookie,
      );
    return { next: portalPage(body.next) };
  }
}
