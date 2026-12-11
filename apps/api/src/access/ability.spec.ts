import { createMongoAbility, subject } from '@casl/ability';
import type { OrganisationRole } from '@wilco/contracts';
import {
  allowed,
  defineAbilityFor,
  projectRoleOf,
  type AppAbility,
  type CallerBinding,
  type IssueSubject,
  type ProjectSubject,
  toBinding,
} from './ability.js';
import type { Caller, TokenScope } from './caller.js';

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
const org = (role: OrganisationRole): CallerBinding => ({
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
    // Spec section 9: an organisation Admin is project Admin everywhere, private projects included (milestone 6).
    ['Admin reads a private project', [org('Admin')], (a) => a.can('read', P.secret()), true],
    ['Owner reads a private project', [org('Owner')], (a) => a.can('read', P.secret()), true],
    ['nobody reads without a binding', [], (a) => a.can('read', P.open()), false],
  ])('%s', (_name, bindings, check, expected) => {
    expect(check(defineAbilityFor(caller, bindings))).toBe(expected);
  });
  it.each(['read', 'create', 'update', 'transition'] as const)(
    'lets a Member %s issues only where the organisation sees the project, and an Admin everywhere',
    (action) => {
      const member = defineAbilityFor(caller, [org('Member')]);
      expect([member.can(action, I.open()), member.can(action, I.secret())]).toEqual([true, false]);
      const admin = defineAbilityFor(caller, [org('Admin')]);
      expect([admin.can(action, I.open()), admin.can(action, I.secret())]).toEqual([true, true]);
      expect(defineAbilityFor(caller, [org('Owner')]).can(action, I.secret())).toBe(true);
      expect(defineAbilityFor(caller, []).can(action, I.open())).toBe(false);
    },
  );
  it('refuses the Member role a row that misses its visibility or carries the wrong type', () => {
    const ability = defineAbilityFor(caller, [org('Member')]);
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
    // An Admin's project and issue rules carry no condition now, so every half of the above is true for an Admin.
    expect(
      defineAbilityFor(caller, [org('Admin')]).can(
        'read',
        subject('Issue', { id: 'i', projectId: 'p', projectVisibility: 'private' as const }),
      ),
    ).toBe(true);
  });
  it('gives mixed bindings the rules of the highest role only', () => {
    const both = defineAbilityFor(caller, [org('Member'), org('Admin')]);
    expect([
      both.can('create', P.open()),
      both.can('read', P.secret()),
      both.can('update', I.open()),
      both.can('update', I.secret()),
    ]).toEqual([true, true, true, true]);
  });
  it('answers for a bare Issue without its conditions, which is why services pass a tagged row', () => {
    const member = defineAbilityFor(caller, [org('Member')]);
    expect([member.can('update', 'Issue'), member.can('update', I.secret())]).toEqual([
      true,
      false,
    ]);
  });
  it('still uses no wildcard, and deletes only issues, where it administers their project', () => {
    for (const role of ['Owner', 'Admin', 'Member'] as const) {
      const { rules } = defineAbilityFor(caller, [org(role)]);
      expect(JSON.stringify(rules)).not.toMatch(/"manage"|"all"/);
      // The soft delete of the deleted issues design, granted where `administer` is (MCP fields and delete design): never to a Member without an Admin binding.
      expect(
        rules.filter((rule) => [rule.action].flat().includes('delete')).map((rule) => rule.subject),
      ).toEqual(role === 'Member' ? [] : ['Issue']);
    }
    const bound = defineAbilityFor(caller, [
      org('Member'),
      { scopeType: 'project', scopeId: 'p-a', role: 'Admin' },
    ]);
    expect([bound.can('delete', issueIn('p-a')), bound.can('delete', issueIn('p-b'))]).toEqual([
      true,
      false,
    ]);
  });
});

const token = (scope: TokenScope, projectIds: string[] | null = null): Caller => ({
  ...caller,
  credential: { kind: 'token', id: '019aa0c0-0000-7000-8000-0000000000d0', scope, projectIds },
  via: 'mcp',
});
const issueIn = (
  projectId: string,
  projectVisibility: 'organisation' | 'private' = 'organisation',
) => subject('Issue', { id: 'i-1', projectId, projectVisibility });
const projectNamed = (id: string) =>
  subject('Project', { id, visibility: 'organisation' as const });

