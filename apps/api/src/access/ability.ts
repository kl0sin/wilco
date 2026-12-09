import {
  AbilityBuilder,
  createMongoAbility,
  type ForcedSubject,
  type MongoAbility,
  type RawRuleOf,
} from '@casl/ability';
import {
  organisationRoleSchema,
  projectRoleSchema,
  type OrganisationRole,
  type ProjectRole,
  type Visibility,
} from '@wilco/contracts';
import type { Caller, TokenCredential, TokenScope } from './caller.js';

// A role a person holds: for the whole organisation, or for one project (milestone 6).
export type CallerBinding =
  | { scopeType: 'organisation'; scopeId: string; role: OrganisationRole }
  | { scopeType: 'project'; scopeId: string; role: ProjectRole };
export type OrganisationSubject = { id: string };
export type UserSubject = { id: string; orgRole: OrganisationRole | null };
export type ProjectSubject = { id: string; visibility: Visibility };
export type IssueSubject = {
  id: string;
  projectId: string;
  projectVisibility: Visibility;
};
export type TokenSubject = { id: string; userId: string };
export type AppAbilities =
  | [
      'read' | 'updateSettings' | 'nameOwner' | 'defineFields',
      'Organisation' | (OrganisationSubject & ForcedSubject<'Organisation'>),
    ]
  | ['read' | 'updateRole' | 'disable', 'User' | (UserSubject & ForcedSubject<'User'>)]
  | [
      'read' | 'create' | 'administer' | 'plan',
      'Project' | (ProjectSubject & ForcedSubject<'Project'>),
    ]
  | [
      'read' | 'create' | 'update' | 'transition' | 'delete',
      'Issue' | (IssueSubject & ForcedSubject<'Issue'>),
    ]
  | ['read' | 'create' | 'revoke', 'Token' | (TokenSubject & ForcedSubject<'Token'>)];
export type AppAbility = MongoAbility<AppAbilities>;

const ORGANISATION_RANK: Record<OrganisationRole, number> = { Member: 1, Admin: 2, Owner: 3 };
const PROJECT_RANK: Record<ProjectRole, number> = { Viewer: 1, Member: 2, Admin: 3 };

// How high a binding reaches within its own kind: compares an organisation role with an organisation role, a project role with a project role.
export function bindingRank(binding: CallerBinding): number {
  return binding.scopeType === 'organisation'
    ? ORGANISATION_RANK[binding.role]
    : PROJECT_RANK[binding.role];
}

// A `role_binding` row as a binding, each kind parsed with its own enum: a role the contract does not know throws, so no ability is ever built from it.
export function toBinding(row: {
  scope_type: string;
  scope_id: string;
  role: string;
}): CallerBinding {
  if (row.scope_type === 'organisation')
    return {
      scopeType: 'organisation',
      scopeId: row.scope_id,
      role: organisationRoleSchema.parse(row.role),
    };
  if (row.scope_type === 'project')
    return { scopeType: 'project', scopeId: row.scope_id, role: projectRoleSchema.parse(row.role) };
  throw new Error(`A role binding has the scope type ${row.scope_type}.`);
}

// The highest organisation role; project bindings never count here.
export function highestRole(bindings: readonly CallerBinding[]): OrganisationRole | undefined {
  let role: OrganisationRole | undefined;
  for (const b of bindings)
    if (
      b.scopeType === 'organisation' &&
      (!role || ORGANISATION_RANK[b.role] > ORGANISATION_RANK[role])
    )
      role = b.role;
  return role;
}

// An organisation Owner or Admin: project Admin everywhere, and the people who see emails (decisions 3, 35).
export function administersAll(bindings: readonly CallerBinding[]): boolean {
  const role = highestRole(bindings);
  return role === 'Owner' || role === 'Admin';
}

// The projects bound explicitly at `level` or higher.
function boundAtLeast(bindings: readonly CallerBinding[], level: ProjectRole): string[] {
  return bindings.flatMap((b) =>
    b.scopeType === 'project' && PROJECT_RANK[b.role] >= PROJECT_RANK[level] ? [b.scopeId] : [],
  );
}

// What an organisation Member is in a project without a binding: Member where the organisation works in it, Viewer where it only reads it (the Ideas board's `organisation_read`), nothing in a private one.
const OPEN_ROLE: Readonly<Record<Visibility, ProjectRole | null>> = {
  organisation: 'Member',
  organisation_read: 'Viewer',
  private: null,
};
// The visibilities every organisation Member reads.
export const READ_BY_ALL: readonly Visibility[] = ['organisation', 'organisation_read'];

