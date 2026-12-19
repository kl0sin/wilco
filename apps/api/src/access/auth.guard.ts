import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { OrganisationRole, Person } from '@wilco/contracts';
import { isAPIError } from 'better-auth/api';
import { fromNodeHeaders } from 'better-auth/node';
import type { Kysely } from 'kysely';
import { AUTH, type Auth } from '../auth/auth.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { NO_ROLE } from '../http/error-body.js';
import { originOf } from '../http/request-context.js';
import { httpsImage } from '../people/https-image.js';
import { MembershipService } from '../people/membership.service.js';
import { type AppAbility, type CallerBinding, defineAbilityFor, highestRole } from './ability.js';
import type { Access } from './access.js';
import type { Caller } from './caller.js';
import {
  admitPortal,
  attachPortal,
  PORTAL,
  type PortalCaller,
  type PortalReads,
  portalReads,
  previewOf,
  refusePortal,
} from './portal.js';

export const PUBLIC = 'wilco:public';

// Lets a route, or every route of a controller, through without a session.
export const Public = (): ClassDecorator & MethodDecorator => SetMetadata(PUBLIC, true);

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// A request that changes something must come from wilco's own pages: its Origin is exactly the origin of WILCO_BASE_URL, never one derived from the request.
export function originAllowed(
  method: string,
  origin: string | undefined,
  baseUrl: string,
): boolean {
  return SAFE_METHODS.has(method) || origin === new URL(baseUrl).origin;
}

export type SignedIn = {
  caller: Caller;
  ability: AppAbility;
  bindings: readonly CallerBinding[];
  user: Person;
  organisationRole: OrganisationRole;
};

const SIGNED_IN = Symbol('signedIn');
type GuardedRequest = IncomingMessage & { [SIGNED_IN]?: SignedIn };

// What the guard attached to the request. A route marked Public() has nothing attached, so asking there is a fault, not an anonymous caller.
export function signedIn(request: IncomingMessage): SignedIn {
  const found = (request as GuardedRequest)[SIGNED_IN];
  if (!found) throw new Error('No signed-in caller on this request: the route is public.');
  return found;
}

const fromContext = (context: ExecutionContext): SignedIn =>
  signedIn(context.switchToHttp().getRequest<IncomingMessage>());
export const CurrentCaller = createParamDecorator(
  (_: unknown, context: ExecutionContext) => fromContext(context).caller,
);
export const CurrentAbility = createParamDecorator(
  (_: unknown, context: ExecutionContext) => fromContext(context).ability,
);
export const CurrentAccess = createParamDecorator(
  (_: unknown, context: ExecutionContext): Access => {
    const { caller, ability, bindings } = fromContext(context);
    return { caller, ability, bindings };
  },
);

// A visit in a browser is stamped at most this often per person (`MembershipService.seen`).
const SEEN_EVERY_MS = 60 * 60 * 1000;

// A session ends this long after its sign-in, however often it was used: Better Auth moves only its end (seven days on, at most once a day, see auth.ts), never its start.
export const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const refuse = {
  unauthenticated: () =>
    new UnauthorizedException({
      statusCode: 401,
      code: 'unauthenticated',
      message: 'Sign in to continue.',
    }),
  noRole: () => new ForbiddenException({ ...NO_ROLE }),
  origin: () =>
    new ForbiddenException({
      statusCode: 403,
      code: 'origin_not_allowed',
      message: 'This request did not come from wilco.',
    }),
};