describe('tokens', () => {
  const roles = ['Owner', 'Admin', 'Member'] as const;
  it.each(roles)(
    'narrows a token to reading, and to the issue commands with issues:write, delete where its owner may (%s)',
    (role) => {
      const read = defineAbilityFor(token('issues:read'), [org(role)]);
      const write = defineAbilityFor(token('issues:write'), [org(role)]);
      expect(
        ['read', 'create', 'update', 'transition', 'delete'].map((action) =>
          read.can(action as 'read', issueIn('p-a')),
        ),
      ).toEqual([true, false, false, false, false]);
      expect(
        ['read', 'create', 'update', 'transition', 'delete'].map((action) =>
          write.can(action as 'read', issueIn('p-a')),
        ),
      ).toEqual([true, true, true, true, role !== 'Member']);
      expect([
        read.can('read', projectNamed('p-a')),
        read.can('read', S.org()),
        read.can('read', 'User'),
      ]).toEqual([true, true, true]);
    },
  );
  it.each(roles)('never lets a token administer anything (%s)', (role) => {
    for (const scope of ['issues:read', 'issues:write'] as const) {
      const ability = defineAbilityFor(token(scope), [org(role)]);
      expect([
        ability.can('create', projectNamed('new')),
        ability.can('administer', projectNamed('p-a')),
        ability.can('updateRole', S.member()),
        ability.can('disable', S.member()),
        ability.can('nameOwner', S.org()),
        ability.can('updateSettings', S.org()),
        ability.can('create', subject('Token', { id: 'new', userId: caller.userId })),
        ability.can('revoke', subject('Token', { id: 't-1', userId: caller.userId })),
        ability.can('read', subject('Token', { id: 't-1', userId: caller.userId })),
      ]).toEqual([false, false, false, false, false, false, false, false, false]);
    }
  });
  it('keeps a token inside its project limit, and inside what its owner may see', () => {
    const limited = defineAbilityFor(token('issues:write', ['p-a']), [org('Member')]);
    expect([
      limited.can('update', issueIn('p-a')),
      limited.can('update', issueIn('p-b')),
      limited.can('read', projectNamed('p-b')),
    ]).toEqual([true, false, false]);
    expect(limited.can('read', issueIn('p-a', 'private'))).toBe(false); // the limit never adds what the role does not give
    expect(
      defineAbilityFor(token('issues:write', ['p-a']), [org('Owner')]).can(
        'read',
        issueIn('p-s', 'private'),
      ),
    ).toBe(false);
  });
  it("lets a person with a session manage their own tokens, never another person's", () => {
    for (const role of roles) {
      const ability = defineAbilityFor(caller, [org(role)]);
      expect([
        ability.can('create', subject('Token', { id: 'new', userId: caller.userId })),
        ability.can('revoke', subject('Token', { id: 't-1', userId: caller.userId })),
        ability.can('revoke', subject('Token', { id: 't-2', userId: 'someone-else' })),
        ability.can('read', subject('Token', { id: 't-2', userId: 'someone-else' })),
      ]).toEqual([true, true, false, false]);
    }
    expect(
      defineAbilityFor(caller, []).can(
        'create',
        subject('Token', { id: 'new', userId: caller.userId }),
      ),
    ).toBe(false);
  });
  it('gives a token of a person without a role nothing at all', () => {
    expect(defineAbilityFor(token('issues:write'), []).rules).toEqual([]);
  });
});

describe('project bindings (milestone 6)', () => {
  const issueIn = (projectId: string) =>
    subject('Issue', { id: 'i', projectId, projectVisibility: 'private' as const });
  const bound = (role: 'Viewer' | 'Member' | 'Admin', scopeId = 'p-a'): CallerBinding => ({
    scopeType: 'project',
    scopeId,
    role,
  });
  const token = (projectIds: string[]): Caller => ({
    ...caller,
    via: 'mcp',
    credential: { kind: 'token', id: 't', scope: 'issues:write', projectIds },
  });
  it('narrows a project rule to the intersection of its projects and the token limit, and drops an empty one', () => {
    const bindings = [org('Member'), bound('Member')];
    expect([
      defineAbilityFor(token(['p-a', 'p-b']), bindings).can('update', issueIn('p-a')),
      // In the limit but not bound: the intersection, never the whole limit.
      defineAbilityFor(token(['p-a', 'p-b']), bindings).can('update', issueIn('p-b')),
      defineAbilityFor(token(['p-b']), bindings).can('read', issueIn('p-a')),
      defineAbilityFor(token([]), bindings).can('read', issueIn('p-a')),
      defineAbilityFor(token([]), bindings).can(
        'read',
        subject('Project', { id: 'p-z', visibility: 'organisation' as const }),
      ),
    ]).toEqual([true, false, false, false, false]);
  });
  it('parses a binding row with the enum of its own kind, and throws on anything else', () => {
    expect(toBinding({ scope_type: 'project', scope_id: 'p-a', role: 'Viewer' })).toEqual(
      bound('Viewer'),
    );
    expect(() => toBinding({ scope_type: 'project', scope_id: 'p-a', role: 'Owner' })).toThrow();
    expect(() =>
      toBinding({ scope_type: 'organisation', scope_id: ORG, role: 'Viewer' }),
    ).toThrow();
    expect(() => toBinding({ scope_type: 'team', scope_id: 't', role: 'Member' })).toThrow(
      'A role binding has the scope type team.',
    );
  });
  it('gives an Owner, an Admin and a Member with an Admin binding administer, and nobody else', () => {
    const secret = subject('Project', { id: 'p-a', visibility: 'private' as const });
    expect([
      defineAbilityFor(caller, [org('Owner')]).can('administer', secret),
      defineAbilityFor(caller, [org('Admin')]).can('administer', secret),
      defineAbilityFor(caller, [org('Member'), bound('Admin')]).can('administer', secret),
      defineAbilityFor(caller, [org('Member'), bound('Member')]).can('administer', secret),
      defineAbilityFor(caller, [bound('Admin')]).can('administer', secret),
    ]).toEqual([true, true, true, false, false]);
  });
  it('never gives a token administer, even of a project its owner administers', () => {
    const secret = subject('Project', { id: 'p-a', visibility: 'private' as const });
    expect(defineAbilityFor(token(['p-a']), [org('Owner')]).can('administer', secret)).toBe(false);
  });
});

