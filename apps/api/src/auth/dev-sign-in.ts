import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthEndpoint } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';
import { originOf } from '../http/request-context.js';
import type { AuthDeps } from './auth.js';
import { hostedDomainAllowed } from './domain-rule.js';

// Password-less sign-in for local use and automated tests. loadConfig refuses it in production. The session goes through the same hooks and the same cookie function as the Google callback, so the disabled check, membership and the sign_in entry happen there.
export const devSignIn = ({
  config,
  audit,
}: Pick<AuthDeps, 'config' | 'audit'>): BetterAuthPlugin => ({
  id: 'wilco-dev-sign-in',
  endpoints: {
    devSignIn: createAuthEndpoint(
      '/dev/sign-in',
      {
        method: 'POST',
        body: z.object({ email: z.email(), name: z.string().trim().min(1).max(100) }),
      },
      async (ctx) => {
        const domain = ctx.body.email.slice(ctx.body.email.lastIndexOf('@') + 1);
        // The same rule as Google's hosted domain: plain ASCII, then an exact match.
        if (!hostedDomainAllowed({ hd: domain }, config.allowedEmailDomains)) {
          await audit.record({
            action: 'sign_in_rejected',
            outcome: 'denied',
            actor: { kind: 'user', userId: null, credential: null },
            origin: originOf(ctx.headers ?? ctx.request?.headers),
            details: {
              reason: 'domain_not_allowed',
              method: 'dev',
              hostedDomain: domain.toLowerCase().slice(0, 255),
            },
          });
          throw new APIError('FORBIDDEN', {
            code: 'domain_not_allowed',
            message: 'This account is not from an allowed domain.',
          });
        }
        const internal = ctx.context.internalAdapter;
        const email = ctx.body.email.toLowerCase();
        // A person who exists keeps their stored name.
        const user =
          (await internal.findUserByEmail(email))?.user ??
          (await internal.createUser(
            { email, name: ctx.body.name, emailVerified: true },
            { method: 'dev' },
          ));
        const session = await internal.createSession(user.id);
        if (!session) throw new APIError('INTERNAL_SERVER_ERROR', { message: 'No session.' });
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ userId: user.id });
      },
    ),
  },
});