// The caller's one effective role in a project: the highest of what the organisation role gives and the explicit binding (spec section 9, decision 3), or null when they cannot read it. `defineAbilityFor` says the same in rules, `visibleProjectIds` and `readersOf` in SQL: change all four together, with `bindingsWithIdeas` (still-active.ts), which repeats a project's bindings on its own Ideas, and migration 0021's triggers, which keep an Ideas' visibility its parent's.
export function projectRoleOf(
  bindings: readonly CallerBinding[],
  project: ProjectSubject,
): ProjectRole | null {
  if (!highestRole(bindings)) return null;
  if (administersAll(bindings)) return 'Admin';
  let best: ProjectRole | null = OPEN_ROLE[project.visibility];
  for (const b of bindings)
    if (
      b.scopeType === 'project' &&
      b.scopeId === project.id &&
      (!best || PROJECT_RANK[b.role] > PROJECT_RANK[best])
    )
      best = b.role;
  return best;
}

// What the caller may do with the organisation, its people, projects and issues.
//
// Services check, through `allowed()` below, a row from the database tagged with `subject('User', row)`, never a bare type: `ability.can('updateRole', 'User')` ignores conditions and is true for an Admin, although Admins may not change Owners. Never set `__caslSubjectType__` by hand or build a subject from a request body: since @casl/ability 7.1.1 a hand-set tag makes `can()` throw, which is a server error, not a refusal. Since 7.1.3 an object's own `constructor` property is ignored, so only `subject()` decides the type.
//
// Promoting someone to Owner needs `updateRole` on the target User and `nameOwner` on the Organisation.
//
// Project roles (milestone 6): an Owner or Admin is project Admin everywhere; a Member is project Member in every organisation project, plus what their explicit bindings give. Only positive rules, one per level a binding reaches, so their union is "the highest wins" (decision 5); a `cannot` would break that.
//
// Every person with a role manages their own personal tokens. A token caller gets its owner's rules narrowed by `narrowForToken` below, before the ability is created: actions are listed explicitly, with no `manage` and no `all`, so that narrowing can keep only what the token's scope allows.
export function defineAbilityFor(caller: Caller, bindings: readonly CallerBinding[]): AppAbility {
  const { can, cannot, rules } = new AbilityBuilder<AppAbility>(createMongoAbility);

  // Rules for the highest organisation role only: rules of several bindings would let an Admin's `cannot` override an Owner's `can`, because later rules win.
  const role = highestRole(bindings);

  if (role === 'Owner') {
    can(['read', 'updateSettings', 'nameOwner', 'defineFields'], 'Organisation');
    can(['read', 'updateRole', 'disable'], 'User');
    can(['read', 'create', 'administer', 'plan'], 'Project');
    can(['read', 'create', 'update', 'transition', 'delete'], 'Issue');
  } else if (role === 'Admin') {
    // Custom field definitions are the organisation's, managed by Owners and Admins (spec 9, decision 18). Organisation settings stay with Owners.
    can(['read', 'defineFields'], 'Organisation');
    can(['read', 'updateRole', 'disable'], 'User');
    cannot(['updateRole', 'disable'], 'User', { orgRole: 'Owner' }).because(
      'Only an Owner can change an Owner',
    );
    // Project Admin in every project, private ones included (spec section 9).
    can(['read', 'create', 'administer', 'plan'], 'Project');
    can(['read', 'create', 'update', 'transition', 'delete'], 'Issue');
  } else if (role === 'Member') {
    can('read', 'Organisation');
    can('read', 'User');
    // `visibleProjectIds` in visible-projects.ts says the same in SQL: change both together. An organisation_read project is read by every Member and changed only through a binding below.
    can('read', 'Project', { visibility: { $in: [...READ_BY_ALL] } });
    can('read', 'Issue', { projectVisibility: { $in: [...READ_BY_ALL] } });
    // Planning goes with issue work (decision 20): wherever the project's issues may be updated.
    can('plan', 'Project', { visibility: 'organisation' });
    can(['create', 'update', 'transition'], 'Issue', { projectVisibility: 'organisation' });
    const viewer = boundAtLeast(bindings, 'Viewer');
    const member = boundAtLeast(bindings, 'Member');
    const admin = boundAtLeast(bindings, 'Admin');
    if (viewer.length > 0) {
      can('read', 'Project', { id: { $in: viewer } });
      can('read', 'Issue', { projectId: { $in: viewer } });
    }
    if (member.length > 0) {
      can(['create', 'update', 'transition'], 'Issue', { projectId: { $in: member } });
      can('plan', 'Project', { id: { $in: member } });
    }
    if (admin.length > 0) {
      can('administer', 'Project', { id: { $in: admin } });
      can('delete', 'Issue', { projectId: { $in: admin } });
    }
  }
  if (role) can(['read', 'create', 'revoke'], 'Token', { userId: caller.userId });

  const { credential } = caller;
  return createMongoAbility<AppAbility>(
    credential.kind === 'token' ? narrowForToken(rules, credential) : rules,
  );
}

