import { Logger } from '@nestjs/common';
import { betterAuth, type BetterAuthPlugin, type GenericEndpointContext } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { magicLink } from 'better-auth/plugins/magic-link';
import type { Kysely } from 'kysely';
import type { RequestOrigin } from '../access/caller.js';
import type { AuditDetails, AuditLogService } from '../audit/audit-log.service.js';
import type { Config } from '../config/config.js';
import type { DB } from '../db/db.types.js';
import { Limiter } from '../http/limiter.js';
import { originOf } from '../http/request-context.js';
import { signInMail, teamSignInMail, welcomeMail } from '../mail/mail-texts.js';
import { LINK_SECONDS, queueMail } from '../mail/outbox.js';
import { devSignIn } from './dev-sign-in.js';
import type { InvitationsService } from '../people/invitations.service.js';
import { CUSTOMER_SESSION_SECONDS, customerStanding } from '../service/customer-rows.js';
import { type Admission, addressKey, admit, hostedDomainAllowed, untagged } from './domain-rule.js';
import { linkClaims, type LinkPerson, TEAM_LINK_PATH, teamLink } from './team-link.js';

export const AUTH: unique symbol = Symbol('AUTH');

const logger = new Logger('BetterAuth');

export type AuthDeps = {
  db: Kysely<DB>;
  config: Config;
  audit: AuditLogService;
  invitations: Pick<InvitationsService, 'openFor' | 'acceptedBy' | 'isOpen'>;
  // A sign-in mail was queued: the outbox sends it now. Never awaited, so the answer takes as long for an address that gets no mail.
  mailQueued: () => void;
  // Runs just before a session is inserted, after the disabled check. `viaDomain`: this very sign-in was let in by an allowed hosted domain. A throw stops the sign-in.
  beforeSession: (
    user: { id: string; email: string },
    origin: RequestOrigin,
    viaDomain: boolean,
  ) => Promise<void>;
};

// What the development sign-in and the emailed link share with Google's: the four rules, and the mark a domain admission leaves for the session hook of the same request.
export type SignInRules = {
  admission: (
    claims: { hd: unknown; emailVerified: boolean; email: string; byLink?: boolean },
    userId: string | undefined,
  ) => Promise<Admission | 'not_invited' | 'user_disabled'>;
  markDomain: (context: EndpointContext) => void;
};

export type EndpointContext = GenericEndpointContext | null;

const NOT_FOUND = { statusCode: 404, code: 'not_found', message: 'Not found' };

// Only these routes reach Better Auth, so a route an upgrade adds stays closed. The closed ones answer like every other unmatched request.
const allowlist = (open: ReadonlySet<string>): BetterAuthPlugin => ({
  id: 'wilco-allowlist',
  onRequest: async (request) => {
    const path = new URL(request.url).pathname.replace(/^\/api\/auth/, '');
    if (open.has(`${request.method} ${path}`)) return;
    return { response: Response.json(NOT_FOUND, { status: 404 }) };
  },
});

// `context.path` is the route template: `/callback/:id` for Google. Outside an endpoint (a call from Nest code) there is no context.
const originFrom = (context: EndpointContext): RequestOrigin =>
  originOf(context?.headers ?? context?.request?.headers);
const methodOf = (context: EndpointContext): 'dev' | 'google' | 'magic_link' =>
  context?.path === '/dev/sign-in'
    ? 'dev'
    : context?.path === '/magic-link/verify' || context?.path === TEAM_LINK_PATH
      ? 'magic_link'
      : 'google';
// The request id requestContext set (http/request-context.ts): the same in every context Better Auth builds for one request. None outside a request.
const requestIdOf = (context: EndpointContext): string | null =>
  (context?.headers ?? context?.request?.headers)?.get('x-request-id') ?? null;

