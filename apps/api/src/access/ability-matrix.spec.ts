import { subject } from '@casl/ability';
import {
  accessOf,
  CHECKS,
  type Check,
  MATRIX,
  PROJECT,
  type Row,
  rowName,
} from '../../test/support/access-matrix.js';
import { allowed, type AppAbility, defineAbilityFor, projectRoleOf } from './ability.js';

const IDEAS = '019aa0c0-0000-7000-8000-0000000000e3';

const ask = (
  ability: AppAbility,
  check: Check,
  visibility: Row['visibility'],
  id: string = PROJECT,
): boolean => {
  const project = subject('Project', { id, visibility });
  const issue = subject('Issue', { id: 'i-1', projectId: id, projectVisibility: visibility });
  switch (check) {
    case 'project read':
      return allowed(ability, 'read', project);
    case 'project administer':
      return allowed(ability, 'administer', project);
    case 'project plan':
      return allowed(ability, 'plan', project);
    case 'issue read':
      return allowed(ability, 'read', issue);
    case 'issue create':
      return allowed(ability, 'create', issue);
    case 'issue update':
      return allowed(ability, 'update', issue);
    case 'issue transition':
      return allowed(ability, 'transition', issue);
    case 'issue delete':
      return allowed(ability, 'delete', issue);
    case 'fields define':
      return allowed(ability, 'defineFields', subject('Organisation', { id: 'org-1' }));
  }
};

describe('the ability matrix (decision 48)', () => {
  it.each(MATRIX.map((r) => [rowName(r), r] as const))('%s', (_name, r) => {
    const { caller, bindings } = accessOf(r);
    const ability = defineAbilityFor(caller, bindings);
    expect(
      Object.fromEntries(CHECKS.map((check) => [check, ask(ability, check, r.visibility)])),
    ).toEqual(r.allowed);
    if (r.credential === 'session')
      expect(projectRoleOf(bindings, { id: PROJECT, visibility: r.visibility })).toBe(r.role);
  });
  // A project's own Ideas (Ideas per project design, "The access rule"): `bindingsWithIdeas` repeats each binding on the project on its Ideas, and 0021's trigger gives the Ideas its project's visibility, so the unchanged rules answer for the Ideas what they answer for the project. A token's limit reaches the Ideas through `authenticate` (token-auth and ideas-per-project e2e specs).
  it.each(MATRIX.filter((r) => r.credential === 'session').map((r) => [rowName(r), r] as const))(
    'a project’s own Ideas as its project: %s',
    (_name, r) => {
      const { caller, bindings } = accessOf(r);
      const withIdeas = bindings.flatMap((b) =>
        b.scopeType === 'project' && b.scopeId === PROJECT ? [b, { ...b, scopeId: IDEAS }] : [b],
      );
      const ability = defineAbilityFor(caller, withIdeas);
      expect(
        Object.fromEntries(
          CHECKS.map((check) => [check, ask(ability, check, r.visibility, IDEAS)]),
        ),
      ).toEqual(r.allowed);
      expect(projectRoleOf(withIdeas, { id: IDEAS, visibility: r.visibility })).toBe(r.role);
    },
  );
  it('holds every combination: 4 roles × 3 visibilities × 4 bindings × 9 credentials', () => {
    expect(MATRIX).toHaveLength(432);
  });
});
