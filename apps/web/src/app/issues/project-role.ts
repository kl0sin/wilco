import type { ProjectDetail } from '@wilco/contracts';

/** Whether the caller may change issues in a project, from their role there (decision 6), never from the session's rules, which carry no project rights; and never in an archived project, which is read-only for everyone (plan M7 decision 17). No project yet means no. The one place the issue pages decide it: the quick add, the header, the rail and the description all follow. */
export const mayWork = (
  project: Pick<ProjectDetail, 'role' | 'archivedAt'> | null | undefined,
): boolean =>
  !!project &&
  project.archivedAt === null &&
  (project.role === 'Member' || project.role === 'Admin');