// Runs for every Nest route that matched (an unmatched path never gets here and is answered 404). Better Auth's own routes are not Nest routes. The session and the person are read from the database on every request, so a disabled person or an ended session is stopped at once. A customer session passes only a route marked Portal() (Customer Service design, "The separation, in the API"); a portal route admits a customer, or a team member's preview, through `admitPortal`.
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly reads: PortalReads;

  constructor(
    private readonly reflector: Reflector,
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(CONFIG) private readonly config: Config,
    private readonly membership: MembershipService,
    @Inject(KYSELY) db: Kysely<DB>,
  ) {
    this.reads = portalReads(db);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (
      this.reflector.getAllAndOverride<boolean>(PUBLIC, [context.getHandler(), context.getClass()])
    )
      return true;
    const http = context.switchToHttp();
    const request = http.getRequest<GuardedRequest>();
    const headers = fromNodeHeaders(request.headers);
    // Read without renewing: a refused request moves neither the session's end nor its cookie (renewed below, once the request is let in). A session that goes between Better Auth's read and its renewal (a sign-out, a disable, the cap) is refused as unauthenticated, not as a fault.
    const read = (renew: boolean) =>
      this.auth.api
        .getSession({ headers, returnHeaders: true, query: { disableRefresh: !renew } })
        .catch((error: unknown) => {
          if (isAPIError(error) && error.status === 'UNAUTHORIZED') throw refuse.unauthenticated();
          throw error;
        });
    const { response: session, headers: answer } = await read(false);
    const cookies = answer?.getSetCookie() ?? [];
    const send = (each: readonly string[]) => {
      for (const cookie of each)
        http.getResponse<ServerResponse>().appendHeader('Set-Cookie', cookie);
    };
    // A dead cookie is cleared; nothing else is sent with a refusal.
    const gone = (each: readonly string[]) => {
      send(each.filter((cookie) => /;\s*Max-Age=0(;|$)/i.test(cookie)));
      return refuse.unauthenticated();
    };
    if (!session) throw gone(cookies);
    if (session.user.disabledAt) throw refuse.unauthenticated();
    if (Date.now() - session.session.createdAt.getTime() > SESSION_MAX_AGE_MS) {
      await (await this.auth.$context).internalAdapter.deleteSession(session.session.token);
      throw refuse.unauthenticated();
    }
    const portal = this.reflector.getAllAndOverride<boolean>(PORTAL, [
      context.getHandler(),
      context.getClass(),
    ]);
    const customer = session.user.kind === 'customer';
    // Before any binding is read: a customer has none, and reaches nothing of the team's.
    if (customer && !portal) throw refusePortal.portalOnly();
    const bindings = customer ? [] : await this.membership.bindingsOf(session.user.id);
    const organisationRole = highestRole(bindings);
    if (!customer && !organisationRole) throw refuse.noRole();
    if (!originAllowed(request.method ?? '', request.headers.origin, this.config.baseUrl))
      throw refuse.origin();

    const caller: Caller = {
      userId: session.user.id,
      credential: { kind: 'session', id: session.session.id },
      ...originOf(headers),
    };
    let admitted: PortalCaller | undefined;
    if (portal)
      admitted = await admitPortal(
        this.reads,
        {
          caller,
          customer,
          access: customer ? null : { caller, bindings },
          write: !SAFE_METHODS.has(request.method ?? ''),
        },
        customer
          ? null
          : previewOf(request.method ?? '', request.headers['x-wilco-preview'], request.url),
      );
    // A session a day old is renewed now, as Better Auth's own read would have (its end moved seven days on), and its cookie sent again for seven more days; without it the browser drops the cookie seven days after the sign-in. Only for a request that is let through.
    const { expiresIn, updateAge } = this.auth.options.session;
    if (session.session.expiresAt.getTime() - (expiresIn - updateAge) * 1000 <= Date.now()) {
      const renewed = await read(true);
      const set = renewed.headers?.getSetCookie() ?? [];
      // Gone between the two reads (a sign-out, a disable elsewhere): refused as the first read would have.
      if (!renewed.response) throw gone(set);
      send(set);
    }
    // People shows Owners and Admins when each person was last here (connect and people design): a request with a session is a visit; an assistant's token never is.
    const seen = session.user.lastSeenAt;
    if (!seen || Date.now() - new Date(seen).getTime() >= SEEN_EVERY_MS)
      await this.membership.seen(session.user.id);
    if (admitted) {
      attachPortal(request, admitted);
      return true;
    }
    if (!organisationRole) throw refuse.noRole();
    const { id, name, email, image, avatar } = session.user;
    request[SIGNED_IN] = {
      caller,
      ability: defineAbilityFor(caller, bindings),
      bindings,
      user: { id, name, email, image: httpsImage(image), avatar: avatar ?? null },
      organisationRole,
    };
    return true;
  }
}
