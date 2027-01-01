import type { IncomingMessage, ServerResponse } from 'node:http';
import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { type LinkSignIn, linkSignInSchema } from '@wilco/contracts';
import { fromNodeHeaders } from 'better-auth/node';
import { originAllowed, Public } from '../access/auth.guard.js';
import { CONFIG, type Config } from '../config/config.js';
import { apiError } from '../http/api-error.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { AUTH, type Auth } from './auth.js';

// The click on a team member's emailed link (email sign-in design, "The link"). The link opens the web's page `/sign-in/link`, whose one button posts the token here: only that click starts a session, so a mail scanner that opens links cannot use one up.
@Controller('sign-in')
export class LinkSignInController {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  // 400 `link_expired` for a used, unknown or expired link, 400 `name_required` for a new person without a name (the link still works), 403 `cannot_sign_in` for an address that may not sign in to the team now.
  @Public()
  @Post('link')
  @HttpCode(204)
  async signIn(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: ServerResponse,
    @Body(new ZodPipe(linkSignInSchema)) body: LinkSignIn,
  ): Promise<void> {
    if (!this.config.emailSignIn) throw apiError(404, 'not_found', 'Not found');
    // Public, so the guard's origin rule is applied here: no other site may sign a visitor in to someone's account.
    if (!originAllowed('POST', req.headers.origin, this.config.baseUrl))
      throw apiError(403, 'origin_not_allowed', 'This request did not come from wilco.');
    const answer = await this.auth.api.teamLinkVerify({
      body,
      headers: fromNodeHeaders(req.headers),
      asResponse: true,
    });
    // The endpoint's refusal, or the session hook's.
    if (answer.status === 403)
      throw apiError(403, 'cannot_sign_in', 'This address cannot sign in.');
    if (answer.status === 400)
      throw ((await answer.json()) as { code?: unknown }).code === 'name_required'
        ? apiError(400, 'name_required', 'Type your name.')
        : apiError(400, 'link_expired', 'This link has expired. Send a new one.');
    if (answer.status !== 200) throw new Error(`The link check answered ${answer.status}.`);
    for (const cookie of answer.headers.getSetCookie()) res.appendHeader('Set-Cookie', cookie);
  }
}
