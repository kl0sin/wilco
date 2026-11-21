import type { ProjectRole } from '@wilco/contracts';

/** Whether the caller may change issues in a project, from their role there (decision 6): never from the session's rules, which carry no project rights. No project yet means no. */
export const mayWork = (role: ProjectRole | undefined): boolean =>
  role === 'Member' || role === 'Admin';
