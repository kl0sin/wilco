import { mayWork } from './project-role';

describe('mayWork', () => {
  it.each([
    ['Admin', true],
    ['Member', true],
    ['Viewer', false],
  ] as const)('answers %s with %s in a project that is not archived', (role, may) => {
    expect(mayWork({ role, archivedAt: null })).toBe(may);
  });

  it('answers no without a project yet', () => {
    expect(mayWork(null)).toBe(false);
    expect(mayWork(undefined)).toBe(false);
  });

  it.each(['Admin', 'Member', 'Viewer'] as const)(
    'answers no to %s in an archived project, which is read-only (decision 17)',
    (role) => {
      expect(mayWork({ role, archivedAt: '2026-11-13T10:00:00.000Z' })).toBe(false);
    },
  );
});
