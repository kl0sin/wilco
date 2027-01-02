import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthEndpoint, createAuthMiddleware } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';
import type { AuditDetails } from '../audit/audit-log.service.js';
import type { EndpointContext, SignInRules } from './auth.js';
import { linkIdentifier, linkRecord } from './link-token.js';

// The team's check of an emailed link. Called from Nest only (link-sign-in.controller.ts): the allowlist keeps it closed over HTTP.
export const TEAM_LINK_PATH = '/team-link/verify';

// A person as a link finds them, by address.
export type LinkPerson = { id: string; name: string; kind: string; verified: boolean };

type Deps = SignInRules & {
  personAt: (address: string) => Promise<LinkPerson | undefined>;
  invitationOpen: (id: string) => Promise<boolean>;
  rejected: (
    context: EndpointContext,
    details: AuditDetails['sign_in_rejected'],
    userId?: string,
  ) => Promise<void>;
};

// What the address of a link proves, for the four rules: its own domain stands in for Google's hosted domain (email sign-in design, "Who gets a link") and it counts as verified, except for a person stored from a Google account whose address Google had not verified. Such a person gets in by their domain or as one who joined, and the stored mark stays as it is, so a link never makes that Google account count as verified.
export const linkClaims = (address: string, person: LinkPerson | undefined) => ({
  byLink: true,
  hd: address.slice(address.lastIndexOf('@') + 1),
  emailVerified: person?.verified ?? true,
  email: address,
});

const expired = () =>
  new APIError('BAD_REQUEST', { code: 'link_expired', message: 'This link has expired.' });
const refused = () =>
  new APIError('FORBIDDEN', { code: 'cannot_sign_in', message: 'This address cannot sign in.' });

// The page shows the address its own address bar names (`as`), so that one must be the token's: somebody could otherwise be shown one address and signed in as another. A click that shows none is taken.
const shownIs = (as: unknown, email: string): boolean =>
  typeof as !== 'string' || as.trim().toLowerCase() === email.toLowerCase();

// A name somebody can read: spaces folded, and something visible in it.
const shownName = (name: string | undefined): string | null => {
  const shown = (name ?? '').replace(/\s+/g, ' ').trim();
  return /[^\s\p{C}]/u.test(shown) ? shown : null;
};

// Better Auth's own check of a magic link uses the token up before anything else, never makes a person here (`disableSignUp`) and removes the linked accounts of a person whose address is not marked verified. This one reads the token first and runs the rules again, and uses it up only when the click will sign somebody in: a missing name is asked for and the same link still works, a person is made only after the rules pass, and no linked account is touched.
export const teamLink = ({ admission, markDomain, personAt, invitationOpen, rejected }: Deps) =>
  ({
    id: 'wilco-team-link',
    endpoints: {
      teamLinkVerify: createAuthEndpoint(
        TEAM_LINK_PATH,
        {
          method: 'POST',
          requireHeaders: true,
          body: z.object({
            token: z.string(),
            as: z.string().optional(),
            name: z.string().optional(),
          }),
        },
        async (ctx) => {
          const internal = ctx.context.internalAdapter;
          const identifier = linkIdentifier(ctx.body.token);
          const record = linkRecord(await internal.findVerificationValue(identifier));
          if (!record || !shownIs(ctx.body.as, record.email)) throw expired();
          const email = record.email.toLowerCase();
          const person = await personAt(email);
          // The stored person's kind decides, never the door: a customer's link opens the portal only.
          if (person?.kind === 'customer') {
            await rejected(ctx, { reason: 'customer_account', method: 'magic_link' }, person.id);
            throw refused();
          }
          const verdict = await admission(linkClaims(email, person), person?.id);
          if (verdict === 'not_invited' || verdict === 'user_disabled') {
            await rejected(ctx, { reason: verdict, method: 'magic_link' }, person?.id);
            throw refused();
          }
          // An invitation's link works only while that invitation is open: not for a person who joined another way since.
          if (record.type === 'invitation' && !(await invitationOpen(record.invitationId)))
            throw expired();
          const name = shownName(ctx.body.name);
          if (!person && name === null)
            throw new APIError('BAD_REQUEST', {
              code: 'name_required',
              message: 'Type your name.',
            });
          // Of two clicks at once, one takes the token.
          if (!(await internal.consumeVerificationValue(identifier))) throw expired();
          const userId =
            person?.id ??
            (
              await internal
                .createUser({ email, name: name!, emailVerified: true }, { method: 'magic-link' })
                // Two links of one new person at once: the loser's insert hits the unique address, and the winner's row is the person.
                .catch(async (error: unknown) => {
                  const winner = (await internal.findUserByEmail(email))?.user;
                  if (winner === undefined) throw error;
                  return winner;
                })
            ).id;
          if (verdict === 'domain') markDomain(ctx);
          // The session hook runs the disabled check and `MembershipService.ensure`, as after Google.
          const session = await internal.createSession(userId);
          const user = await internal.findUserById(userId);
          if (!session || !user)
            throw new APIError('INTERNAL_SERVER_ERROR', { message: 'No session.' });
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ status: true });
        },
      ),
    },
    hooks: {
      before: [
        {
          // The portal's door, also with EMAIL_SIGN_IN off again while a link is out: a team member, or somebody new to the team, is refused before Better Auth's check uses their link up or touches their linked accounts.
          matcher: (context) => context.path === '/magic-link/verify',
          handler: createAuthMiddleware(async (ctx) => {
            const { token, as } = (ctx.query ?? {}) as { token?: unknown; as?: unknown };
            if (typeof token !== 'string') return;
            const record = linkRecord(
              await ctx.context.internalAdapter.findVerificationValue(linkIdentifier(token)),
            );
            // Better Auth answers for a used, unknown or expired link.
            if (!record) return;
            if (!shownIs(as, record.email)) throw expired();
            const person = await personAt(record.email.toLowerCase());
            if (!person) throw expired();
            if (person.kind === 'customer') return;
            await rejected(ctx, { reason: 'user_disabled', method: 'magic_link' }, person.id);
            throw refused();
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
