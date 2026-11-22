import type { ApiError } from '@wilco/contracts';

/** What the quick-add says when an add is refused, the same on the issue list and the backlog: a lost right, an archived project, or an add the server did not take (the same title sends the same id again). */
export function addRefusal(result: { status: number; error: ApiError }): string {
  if (result.status === 403) return $localize`Only people with access can add issues here.`;
  if (result.error.code === 'project_archived') return $localize`This project is archived.`;
  return $localize`The issue was not added. Press Enter to try again.`;
}
