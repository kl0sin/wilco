import {
  AbilityBuilder,
  createMongoAbility,
  type ForcedSubject,
  type MongoAbility,
} from '@casl/ability';
import type { OrganisationRole } from '@wilco/contracts';
import type { Caller } from './caller.js';

export type CallerBinding = { scopeType: 'organisation'; scopeId: string; role: OrganisationRole }; // project bindings join in milestone 6
export type OrganisationSubject = { id: string };
export type UserSubject = { id: string; orgRole: OrganisationRole | null };
export type ProjectSubject = { id: string; visibility: 'organisation' | 'private' };
export type IssueSubject = {
  id: string;
  projectId: string;
  projectVisibility: 'organisation' | 'private';
};
export type AppAbilities =
  | [
      'read' | 'updateSettings' | 'nameOwner',
      'Organisation' | (OrganisationSubject & ForcedSubject<'Organisation'>),
    ]
  | ['read' | 'updateRole' | 'disable', 'User' | (UserSubject & ForcedSubject<'User'>)]
  | ['read' | 'create', 'Project' | (ProjectSubject & ForcedSubject<'Project'>)]
  | [
      'read' | 'create' | 'update' | 'transition',
      'Issue' | (IssueSubject & ForcedSubject<'Issue'>),
    ];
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
// Actions are listed explicitly, with no `manage` and no `all`, so that milestone 5 can narrow the built rules for a token by keeping only what the token's scopes allow, before the ability is created. The caller is not read until then.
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

  return createMongoAbility<AppAbility>(rules);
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
