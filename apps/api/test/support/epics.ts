import type { EpicColor } from '@wilco/contracts';
import { sql } from 'kysely';
import { rows } from './db.js';

// Epics design, "The rule": every read applies the rule again, so a row that drifted out of it reads as no epic. No command leaves such a row (an epic with a parent, a colour on a standard issue), so these put one in place with the owner role. Everything a command can write, a spec writes through the command.

/** Sets the issue's `parent_id` by SQL, with no history row. */
export async function writeParentBySql(childId: string, parentId: string | null): Promise<void> {
  await rows(sql`update issue set parent_id = ${parentId}::uuid where id = ${childId}::uuid`);
}

/** Sets the issue's `epic_color` by SQL, with no history row. */
export async function writeEpicColorBySql(issueId: string, color: EpicColor | null): Promise<void> {
  await rows(sql`update issue set epic_color = ${color} where id = ${issueId}::uuid`);
}
