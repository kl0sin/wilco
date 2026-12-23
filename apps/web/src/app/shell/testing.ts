import type { ProjectListItem } from '@wilco/contracts';

/** An item of the person's project list, invented: Dispatch DSP by default, a Member, not archived. */
export function projectItem(overrides: Partial<ProjectListItem> = {}): ProjectListItem {
  return {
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
    ...overrides,
  };
}

export const DISPATCH = projectItem();
export const DEPOT = projectItem({
  id: '019aa0c0-0000-7000-8000-000000000210',
  key: 'DPF',
  name: 'Depot floor',
});
