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

const ask = (ability: AppAbility, check: Check, visibility: Row['visibility']): boolean => {
  const project = subject('Project', { id: PROJECT, visibility });
  const issue = subject('Issue', { id: 'i-1', projectId: PROJECT, projectVisibility: visibility });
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
  it('holds every combination: 4 roles × 2 visibilities × 4 bindings × 9 credentials', () => {
    expect(MATRIX).toHaveLength(288);
  });
});