// What a token keeps of its owner's rules: reading, and with issues:write the issue commands, delete included (MCP fields and delete design: deleting an issue is `delete` on the Issue, granted where `administer` on its project is). Nothing else, so a token never administers anything (`administer` and the Token subject included) and never restores an issue.
const TOKEN_KEEPS: Record<TokenScope, Readonly<Record<string, readonly string[]>>> = {
  'issues:read': { Organisation: ['read'], User: ['read'], Project: ['read'], Issue: ['read'] },
  'issues:write': {
    Organisation: ['read'],
    User: ['read'],
    Project: ['read'],
    Issue: ['read', 'create', 'update', 'transition', 'delete'],
  },
};

// The field a project limit conditions on, per subject.
const LIMIT_KEY: Readonly<Record<string, string>> = { Issue: 'projectId', Project: 'id' };

// The owner's rules as a token may use them, inside its project limit when it has one: limit ∩ the rule's own projects (decision 16). `visibleProjectIds` says the same limit in SQL: change both together.
function narrowForToken(
  rules: readonly RawRuleOf<AppAbility>[],
  token: TokenCredential,
): RawRuleOf<AppAbility>[] {
  const keeps = TOKEN_KEEPS[token.scope];
  return rules.flatMap((rule): RawRuleOf<AppAbility>[] => {
    if (rule.inverted) return [rule]; // a `cannot` only takes away
    const subjectType = rule.subject as string; // every rule built above names one subject
    const actions = [rule.action].flat().filter((action) => keeps[subjectType]?.includes(action));
    if (actions.length === 0) return [];
    const limit = token.projectIds;
    const key = LIMIT_KEY[subjectType];
    if (limit === null || key === undefined)
      return [{ ...rule, action: actions } as RawRuleOf<AppAbility>];
    const own = (rule.conditions as Record<string, unknown> | undefined)?.[key];
    let ids: readonly string[] = limit;
    if (own !== undefined) {
      // Only `{ $in: [...] }`, the shape the rules above write, is intersected; any other condition on the key fails closed (CASL 7.1.3 has no working $and).
      const listed = isInList(own) ? own.$in : null;
      if (listed === null) return [];
      ids = listed.filter((id) => limit.includes(id));
      if (ids.length === 0) return [];
    }
    const conditions = { ...rule.conditions, [key]: { $in: [...ids] } };
    return [{ ...rule, action: actions, conditions } as RawRuleOf<AppAbility>];
  });
}

function isInList(condition: unknown): condition is { $in: string[] } {
  if (typeof condition !== 'object' || condition === null) return false;
  const keys = Object.keys(condition);
  const list = (condition as { $in?: unknown }).$in;
  return (
    keys.length === 1 &&
    keys[0] === '$in' &&
    Array.isArray(list) &&
    list.every((id) => typeof id === 'string')
  );
}

// Each action paired with the tagged row of its subject, never the bare type name.
type TaggedCheck = AppAbilities extends infer T
  ? T extends [infer Action, infer Subject]
    ? [action: Action, subject: Exclude<Subject, string>]
    : never
  : never;

// The only way services and the guard ask the ability: the subject must be a row tagged with `subject(...)`, so the bare-type mistake above does not compile. `AppAbility` still accepts a bare type only because CASL's own type does, and the spec pins that trap; `ability-usage.spec.ts` fails on any `.can(` or `.cannot(` outside these files.
export function allowed(ability: AppAbility, ...check: TaggedCheck): boolean {
  return ability.can(...check);
}
