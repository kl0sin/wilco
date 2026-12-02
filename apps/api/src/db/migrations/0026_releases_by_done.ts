import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Releases without environments (design 2026-12-02-wilco-code-and-releases, "Releases without environments"): a project with fewer than two environments cuts a release from its Done issues, shipped at its cut, with no environments and no commits, so a release's two environments, its last commit and its branch may be null. The app role's grants are unchanged: the cut inserts the release and then sets its shipped time, which it may already update.
export function releasesByDone(): Migration {
  return {
    async up(db) {
      await sql`
        alter table code_release
          alter column cut_from_id drop not null,
          alter column ships_to_id drop not null,
          alter column to_sha drop not null,
          alter column to_branch drop not null,
          add constraint code_release_by_environments_or_done check (
            (cut_from_id is not null and ships_to_id is not null and to_sha is not null and to_branch is not null)
            or (cut_from_id is null and ships_to_id is null and to_sha is null and to_branch is null and from_sha is null)
          )
      `.execute(db);
    },
  };
}
