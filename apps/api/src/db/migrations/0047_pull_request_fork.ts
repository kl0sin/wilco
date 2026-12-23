import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Whether a pull request's head is another repository than its base, a fork's (minors list, "A fork's pull request with the same branch name counts"): GitHub's `pull_request.head.repo` is another repository, or null once that fork is deleted. A branch is matched to the pull requests from its name only where this is not true, so a fork's pull request from a branch of the same name is not the branch's. Null for rows made before, which keep that match until their pull request's next event says.
export function pullRequestFork(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        sql`alter table code_pull_request add column from_fork boolean`,
        // 0024 grants insert and update on named columns only.
        sql`grant insert (from_fork), update (from_fork) on code_pull_request to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
