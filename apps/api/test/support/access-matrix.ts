import type { CallerBinding } from '../../src/access/ability.js';
import type { Caller } from '../../src/access/caller.js';

// The ability matrix of decision 48: every organisation role × project visibility × explicit project binding × credential, with what each may do, written as the spec states it, not as ability.ts computes it. `ability.spec.ts` checks CASL against it and `access-agreement.e2e-spec.ts` checks the SQL (`visibleProjectIds`, `readersOf`). A combination worth pinning is a line added here.

export type OrgRole = 'Owner' | 'Admin' | 'Member' | 'none';
// `organisation_read`: every organisation Member reads it as a Viewer, and only a binding lets them change it (Ideas design, "Permissions and visibility").
export type Visibility = 'organisation' | 'organisation_read' | 'private';
export type Bound = 'none' | 'Viewer' | 'Member' | 'Admin';
// A session, or a token of either scope that is unlimited, limited to this project, to another one, or to none at all (a list emptied by hand, decision 27).
export type Credential =
  'session' | `${'issues:read' | 'issues:write'} ${'unlimited' | 'this' | 'other' | 'empty'}`;
export type Check =
  | 'project read'
  | 'project administer'
  | 'project plan'
  | 'issue read'
  | 'issue create'
  | 'issue update'
  | 'issue transition'
  | 'issue delete'
  | 'fields define';
export type Row = {
  org: OrgRole;
  visibility: Visibility;
  bound: Bound;
  credential: Credential;
  // The effective project role (spec section 9, decision 3), null when the person cannot read the project.
  role: 'Viewer' | 'Member' | 'Admin' | null;
  allowed: Record<Check, boolean>;
};

export const CHECKS: readonly Check[] = [
  'project read',
  'project administer',
  'project plan',
  'issue read',
  'issue create',
  'issue update',
  'issue transition',
  'issue delete',
  'fields define',
];
const LEVEL = { none: 0, Viewer: 1, Member: 2, Admin: 3 } as const;
const ROLE = [null, 'Viewer', 'Member', 'Admin'] as const;

// Highest wins: an Owner or Admin is project Admin everywhere; a Member is project Member in an organisation project, Viewer in an organisation_read one, and their binding counts where it is higher; no organisation role, nothing.
function level(org: OrgRole, visibility: Visibility, bound: Bound): 0 | 1 | 2 | 3 {
  if (org === 'none') return 0;
  if (org === 'Owner' || org === 'Admin') return 3;
  const open = { organisation: 2, organisation_read: 1, private: 0 }[visibility];
  return Math.max(open, LEVEL[bound]) as 0 | 1 | 2 | 3;
}

function row(org: OrgRole, visibility: Visibility, bound: Bound, credential: Credential): Row {
  const effective = level(org, visibility, bound);
  const [scope, limit] = credential === 'session' ? [null, 'unlimited'] : credential.split(' ');
  // A token never does more than its owner and never administers (it may delete an issue its owner may); its limit only takes away.
  const inside = limit === 'unlimited' || limit === 'this';
  const reads = effective >= 1 && inside;
  const writes = effective >= 2 && inside && scope !== 'issues:read';
  return {
    org,
    visibility,
    bound,
    credential,
    role: ROLE[effective],
    allowed: {
      'project read': reads,
      'project administer': effective === 3 && scope === null,
      // Planning is issue work for a session; no token plans (decision 20).
      'project plan': writes && scope === null,
      'issue read': reads,
      'issue create': writes,
      'issue update': writes,
      'issue transition': writes,
      // A project's Admins delete its issues; a write token keeps that, inside its limit (MCP fields and delete design).
      'issue delete': effective === 3 && inside && scope !== 'issues:read',
      // Organisation-wide: the visibility and the binding do not matter, and no token ever defines fields (decision 18).
      'fields define': (org === 'Owner' || org === 'Admin') && credential === 'session',
    },
  };
}

const ORGS: readonly OrgRole[] = ['Owner', 'Admin', 'Member', 'none'];
const VISIBILITIES: readonly Visibility[] = ['organisation', 'organisation_read', 'private'];
const BOUNDS: readonly Bound[] = ['none', 'Viewer', 'Member', 'Admin'];
const CREDENTIALS: readonly Credential[] = [
  'session',
  ...(['issues:read', 'issues:write'] as const).flatMap((scope) =>
    (['unlimited', 'this', 'other', 'empty'] as const).map((limit) => `${scope} ${limit}` as const),
  ),
];

export const MATRIX: readonly Row[] = ORGS.flatMap((org) =>
  VISIBILITIES.flatMap((visibility) =>
    BOUNDS.flatMap((bound) =>
      CREDENTIALS.map((credential) => row(org, visibility, bound, credential)),
    ),
  ),
);

export const rowName = (r: Row): string =>
  `${r.org} organisation role, ${r.visibility} project, bound ${r.bound}, ${r.credential}`;

const ORG = '019aa0c0-0000-7000-8000-0000000000a0';
export const PROJECT = '019aa0c0-0000-7000-8000-0000000000e1';
export const OTHER = '019aa0c0-0000-7000-8000-0000000000e2';
const session: Caller = {
  userId: '019aa0c0-0000-7000-8000-000000000001',
  credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' },
  via: 'web',
  ip: null,
  userAgent: null,
  requestId: '019aa0c0-0000-7000-8000-0000000000c0',
  clientName: null,
};

// The caller and bindings a row describes, bound to `project` (and `other` for a token limited elsewhere): the same input for CASL and for SQL.
export function accessOf(
  r: Row,
  project = PROJECT,
  other = OTHER,
): { caller: Caller; bindings: CallerBinding[] } {
  const bindings: CallerBinding[] = [
    ...(r.org === 'none'
      ? []
      : [{ scopeType: 'organisation' as const, scopeId: ORG, role: r.org }]),
    ...(r.bound === 'none'
      ? []
      : [{ scopeType: 'project' as const, scopeId: project, role: r.bound }]),
  ];
  if (r.credential === 'session') return { caller: session, bindings };
  const [scope, limit] = r.credential.split(' ') as ['issues:read' | 'issues:write', string];
  const projectIds = { unlimited: null, this: [project], other: [other], empty: [] }[limit] ?? null;
  return {
    caller: {
      ...session,
      via: 'mcp',
      credential: { kind: 'token', id: '019aa0c0-0000-7000-8000-0000000000d0', scope, projectIds },
    },
    bindings,
  };
}
