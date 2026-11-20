import { createMongoAbility, subject } from '@casl/ability';
import {
  allowed,
  defineAbilityFor,
  type AppAbility,
  type CallerBinding,
  type IssueSubject,
  type ProjectSubject,
} from './ability.js';
import type { Caller } from './caller.js';

const ORG = '019aa0c0-0000-7000-8000-0000000000a0';
const caller: Caller = {
  userId: '019aa0c0-0000-7000-8000-000000000001',
  credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' },
  via: 'web',
  ip: null,
  userAgent: null,
  requestId: '019aa0c0-0000-7000-8000-0000000000c0',
  clientName: null,
};
const org = (role: CallerBinding['role']): CallerBinding => ({
  scopeType: 'organisation',
  scopeId: ORG,
  role,
});
// Fresh objects each time: subject() tags the object it is given.
const S = {
  org: () => subject('Organisation', { id: ORG }),
  owner: () => subject('User', { id: 'u-owner', orgRole: 'Owner' as const }),
  admin: () => subject('User', { id: 'u-admin', orgRole: 'Admin' as const }),
  member: () => subject('User', { id: 'u-member', orgRole: 'Member' as const }),
};

type Check = (ability: AppAbility) => boolean;
const cases: [name: string, bindings: CallerBinding[], check: Check, expected: boolean][] = [
  ['Owner reads the organisation', [org('Owner')], (a) => a.can('read', S.org()), true],
  [
    'Owner changes organisation settings',
    [org('Owner')],
    (a) => a.can('updateSettings', S.org()),
    true,
  ],
  ['Owner names Owners', [org('Owner')], (a) => a.can('nameOwner', S.org()), true],
  ['Owner changes an Owner', [org('Owner')], (a) => a.can('updateRole', S.owner()), true],
  ['Owner disables an Owner', [org('Owner')], (a) => a.can('disable', S.owner()), true],
  ['Admin reads people', [org('Admin')], (a) => a.can('read', S.owner()), true],
  ['Admin changes a Member', [org('Admin')], (a) => a.can('updateRole', S.member()), true],
  ['Admin changes an Admin', [org('Admin')], (a) => a.can('updateRole', S.admin()), true],
  ['Admin disables a Member', [org('Admin')], (a) => a.can('disable', S.member()), true],
  ['Admin disables an Admin', [org('Admin')], (a) => a.can('disable', S.admin()), true],
  ['Admin cannot change an Owner', [org('Admin')], (a) => a.can('updateRole', S.owner()), false],
  ['Admin cannot disable an Owner', [org('Admin')], (a) => a.can('disable', S.owner()), false],
  ['Admin cannot name Owners', [org('Admin')], (a) => a.can('nameOwner', S.org()), false],
  [
    'Admin cannot change organisation settings',
    [org('Admin')],
    (a) => a.can('updateSettings', S.org()),
    false,
  ],
  ['Member reads the organisation', [org('Member')], (a) => a.can('read', S.org()), true],
  ['Member reads people', [org('Member')], (a) => a.can('read', S.owner()), true],
  ['Member cannot change a role', [org('Member')], (a) => a.can('updateRole', S.member()), false],
  ['Member cannot disable anyone', [org('Member')], (a) => a.can('disable', S.member()), false],
  ['Member cannot name Owners', [org('Member')], (a) => a.can('nameOwner', S.org()), false],
  [
    'Member cannot change organisation settings',
    [org('Member')],
    (a) => a.can('updateSettings', S.org()),
    false,
  ],
  [
    'the highest role wins',
    [org('Admin'), org('Owner')],
    (a) => a.can('updateRole', S.owner()),
    true,
  ],
  [
    'the highest role wins in the other order',
    [org('Owner'), org('Admin')],
    (a) => a.can('disable', S.owner()),
    true,
  ],
  ['no binding, no rights', [], (a) => a.can('read', S.org()), false],
  ['no binding reads no people', [], (a) => a.can('read', S.member()), false],
  ['no binding changes no role', [], (a) => a.can('updateRole', S.member()), false],
  ['no binding disables nobody', [], (a) => a.can('disable', S.member()), false],
  ['no binding changes no settings', [], (a) => a.can('updateSettings', S.org()), false],
  ['no binding names no Owner', [], (a) => a.can('nameOwner', S.org()), false],
];