// A page of the team's app to open after sign-in, kept in the link; null for its start and for anything that is not one path of it (another site, the sign-in pages, the customers' portal). The web checks it again (`returnPath`).
const teamPage = (next: unknown): string | null =>
  typeof next === 'string' &&
  next !== '/' &&
  /^\/(?![/\\])[^\s\p{Cc}]*$/u.test(next) &&
  !/^\/(?:sign-in|support)(?:[/?#]|$)/.test(next)
    ? next
    : null;

export function createAuth({
  db,
  config,
  audit,
  invitations,
  mailQueued,
  beforeSession,
}: AuthDeps) {
  const open = new Set([
    'POST /sign-out',
    'GET /error',
    ...(config.google
      ? ['POST /sign-in/social', 'GET /callback/google', 'POST /callback/google']
      : []),
    ...(config.devSignIn ? ['POST /dev/sign-in'] : []),
    // Customers, and with EMAIL_SIGN_IN the team, ask for a link here (Customer Service design, "Sign-in for customers"). The plugin's own GET /magic-link/verify stays closed: a mail scanner that opens links gets 404 and cannot use a token; the portal's page posts it to /api/v1/portal/sign-in.
    'POST /sign-in/magic-link',
  ]);

  // How many links an hour (email sign-in design, "The link"), the address counted without its +tag. Five for one address from one client, so a stranger who uses theirs up takes none from its owner; sixty from one client, whatever the addresses; twenty for one address from everywhere. Each counts only what the one before let through. Past a limit the answer stays the same.
  const HOUR = 60 * 60 * 1000;
  const linksPerPair = new Limiter(5, HOUR);
  const linksPerClient = new Limiter(60, HOUR);
  const linksPerAddress = new Limiter(20, HOUR);
  const linkAllowed = (key: string, context: EndpointContext): boolean => {
    const address = untagged(key);
    const client = originFrom(context).ip ?? '';
    return (
      linksPerPair.hit(`${client} ${address}`).allowed &&
      // A welcome mail is a call from Nest code, with no client to count.
      (!context?.request || linksPerClient.hit(client).allowed) &&
      linksPerAddress.hit(address).allowed
    );
  };

  // Who an emailed link's address belongs to. A Gmail address is one mailbox however its dots are typed (`addressKey`), so another spelling finds the person already stored and never makes a second one. ponytail: every stored Gmail address is read and keyed for a Gmail address not stored as typed; store the key on `user` past some thousands of people.
  const personAt = async (address: string): Promise<LinkPerson | undefined> => {
    const people = db
      .selectFrom('user')
      .select(['id', 'name', 'kind', 'email', 'email_verified as verified']);
    const exact = await people.where('email', '=', address).executeTakeFirst();
    const key = addressKey(address);
    if (exact || !key?.endsWith('@gmail.com')) return exact;
    const gmail = await people
      .where((eb) =>
        eb.or([eb('email', 'like', '%@gmail.com'), eb('email', 'like', '%@googlemail.com')]),
      )
      .execute();
    return gmail.find((person) => addressKey(person.email) === key);
  };

  // Whether somebody is stored under the same address less its +tag. Asked only for an address of an allowed domain, which holds no character LIKE reads. ponytail: reads every stored address of that domain; store the key on `user` past some thousands of people.
  const storedUntagged = async (address: string): Promise<boolean> => {
    const key = untagged(addressKey(address) ?? '');
    const people = await db
      .selectFrom('user')
      .select('email')
      .where('email', 'like', `%${key.slice(key.lastIndexOf('@'))}`)
      .execute();
    return people.some(({ email }) => untagged(addressKey(email) ?? '') === key);
  };

  const organisationName = async (): Promise<string> =>
    (await db.selectFrom('organisation').select('name').executeTakeFirstOrThrow()).name;

  // The one answer to "email me a link", whatever page asked: the stored person's kind decides what is mailed, never a field from the browser. Every address gets the same answer.
  const sendLink = async (
    asked: { email: string; token: string; metadata?: Record<string, unknown> },
    context?: EndpointContext,
  ): Promise<void> => {
    // An install that cannot send mail queues none: it would go out stale once mail is set up.
    if (!config.mail) return;
    const address = asked.email.trim().toLowerCase();
    const key = addressKey(address);
    if (key === null || !linkAllowed(key, context ?? null)) return;
    const person = config.emailSignIn ? await personAt(address) : undefined;
    if (!config.emailSignIn || person?.kind === 'customer')
      return sendPortalLink(address, asked, context);
    await sendTeamLink(address, person, asked.token, context);
  };

  // The team's link, only to an address the four rules let in now. A refusal is logged without the address (nor its domain: nobody proved it).
  const sendTeamLink = async (
    address: string,
    person: LinkPerson | undefined,
    token: string,
    context?: EndpointContext,
  ): Promise<void> => {
    const verdict = await admission(linkClaims(address, person), person?.id);
    if (verdict === 'not_invited' || verdict === 'user_disabled')
      return rejected(
        originFrom(context ?? null),
        { reason: verdict, method: 'magic_link' },
        person?.id,
      );
    const link = new URL('/sign-in/link', config.baseUrl);
    link.searchParams.set('token', token);
    link.searchParams.set('as', address);
    const next = teamPage((context?.body as { callbackURL?: unknown } | undefined)?.callbackURL);
    if (next !== null) link.searchParams.set('next', next);
    if (!person) link.searchParams.set('new', '1');
    await queueMail(db, {
      to: address,
      kind: 'sign_in',
      ...teamSignInMail({
        org: await organisationName(),
        name: person?.name ?? null,
        link: link.toString(),
      }),
    });
    mailQueued();
  };

  // Mails a portal link only to a customer person who may use the portal now; every other address gets no mail. `welcome` (Organisation › Customers' "Email them the portal address", a call from Nest code only) words it as a welcome.
  const sendPortalLink = async (
    address: string,
    { token, metadata }: { token: string; metadata?: Record<string, unknown> },
    context?: EndpointContext,
  ): Promise<void> => {
    const person = await db
      .selectFrom('user as u')
      .innerJoin('customer_person as p', 'p.user_id', 'u.id')
      .innerJoin('customer_company as c', 'c.id', 'p.company_id')
      .select(['u.id', 'u.name', 'c.name as company'])
      .where('u.email', '=', address)
      .where('u.kind', '=', 'customer')
      .executeTakeFirst();
    if (!person || typeof (await customerStanding(db, person.id)) !== 'object') return;
    const callback = (context?.body as { callbackURL?: unknown } | undefined)?.callbackURL;
    const link = new URL('/support/sign-in/link', config.baseUrl);
    link.searchParams.set('token', token);
    link.searchParams.set('as', address);
    if (
      typeof callback === 'string' &&
      callback.startsWith('/support/') &&
      !callback.startsWith('/support//')
    )
      link.searchParams.set('next', callback);
    const org = await organisationName();
    const welcome = metadata?.kind === 'welcome' && !context?.request;
    await queueMail(db, {
      to: address,
      kind: welcome ? 'welcome' : 'sign_in',
      ...(welcome
        ? welcomeMail({
            org,
            name: person.name,
            company: person.company,
            portal: new URL('/support', config.baseUrl).toString(),
            link: link.toString(),
          })
        : signInMail({ org, name: person.name, link: link.toString() })),
    });
    mailQueued();
  };

  // Nobody is signed in yet, so the actor is a person with no id. A disabled person is named as the target. Never an email address.
  const rejected = (
    origin: RequestOrigin,
    details: AuditDetails['sign_in_rejected'],
    userId?: string,
  ): Promise<void> =>
    audit.record({
      action: 'sign_in_rejected',
      outcome: 'denied',
      actor: { kind: 'user', userId: null, credential: null },
      origin,
      ...(userId === undefined ? {} : { target: { type: 'user', id: userId } }),
      details,
    });

  // Who signed in or out, for the entry of either action.
  const bySession = (session: { id: string; userId: string }, context: EndpointContext) =>
    ({
      outcome: 'success',
      actor: {
        kind: 'user',
        userId: session.userId,
        credential: { kind: 'session', id: session.id },
      },
      origin: originFrom(context),
    }) as const;

  const userRow = (userId: string) =>
    db
      .selectFrom('user')
      .select(['id', 'email', 'disabled_at', 'kind'])
      .where('id', '=', userId)
      .executeTakeFirst();

  // Who gets in (sign-in invitations design), read before any row of this sign-in is written, so a refusal leaves nothing behind. `userId` is the stored person, if any: one with no organisation binding counts as new.
  const admission: SignInRules['admission'] = async (claims, userId) => {
    const byDomain = hostedDomainAllowed({ hd: claims.hd }, config.allowedEmailDomains);
    // Nobody stored, so nobody disabled or bound: a domain person's first sign-in with Google needs no query. It runs inside Better Auth's open create transaction, and a second pool connection taken there by many first sign-ins at once could wait out the pool.
    if (userId === undefined && byDomain && !claims.byLink) return 'domain';
    const person =
      userId === undefined
        ? undefined
        : await db
            .selectFrom('user')
            .select((eb) => [
              'disabled_at',
              eb
                .exists(
                  eb
                    .selectFrom('role_binding')
                    .select('id')
                    .whereRef('principal_id', '=', 'user.id')
                    .where('principal_type', '=', 'user')
                    .where('scope_type', '=', 'organisation'),
                )
                .as('bound'),
            ])
            .where('id', '=', userId)
            .executeTakeFirst();
    const key = addressKey(claims.email);
    return admit(
      {
        ...claims,
        bound: person?.bound === true,
        disabled: person?.disabled_at != null,
        openInvitation:
          key !== null && (await invitations.openFor(db, key, { lock: false })) !== undefined,
        acceptedInvitation: userId !== undefined && (await invitations.acceptedBy(userId)),
        storedUntagged:
          userId === undefined &&
          byDomain &&
          claims.byLink === true &&
          (await storedUntagged(claims.email)),
      },
      config,
    );
  };

  // A sign-in let in by an allowed domain, by request id, until the session hook of the same request takes it: the session carries no `hd`, and `ensure` gives a first binding only to someone admitted in this sign-in. No mark means no domain admission. ponytail: a mark whose request never reaches the session hook (a database failure in between, a failed parallel create) stays until the process restarts, a few bytes each; prune by age if that ever shows.
  const viaDomain = new Set<string>();
  const markDomain: SignInRules['markDomain'] = (context) => {
    const id = requestIdOf(context);
    if (id !== null) viaDomain.add(id);
  };
  const takeDomain = (context: EndpointContext): boolean => {
    const id = requestIdOf(context);
    return id !== null && viaDomain.delete(id);
  };

  // wilco never uses Google's tokens after sign-in, so none is written.
  const withoutTokens = async <T extends object>(account: T) => ({
    data: { ...account, accessToken: null, refreshToken: null, idToken: null },
  });

  // Better Auth refuses the link (accountLinking below) before any hook of ours sees the person, and answers with a redirect to the sign-in page: the refusal is read off that answer.
  const refusedLink: BetterAuthPlugin = {
    id: 'wilco-refused-link',
    hooks: {
      after: [
        {
          matcher: (context) => context.path === '/callback/:id',
          handler: createAuthMiddleware(async (context) => {
            const location = context.context.responseHeaders?.get('location') ?? '';
            if (/[?&]error=account_not_linked(&|$)/.test(location))
              await rejected(originFrom(context), {
                reason: 'account_not_linked',
                method: 'google',
              });
          }),
        },
      ],
    },
  };

  return betterAuth({
    appName: 'wilco',
    // Level and text only: the extra arguments can be an error whose detail names a person.
    logger: {
      log: (level, message) => {
        if (level === 'error') logger.error(message);
        else if (level === 'warn') logger.warn(message);
        else if (level === 'debug') logger.debug(message);
        else logger.log(message);
      },
    },
    // A failed Google callback and Better Auth's own error page both land on the sign-in page with `?error=<code>`, in every environment; the page shows a fixed sentence for any code.
    onAPIError: { errorURL: '/sign-in' },
    telemetry: { enabled: false }, // already the default; BETTER_AUTH_TELEMETRY_ENDPOINT is refused by loadConfig
    baseURL: config.baseUrl,
    secret: config.authSecret,
    database: { db, type: 'postgres', transaction: true },
    advanced: {
      database: { generateId: 'uuid' }, // id left out of the insert, so the column default uuidv7() applies
      ipAddress: { ipAddressHeaders: ['x-wilco-client-ip'] }, // set by requestContext from the socket or a trusted proxy
      disableOriginCheck: false, // the default is true under NODE_ENV=test: keep the tests honest
    },
    user: {
      fields: { emailVerified: 'email_verified', createdAt: 'created_at', updatedAt: 'updated_at' },
      additionalFields: {
        kind: { type: 'string', required: false, input: false, defaultValue: 'internal' },
        disabledAt: { type: 'date', required: false, input: false, fieldName: 'disabled_at' },
        avatar: { type: 'string', required: false, input: false },
        // Read with the session, so the guard stamps a visit only once the hour has passed (connect and people design).
        lastSeenAt: { type: 'date', required: false, input: false, fieldName: 'last_seen_at' },
      },
      // Runs for create-user, link-account and every returning sign-in with the fresh Google claims, before any row is written.
      validateUserInfo: async ({ user, source }, context) => {
        if (source.method !== 'oauth') return;
        // A customer's address is a customer's account (Customer Service design, "Who manages what": one address is one kind of account): never a team session. Better Auth refuses an unlinked Google account before this runs, so this stops one that is linked.
        if (user.id !== undefined && (await userRow(user.id))?.kind === 'customer') {
          await rejected(
            originFrom(context),
            { reason: 'customer_account', method: 'google' },
            user.id,
          );
          return {
            error: 'customer_account',
            errorDescription: 'This address signs in to the support portal.',
          };
        }
        const hd = source.oauth?.profile?.hd;
        // sign-in and link-account pass the stored id; create-user passes none. `emailVerified` is Google's email_verified.
        const verdict = await admission(
          { hd, emailVerified: user.emailVerified === true, email: user.email ?? '' },
          user.id,
        );
        if (verdict === 'user_disabled') {
          await rejected(
            originFrom(context),
            { reason: 'user_disabled', method: 'google' },
            user.id,
          );
          return { error: 'user_disabled', errorDescription: 'This account has been disabled.' };
        }
        if (verdict === 'not_invited') {
          await rejected(originFrom(context), {
            reason: 'not_invited',
            method: 'google',
            hostedDomain: typeof hd === 'string' ? hd.toLowerCase().slice(0, 255) : null,
          });
          return {
            error: 'not_invited',
            errorDescription: 'This Google account has no access to this wilco.',
          };
        }
        if (verdict === 'domain') markDomain(context);
        return;
      },
    },
    session: {
      // Better Auth's own defaults, stated: a session lives seven days after its last renewal, and a request renews it once it is a day old. A session in use lives on to the 30-day cap of the guard (SESSION_MAX_AGE_MS); one not used for seven days ends.
      expiresIn: 7 * 24 * 60 * 60,
      updateAge: 24 * 60 * 60,
      // No cookieCache: the guard needs the database's answer on every request to stop a disabled or capped session at once.
      fields: {
        userId: 'user_id',
        expiresAt: 'expires_at',
        ipAddress: 'ip_address',
        userAgent: 'user_agent',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
    },
    account: {
      // A Google account signs in only as the person it first signed in as. Better Auth would otherwise give an existing person, found by address, to any Google account with that address: a recycled address would take over the old person's row and role. A refusal lands on `/sign-in?error=account_not_linked`.
      accountLinking: { enabled: false },
      encryptOAuthTokens: true, // a second line behind the hooks that drop the tokens
      fields: {
        userId: 'user_id',
        accountId: 'account_id',
        providerId: 'provider_id',
        accessToken: 'access_token',
        refreshToken: 'refresh_token',
        idToken: 'id_token',
        accessTokenExpiresAt: 'access_token_expires_at',
        refreshTokenExpiresAt: 'refresh_token_expires_at',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
    },
    verification: {
      fields: { expiresAt: 'expires_at', createdAt: 'created_at', updatedAt: 'updated_at' },
    },
    // No `hd` option: every domain decision goes through hostedDomainAllowed, so it is logged.
    socialProviders: config.google
      ? {
          google: {
            clientId: config.google.clientId,
            clientSecret: config.google.clientSecret,
            disableIdTokenSignIn: true,
            prompt: 'select_account',
          },
        }
      : {},
    databaseHooks: {
      account: {
        create: { before: withoutTokens },
        update: { before: withoutTokens },
      },
      session: {
        create: {
          // Every sign-in path creates its session through here. The row has no id yet.
          before: async (session, context) => {
            // Taken first, so a refusal below leaves no mark behind.
            const byDomain = takeDomain(context);
            const origin = originFrom(context);
            const user = await userRow(session.userId);
            const refuse = async () => {
              await rejected(
                origin,
                { reason: 'user_disabled', method: methodOf(context) },
                session.userId,
              );
              return new APIError('FORBIDDEN', {
                code: 'user_disabled',
                message: 'This account has been disabled.',
              });
            };
            if (!user || user.disabled_at) throw await refuse();
            // A customer person joins no organisation (Customer Service design, "Words"): no binding is ever made, and the session lasts 30 days from now, refused unless they are in a company that is not archived. A team member never signs in at the customers' door, only by the team's own link.
            if (user.kind === 'customer') {
              // Never by the team's link, whatever let it get here.
              if (context?.path === TEAM_LINK_PATH) throw await refuse();
              if (typeof (await customerStanding(db, user.id)) !== 'object') throw await refuse();
              const createdAt = session.createdAt ?? new Date();
              return {
                data: {
                  ...session,
                  createdAt,
                  expiresAt: new Date(createdAt.getTime() + CUSTOMER_SESSION_SECONDS * 1000),
                },
              };
            }
            if (context?.path === '/magic-link/verify') throw await refuse();
            try {
              await beforeSession({ id: user.id, email: user.email }, origin, byDomain);
            } catch (error) {
              // `ensure` found the person not admitted now (an invitation cancelled since the check above, say). Written here, after its transaction rolled back.
              if (error instanceof APIError && error.body?.code === 'not_invited')
                await rejected(
                  origin,
                  { reason: 'not_invited', method: methodOf(context) },
                  user.id,
                );
              throw error;
            }
          },
          after: (session, context) =>
            audit.record({
              action: 'sign_in',
              ...bySession(session, context),
              details: { method: methodOf(context) },
            }),
        },
        delete: {
          // Sessions that expire or that wilco ends itself are not sign-outs.
          after: async (session, context) => {
            if (context?.path === '/sign-out')
              await audit.record({ action: 'sign_out', ...bySession(session, context) });
          },
        },
      },
    },
    // Each path has its own count per address, and a count falls back to zero only after a whole window passes with no request on it: the limit is how many come in a row without such a pause, not a rate. The built-in rule allows 3 sign-in attempts in a row for paths that start with /sign-in, too few for an office behind one address, so the Google start allows 20. Every other path, /dev/sign-in among them, falls under the general 100. A flows run signs in through /dev/sign-in from one address over and over for many minutes, past 100 with no 10 s pause, so the development sign-in, which exists only in development, gets a count no run reaches; a production install has no such rule. The memory store is one map per process.
    rateLimit: {
      enabled: config.nodeEnv !== 'test',
      storage: 'memory',
      customRules: {
        '/sign-in/social': { window: 10, max: 20 },
        // With the team's links an office behind one address asks here too, as many in a row as the Google start allows; the limits an hour stay (`linkAllowed`).
        '/sign-in/magic-link': config.emailSignIn
          ? { window: 10, max: 20 }
          : { window: 60, max: 5 },
        ...(config.devSignIn ? { '/dev/sign-in': { window: 10, max: 10_000 } } : {}),
      },
    },
    plugins: [
      allowlist(open),
      refusedLink,
      ...(config.devSignIn ? [devSignIn({ audit, admission, markDomain })] : []),
      // 15 minutes, single use (the plugin consumes a token on its first check), stored hashed in `verification`; never a new account (a new team member is made by `teamLink` alone, after the rules).
      magicLink({
        expiresIn: LINK_SECONDS,
        storeToken: 'hashed',
        disableSignUp: true,
        sendMagicLink: sendLink,
      }),
      teamLink({
        admission,
        markDomain,
        personAt,
        invitationOpen: (id) => invitations.isOpen(id),
        rejected: (context, details, userId) => rejected(originFrom(context), details, userId),
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
