import { createMongoAbility, subject } from '@casl/ability';
import { defineAbilityFor, type AppAbility, type CallerBinding } from './ability.js';
import type { Caller } from './caller.js';

const ORG = '019aa0c0-0000-7000-8000-0000000000a0';
const caller: Caller = {
  userId: '019aa0c0-0000-7000-8000-000000000001',
  credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' },
  via: 'web',
  ip: null,
  userAgent: null,
  requestId: '019aa0c0-0000-7000-8000-0000000000c0',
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
];

describe('defineAbilityFor', () => {
  it.each(cases)('%s', (_name, bindings, check, expected) => {
    expect(check(defineAbilityFor(caller, bindings))).toBe(expected);
  });
  it('denies a row nobody tagged', () => {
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
});
