import type { IncomingMessage } from 'node:http';
import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import { type Kysely, sql, type SqlBool } from 'kysely';
import type { DB } from '../db/db.types.js';
import { apiError } from '../http/api-error.js';
import { type CustomerStanding, customerStanding } from '../service/customer-rows.js';
import type { Access } from './access.js';
import type { Caller } from './caller.js';
import { visibleProjectIds } from './visible-projects.js';

export const PORTAL = 'wilco:portal';

// Marks a route, or every route of a controller, as the support portal's (Customer Service design, "The separation, in the API"): it admits a customer session, or a team member's read-only preview, and nothing else. Every other guarded route refuses a customer.
export const Portal = (): ClassDecorator & MethodDecorator => SetMetadata(PORTAL, true);

// Who a portal route answers. `projectIds` is the one allowlist every portal read and write is scoped by: the projects the company may use with Customer Service on (an archived project left out), narrowed in a preview to those the viewer reads (`cut` when any was left out). `personId` is the customer, or in a preview the person named (else null).
export type PortalCaller = {
  caller: Caller;
  personId: string | null;
  companyId: string;
  projectIds: readonly string[];
  preview: boolean;
  cut: boolean;
};

const PORTAL_CALLER = Symbol('portalCaller');
type PortalRequest = IncomingMessage & { [PORTAL_CALLER]?: PortalCaller };

export function attachPortal(request: IncomingMessage, portal: PortalCaller): void {
  (request as PortalRequest)[PORTAL_CALLER] = portal;
}

// What the guard attached to a portal route's request. Asking anywhere else is a fault.
export function portalCaller(request: IncomingMessage): PortalCaller {
  const found = (request as PortalRequest)[PORTAL_CALLER];
  if (!found) throw new Error('No portal caller on this request: the route is not a portal route.');
  return found;
}

export const CurrentPortal = createParamDecorator((_: unknown, context: ExecutionContext) =>
  portalCaller(context.switchToHttp().getRequest<IncomingMessage>()),
);

// The reads admission needs, apart so the guard's spec can play them.
export type PortalReads = {
  standing(userId: string): Promise<CustomerStanding>;
  // The company's projects with Customer Service on, not archived; null for a company that is unknown or archived.
  projectsOf(companyId: string): Promise<string[] | null>;
  // Of `projectIds`, those the viewer reads.
  readable(access: Pick<Access, 'caller' | 'bindings'>, projectIds: string[]): Promise<string[]>;
  // Whether the person is a customer person of the company.
  isPersonOf(personId: string, companyId: string): Promise<boolean>;
};

export function portalReads(db: Kysely<DB>): PortalReads {
  return {
    standing: (userId) => customerStanding(db, userId),
    async projectsOf(companyId) {
      const company = await db
        .selectFrom('customer_company')
        .select('id')
        .where('id', '=', companyId)
        .where('archived_at', 'is', null)
        .executeTakeFirst();
      if (!company) return null;
      const found = await db
        .selectFrom('customer_company_project as a')
        .innerJoin('project as p', 'p.id', 'a.project_id')
        .innerJoin('project_service as s', 's.project_id', 'p.id')
        .select('p.id')
        .where('a.company_id', '=', companyId)
        .where('s.enabled', '=', true)
        .where('p.archived_at', 'is', null)
        .orderBy('p.id')
        .execute();
      return found.map((row) => row.id);
    },
    async readable(access, projectIds) {
      const found = await db
        .selectFrom('project')
        .select('id')
        .where(sql<SqlBool>`id = any(${projectIds}::uuid[])`)
        .where('id', 'in', visibleProjectIds(db, access))
        .execute();
      const ids = new Set(found.map((row) => row.id));
      return projectIds.filter((id) => ids.has(id));
    },
    async isPersonOf(personId, companyId) {
      const found = await db
        .selectFrom('customer_person')
        .select('user_id')
        .where('user_id', '=', personId)
        .where('company_id', '=', companyId)
        .executeTakeFirst();
      return found !== undefined;
    },
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// `X-Wilco-Preview: <companyId>[:<personId>]`, or `?preview=<companyId>` on a GET so a picture can load. Anything malformed is no preview.
export function previewOf(
  method: string,
  header: string | string[] | undefined,
  url: string | undefined,
): { companyId: string; personId: string | null } | null {
  const query =
    method === 'GET' ? new URL(url ?? '/', 'http://x').searchParams.get('preview') : null;
  const value = (typeof header === 'string' ? header : null) ?? query;
  if (!value) return null;
  const [companyId = '', personId, ...rest] = value.split(':');
  if (rest.length > 0 || !UUID.test(companyId) || (personId !== undefined && !UUID.test(personId)))
    return null;
  return { companyId: companyId.toLowerCase(), personId: personId?.toLowerCase() ?? null };
}

export const refusePortal = {
  // A customer on a team route (and the reason a customer session never reads a binding).
  portalOnly: () => apiError(403, 'portal_only', 'This account can only use the support portal.'),
  // A team member on a portal route without a preview: the portal is never a second way in for the team.
  customersOnly: () =>
    apiError(403, 'portal_only_customers', 'The support portal is for customers.'),
  disabled: () => apiError(401, 'unauthenticated', 'Sign in to continue.'),
  notFound: () => apiError(404, 'not_found', 'Not found'),
  // A team member's preview shows what the customer would see and sends nothing (design, "View as customer").
  previewOnly: () =>
    apiError(405, 'preview_only', 'Nothing can be sent from a preview of the portal.'),
};

// Admits a session to a portal route (Customer Service design, "The separation, in the API" and "View as customer"). A customer gets their company's allowlist with `via` portal; a preview header they send is ignored, so a customer is a customer still. A team member gets a preview only by naming a company, narrowed to the projects they read, and only to read: a write is 405 before any route runs. Without a preview, or when they read none of the company's projects, they are refused. `access` is the team member's, read by the guard; a customer has none. `write`: the request's method is not GET, HEAD or OPTIONS.
export async function admitPortal(
  reads: PortalReads,
  session: {
    caller: Caller;
    customer: boolean;
    access: Pick<Access, 'caller' | 'bindings'> | null;
    write: boolean;
  },
  preview: { companyId: string; personId: string | null } | null,
): Promise<PortalCaller> {
  const { caller } = session;
  if (session.customer) {
    const standing = await reads.standing(caller.userId);
    if (typeof standing !== 'object') throw refusePortal.disabled();
    return {
      caller: { ...caller, via: 'portal' },
      personId: caller.userId,
      companyId: standing.companyId,
      projectIds: (await reads.projectsOf(standing.companyId)) ?? [],
      preview: false,
      cut: false,
    };
  }
  if (!preview || !session.access) throw refusePortal.customersOnly();
  if (session.write) throw refusePortal.previewOnly();
  const all = await reads.projectsOf(preview.companyId);
  if (all === null) throw refusePortal.notFound();
  const projectIds = await reads.readable(session.access, all);
  // The preview only ever narrows (design, "View as customer"); one that would show nothing of what the customer sees shows nothing of the company either.
  if (all.length > 0 && projectIds.length === 0) throw refusePortal.notFound();
  const personId =
    preview.personId !== null && (await reads.isPersonOf(preview.personId, preview.companyId))
      ? preview.personId
      : null;
  return {
    caller,
    personId,
    companyId: preview.companyId,
    projectIds,
    preview: true,
    cut: projectIds.length < all.length,
  };
}
