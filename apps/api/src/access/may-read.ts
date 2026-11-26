import type { HttpException } from '@nestjs/common';
import { isApiError } from '../http/api-error.js';
import { stillMay } from '../issues/sprint-settle.js';
import type { Access } from './access.js';
import type { lockVisibleProject } from './visible-projects.js';

export type Locked = NonNullable<Awaited<ReturnType<typeof lockVisibleProject>>>;

// `stillMay` answers a project made private while the command waited with `project_not_found`; on the comment and link paths that is the caller's own 404 (an issue's, a comment's or a link's), so it answers exactly as a missing one (comments plan decision 2, links plan decision 5).
export function mayRead(access: Access, locked: Locked, notFound: () => HttpException): void {
  try {
    stillMay(access, locked, 'read');
  } catch (error) {
    throw isApiError(error, 'project_not_found') ? notFound() : error;
  }
}
