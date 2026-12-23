import type { ProjectListItem } from '@wilco/contracts';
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

  it("takes an item of the person's project list, which carries the role and the archived time too", () => {
    const dispatch: ProjectListItem = {
      id: '019aa0c0-0000-7000-8000-000000000200',
      key: 'DSP',
      name: 'Dispatch',
      description: null,
      visibility: 'organisation',
      kind: 'delivery',
      archivedAt: null,
      sprints: true,
      role: 'Member',
      assignedToMe: 0,
      activity: Array<number>(14).fill(0),
      lastChangeAt: null,
      recentActors: [],
      customerService: false,
    };
    expect([
      mayWork(dispatch),
      mayWork({ ...dispatch, role: 'Viewer' }),
      mayWork({ ...dispatch, archivedAt: '2026-11-13T10:00:00.000Z' }),
    ]).toEqual([true, false, false]);
  });
});