describe('defineAbilityFor', () => {
  it.each(cases)('%s', (_name, bindings, check, expected) => {
    const ability = defineAbilityFor(caller, bindings);
    expect(check(ability)).toBe(expected);
    // The same answer from the rules as the browser receives them through JSON.
    const client = createMongoAbility<AppAbility>(JSON.parse(JSON.stringify(ability.rules)));
    expect(check(client)).toBe(expected);
  });
  it('denies a row nobody tagged', () => {
    // `as never`: the types already refuse an untagged row; the cast lets the test show what happens at run time if one slips through.
    expect(defineAbilityFor(caller, [org('Owner')]).can('read', { id: ORG } as never)).toBe(false);
  });
  it('answers for a bare type without its conditions, which is why services pass a tagged row', () => {
    const admin = defineAbilityFor(caller, [org('Admin')]);
    expect(admin.can('updateRole', 'User')).toBe(true);
    expect(admin.can('updateRole', S.owner())).toBe(false);
  });
  it('gives rules that survive JSON and use no wildcard', () => {
    const json = JSON.stringify(defineAbilityFor(caller, [org('Admin')]).rules);
    expect(json).not.toMatch(/"manage"|"all"/);
    const client = createMongoAbility<AppAbility>(JSON.parse(json));
    expect(client.can('updateRole', S.member())).toBe(true);
    expect(client.can('updateRole', S.owner())).toBe(false);
  });
  it('throws on a type tag set by hand, as a request body could carry it', () => {
    const forged: unknown = JSON.parse('{"__caslSubjectType__":"User","orgRole":"Owner"}');
    expect(() => defineAbilityFor(caller, [org('Owner')]).can('read', forged as never)).toThrow(
      /Untrusted subject type value/,
    );
  });
  it('ignores an own constructor property and denies the object as untagged', () => {
    const fake: unknown = JSON.parse('{"constructor":"User","orgRole":"Owner"}');
    expect(defineAbilityFor(caller, [org('Owner')]).can('read', fake as never)).toBe(false);
  });
  it('allowed() answers for tagged rows and refuses a bare type at compile time', () => {
    const admin = defineAbilityFor(caller, [org('Admin')]);
    expect(allowed(admin, 'updateRole', S.member())).toBe(true);
    expect(allowed(admin, 'updateRole', S.owner())).toBe(false);
    expect(allowed(admin, 'nameOwner', S.org())).toBe(false);
    // @ts-expect-error a bare subject type ignores conditions, so allowed() does not take one
    allowed(admin, 'updateRole', 'User');
    // @ts-expect-error an action of another subject
    allowed(admin, 'updateRole', S.org());
  });
});

const P = {
  open: () => subject('Project', { id: 'p-open', visibility: 'organisation' as const }),
  secret: () => subject('Project', { id: 'p-secret', visibility: 'private' as const }),
};
const I = {
  open: () =>
    subject('Issue', {
      id: 'i-open',
      projectId: 'p-open',
      projectVisibility: 'organisation' as const,
    }),
  secret: () =>
    subject('Issue', {
      id: 'i-secret',
      projectId: 'p-secret',
      projectVisibility: 'private' as const,
    }),
};

describe('projects and issues', () => {
  it.each<[name: string, bindings: CallerBinding[], check: Check, expected: boolean]>([
    ['Owner creates a project', [org('Owner')], (a) => a.can('create', P.open()), true],
    ['Admin creates a project', [org('Admin')], (a) => a.can('create', P.open()), true],
    ['Member cannot create a project', [org('Member')], (a) => a.can('create', P.open()), false],
    [
      'Member reads a project the organisation sees',
      [org('Member')],
      (a) => a.can('read', P.open()),
      true,
    ],
    [
      'Member cannot read a private project',
      [org('Member')],
      (a) => a.can('read', P.secret()),
      false,
    ],
    [
      'Admin reads a project the organisation sees',
      [org('Admin')],
      (a) => a.can('read', P.open()),
      true,
    ],
    // Spec section 9: an Admin acts in private projects only once project roles arrive in milestone 6.
    [
      'Admin cannot read a private project',
      [org('Admin')],
      (a) => a.can('read', P.secret()),
      false,
    ],
    ['Owner reads a private project', [org('Owner')], (a) => a.can('read', P.secret()), true],
    ['nobody reads without a binding', [], (a) => a.can('read', P.open()), false],
  ])('%s', (_name, bindings, check, expected) => {
    expect(check(defineAbilityFor(caller, bindings))).toBe(expected);
  });
  it.each(['read', 'create', 'update', 'transition'] as const)(
    'lets a Member or an Admin %s issues only where the organisation sees the project',
    (action) => {
      const member = defineAbilityFor(caller, [org('Member')]);
      expect([member.can(action, I.open()), member.can(action, I.secret())]).toEqual([true, false]);
      const admin = defineAbilityFor(caller, [org('Admin')]);
      expect([admin.can(action, I.open()), admin.can(action, I.secret())]).toEqual([true, false]);
      expect(defineAbilityFor(caller, [org('Owner')]).can(action, I.secret())).toBe(true);
      expect(defineAbilityFor(caller, []).can(action, I.open())).toBe(false);
    },
  );
  it.each(['Member', 'Admin'] as const)(
    'refuses the %s role a row that misses its visibility or carries the wrong type',
    (role) => {
      const ability = defineAbilityFor(caller, [org(role)]);
      const noVisibility = { id: 'p-open' } as ProjectSubject;
      const noProjectVisibility = { id: 'i-open', projectId: 'p-open' } as IssueSubject;
      const projectAsIssue = {
        id: 'p-open',
        visibility: 'organisation',
      } as unknown as IssueSubject;
      expect([
        ability.can('read', subject('Project', noVisibility)),
        ability.can('read', subject('Issue', noProjectVisibility)),
        ability.can('read', subject('Issue', projectAsIssue)),
      ]).toEqual([false, false, false]);
    },
  );
  it('gives mixed bindings the rules of the highest role only', () => {
    const both = defineAbilityFor(caller, [org('Member'), org('Admin')]);
    expect([
      both.can('create', P.open()),
      both.can('read', P.secret()),
      both.can('update', I.open()),
      both.can('update', I.secret()),
    ]).toEqual([true, false, true, false]);
  });
  it('answers for a bare Issue without its conditions, which is why services pass a tagged row', () => {
    const member = defineAbilityFor(caller, [org('Member')]);
    expect([member.can('update', 'Issue'), member.can('update', I.secret())]).toEqual([
      true,
      false,
    ]);
  });
  it('still uses no wildcard, and gives nobody a way to delete', () => {
    for (const role of ['Owner', 'Admin', 'Member'] as const) {
      expect(JSON.stringify(defineAbilityFor(caller, [org(role)]).rules)).not.toMatch(
        /"manage"|"all"|"delete"/,
      );
    }
  });
});
