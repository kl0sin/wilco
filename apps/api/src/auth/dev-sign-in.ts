import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthEndpoint } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';
import { originOf } from '../http/request-context.js';
import { CUSTOMER_SESSION_SECONDS } from '../service/customer-rows.js';
import type { AuthDeps, SignInRules } from './auth.js';

// Password-less sign-in for local use and automated tests. loadConfig refuses it in production. The same four rules as Google's sign-in decide who gets in, with the address's domain standing in for Google's hosted domain and the address taken as verified (it is development only and already trusts the address). The session goes through the same hooks and the same cookie function as the Google callback, so the disabled check, membership and the sign_in entry happen there.
export const devSignIn = ({
  audit,
  admission,
  markDomain,
}: Pick<AuthDeps, 'audit'> & SignInRules): BetterAuthPlugin => ({
  id: 'wilco-dev-sign-in',
  endpoints: {
    devSignIn: createAuthEndpoint(
      '/dev/sign-in',
      {
        method: 'POST',
        body: z.object({ email: z.email(), name: z.string().trim().min(1).max(100) }),
      },
      async (ctx) => {
        const internal = ctx.context.internalAdapter;
        const email = ctx.body.email.toLowerCase();
        const domain = email.slice(email.lastIndexOf('@') + 1);
        // A person who exists keeps their stored name.
        const existing = (await internal.findUserByEmail(email))?.user;
        // A stored customer person signs in as that customer (flows and tests use it): the team's admission rules are not theirs, and the session hook refuses one who may not use the portal.
        const customer = (existing as { kind?: unknown } | undefined)?.kind === 'customer';
        const verdict = customer
          ? 'customer'
          : await admission({ hd: domain, emailVerified: true, email }, existing?.id);
        // A disabled person is refused by the session hook, as at every sign-in.
        if (verdict === 'not_invited') {
          await audit.record({
            action: 'sign_in_rejected',
            outcome: 'denied',
            actor: { kind: 'user', userId: null, credential: null },
            origin: originOf(ctx.headers ?? ctx.request?.headers),
            details: { reason: 'not_invited', method: 'dev', hostedDomain: domain.slice(0, 255) },
          });
          throw new APIError('FORBIDDEN', {
            code: 'not_invited',
            message: 'This account has no access to this wilco.',
          });
        }
        if (verdict === 'domain') markDomain(ctx);
        const create = () =>
          internal
            .createUser({ email, name: ctx.body.name, emailVerified: true }, { method: 'dev' })
            // Two first sign-ins at once: the loser's insert hits the unique address, and the winner's row is the person.
            .catch(async (error: unknown) => {
              const winner = (await internal.findUserByEmail(email))?.user;
              if (winner === undefined) throw error;
              return winner;
            });
        const user = existing ?? (await create());
        const session = await internal.createSession(user.id);
        if (!session) throw new APIError('INTERNAL_SERVER_ERROR', { message: 'No session.' });
        // A customer's cookie lasts as long as their session (Customer Service design, "Sign-in for customers").
        await setSessionCookie(
          ctx,
          { session, user },
          undefined,
          customer ? { maxAge: CUSTOMER_SESSION_SECONDS } : undefined,
        );
        return ctx.json({ userId: user.id });
      },
    ),
  },
});
