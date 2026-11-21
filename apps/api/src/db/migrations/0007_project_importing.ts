import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// The trial import (milestone 4). While `importing_since` is set the project takes no new issues (IssueService.create), so imported numbers never meet wilco's own. The column grant is named although 0001's default privileges cover it today: a later narrowing of `project`'s update grants to a column list (the M7 plan) must keep this column, and this grant is what it keeps.
export function projectImporting(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      await sql`alter table project add column importing_since timestamptz`.execute(db);
      await sql`grant update (importing_since) on project to ${app}`.execute(db);
    },
  };
}