// The third visibility (Ideas design, "Permissions and visibility"): everyone in the organisation reads it as a Viewer; only a binding lets a Member change it.
describe('a project everyone reads and only its members change (organisation_read)', () => {
  const board = () =>
    subject('Project', { id: 'p-idea', visibility: 'organisation_read' as const });
  const idea = () =>
    subject('Issue', {
      id: 'i-idea',
      projectId: 'p-idea',
      projectVisibility: 'organisation_read' as const,
    });
  const onBoard = (role: 'Viewer' | 'Member' | 'Admin'): CallerBinding => ({
    scopeType: 'project',
    scopeId: 'p-idea',
    role,
  });
  const writes = (a: AppAbility) => [
    a.can('create', idea()),
    a.can('update', idea()),
    a.can('transition', idea()),
    a.can('plan', board()),
  ];
  it('lets an organisation Member read it and its issues, as a Viewer', () => {
    const member = defineAbilityFor(caller, [org('Member')]);
    expect([member.can('read', board()), member.can('read', idea())]).toEqual([true, true]);
    expect(projectRoleOf([org('Member')], { id: 'p-idea', visibility: 'organisation_read' })).toBe(
      'Viewer',
    );
  });
  it('refuses that Member every write: create, update (a comment is one), transition, plan, administer', () => {
    const member = defineAbilityFor(caller, [org('Member')]);
    expect([...writes(member), member.can('administer', board())]).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
    // A Viewer binding changes nothing.
    expect(writes(defineAbilityFor(caller, [org('Member'), onBoard('Viewer')]))).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });
  it('lets a Member with a Member binding write and plan, and only an Admin binding administer', () => {
    const bound = defineAbilityFor(caller, [org('Member'), onBoard('Member')]);
    expect([...writes(bound), bound.can('administer', board())]).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(
      projectRoleOf([org('Member'), onBoard('Member')], {
        id: 'p-idea',
        visibility: 'organisation_read',
      }),
    ).toBe('Member');
    expect(
      defineAbilityFor(caller, [org('Member'), onBoard('Admin')]).can('administer', board()),
    ).toBe(true);
  });
  it('makes an organisation Owner or Admin project Admin there, as everywhere', () => {
    for (const role of ['Owner', 'Admin'] as const) {
      const ability = defineAbilityFor(caller, [org(role)]);
      expect([...writes(ability), ability.can('administer', board())]).toEqual([
        true,
        true,
        true,
        true,
        true,
      ]);
    }
  });
  it('gives nobody without an organisation role anything, a binding included', () => {
    expect(defineAbilityFor(caller, [onBoard('Admin')]).can('read', board())).toBe(false);
    expect(
      projectRoleOf([onBoard('Admin')], { id: 'p-idea', visibility: 'organisation_read' }),
    ).toBeNull();
  });
  it('keeps a token inside its limit there: a read token reads, a write token writes only with a binding, and never plans', () => {
    const tokenOf = (scope: TokenScope, projectIds: string[] | null): Caller => ({
      ...caller,
      via: 'mcp',
      credential: { kind: 'token', id: 't', scope, projectIds },
    });
    const reader = defineAbilityFor(tokenOf('issues:read', null), [org('Member')]);
    expect([
      reader.can('read', board()),
      reader.can('read', idea()),
      reader.can('update', idea()),
    ]).toEqual([true, true, false]);
    const limited = defineAbilityFor(tokenOf('issues:read', ['p-other']), [org('Member')]);
    expect([limited.can('read', board()), limited.can('read', idea())]).toEqual([false, false]);
    const writer = defineAbilityFor(tokenOf('issues:write', ['p-idea']), [org('Member')]);
    expect([writer.can('read', idea()), ...writes(writer)]).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
    const boundWriter = defineAbilityFor(tokenOf('issues:write', ['p-idea']), [
      org('Member'),
      onBoard('Member'),
    ]);
    expect(writes(boundWriter)).toEqual([true, true, true, false]);
  });
});

describe('custom field definitions (decision 18)', () => {
  it.each([
    ['an Owner', 'Owner', true],
    ['an Admin', 'Admin', true],
    ['a Member', 'Member', false],
  ] as const)('lets %s define fields: %s', (_name, role, expected) => {
    const ability = defineAbilityFor(caller, [org(role)]);
    expect(allowed(ability, 'defineFields', S.org())).toBe(expected);
  });
  it('never lets a token define fields, whatever its owner may do', () => {
    const ability = defineAbilityFor(token('issues:write'), [org('Owner')]);
    expect(allowed(ability, 'defineFields', S.org())).toBe(false);
  });
});
