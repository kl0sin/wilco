import {
  AbilityBuilder,
  createMongoAbility,
  type ForcedSubject,
  type MongoAbility,
  type RawRuleOf,
} from '@casl/ability';
import type { OrganisationRole } from '@wilco/contracts';
import type { Caller, TokenCredential, TokenScope } from './caller.js';

export type CallerBinding = { scopeType: 'organisation'; scopeId: string; role: OrganisationRole }; // project bindings join in milestone 6
export type OrganisationSubject = { id: string };
export type UserSubject = { id: string; orgRole: OrganisationRole | null };
export type ProjectSubject = { id: string; visibility: 'organisation' | 'private' };
export type IssueSubject = {
  id: string;
  projectId: string;
  projectVisibility: 'organisation' | 'private';
};
export type TokenSubject = { id: string; userId: string };
export type AppAbilities =
  | [
      'read' | 'updateSettings' | 'nameOwner',
      'Organisation' | (OrganisationSubject & ForcedSubject<'Organisation'>),
    ]
  | ['read' | 'updateRole' | 'disable', 'User' | (UserSubject & ForcedSubject<'User'>)]
  | ['read' | 'create', 'Project' | (ProjectSubject & ForcedSubject<'Project'>)]
  | ['read' | 'create' | 'update' | 'transition', 'Issue' | (IssueSubject & ForcedSubject<'Issue'>)]
  | ['read' | 'create' | 'revoke', 'Token' | (TokenSubject & ForcedSubject<'Token'>)];
export type AppAbility = MongoAbility<AppAbilities>;

const RANK: Record<OrganisationRole, number> = { Member: 1, Admin: 2, Owner: 3 };

export function highestRole(bindings: readonly CallerBinding[]): OrganisationRole | undefined {
  let role: OrganisationRole | undefined;
  for (const b of bindings) if (!role || RANK[b.role] > RANK[role]) role = b.role;
  return role;
}

// What the caller may do with the organisation and its people.
//
// Services check, through `allowed()` below, a row from the database tagged with `subject('User', row)`, never a bare type: `ability.can('updateRole', 'User')` ignores conditions and is true for an Admin, although Admins may not change Owners. Never set `__caslSubjectType__` by hand or build a subject from a request body: since @casl/ability 7.1.1 a hand-set tag makes `can()` throw, which is a server error, not a refusal. Since 7.1.3 an object's own `constructor` property is ignored, so only `subject()` decides the type.
//
// Promoting someone to Owner needs `updateRole` on the target User and `nameOwner` on the Organisation.
//
// Every person with a role manages their own personal tokens. A token caller gets its owner's rules narrowed by `narrowForToken` below, before the ability is created: actions are listed explicitly, with no `manage` and no `all`, so that narrowing can keep only what the token's scope allows.
export function defineAbilityFor(caller: Caller, bindings: readonly CallerBinding[]): AppAbility {
  const { can, cannot, rules } = new AbilityBuilder<AppAbility>(createMongoAbility);

  // Rules for the highest role only: rules of several bindings would let an Admin's `cannot` override an Owner's `can`, because later rules win.
  const role = highestRole(bindings);

  if (role === 'Owner') {
    can(['read', 'updateSettings', 'nameOwner'], 'Organisation');
    can(['read', 'updateRole', 'disable'], 'User');
    can(['read', 'create'], 'Project');
    can(['read', 'create', 'update', 'transition'], 'Issue');
  } else if (role === 'Admin') {
    can('read', 'Organisation');
    can(['read', 'updateRole', 'disable'], 'User');
    cannot(['updateRole', 'disable'], 'User', { orgRole: 'Owner' }).because(
      'Only an Owner can change an Owner',
    );
    // Organisation projects only, as `visibleProjectIds` says in SQL: private ones arrive with project roles in milestone 6 (spec section 9).
    can(['read', 'create'], 'Project', { visibility: 'organisation' });
    can(['read', 'create', 'update', 'transition'], 'Issue', {
      projectVisibility: 'organisation',
    });
  } else if (role === 'Member') {
    can('read', 'Organisation');
    can('read', 'User');
    // `visibleProjectIds` in visible-projects.ts says the same in SQL: change both together.
    can('read', 'Project', { visibility: 'organisation' });
    can(['read', 'create', 'update', 'transition'], 'Issue', {
      projectVisibility: 'organisation',
    });
  }
  if (role) can(['read', 'create', 'revoke'], 'Token', { userId: caller.userId });

  const { credential } = caller;
  return createMongoAbility<AppAbility>(
    credential.kind === 'token' ? narrowForToken(rules, credential) : rules,
  );
}

// What a token keeps of its owner's rules: reading, and with issues:write the three issue commands. Nothing else, so a token never administers anything, the Token subject included.
const TOKEN_KEEPS: Record<TokenScope, Readonly<Record<string, readonly string[]>>> = {
  'issues:read': { Organisation: ['read'], User: ['read'], Project: ['read'], Issue: ['read'] },
  'issues:write': {
    Organisation: ['read'],
    User: ['read'],
    Project: ['read'],
    Issue: ['read', 'create', 'update', 'transition'],
  },
};

// The field a project limit conditions on, per subject.
const LIMIT_KEY: Readonly<Record<string, string>> = { Issue: 'projectId', Project: 'id' };

// The owner's rules as a token may use them, inside its project limit when it has one. `visibleProjectIds` says the same limit in SQL: change both together.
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
    const ids = token.projectIds;
    const key = LIMIT_KEY[subjectType];
    if (ids === null || key === undefined)
      return [{ ...rule, action: actions } as RawRuleOf<AppAbility>];
    // Fail closed (decision 29 of this plan): a spread would overwrite the rule's own condition on the key, and CASL 7.1.3 has no working $and.
    if (rule.conditions && key in rule.conditions) return [];
    const conditions = { ...rule.conditions, [key]: { $in: [...ids] } };
    return [{ ...rule, action: actions, conditions } as RawRuleOf<AppAbility>];
  });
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
