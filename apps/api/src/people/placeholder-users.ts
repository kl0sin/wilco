import { createHash } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';
import type { Finding } from '../import/findings.js';
import { UNKNOWN_ACCOUNT } from '../import/jira-mapper.js';

// Reserved (RFC 2606) and in no allowed domain: nobody signs in with such an address.
export const PLACEHOLDER_DOMAIN = 'placeholder.invalid';

// The placeholder address of one Jira account: derived, so a re-run finds the same row, and no account id is stored (decision 17).
export function placeholderEmail(source: string, accountId: string): string {
  const hash = createHash('sha256').update(`${source}\0${accountId}`).digest('hex');
  return `jira-${hash.slice(0, 24)}@${PLACEHOLDER_DOMAIN}`;
}

export type PeopleMatch = { people: Map<string, string>; created: number; findings: Finding[] };

// Each account to a wilco user id: one internal person of that name (placeholders left out), else a disabled placeholder. Apps always get a placeholder (decision 16), and so does the stand-in for a missing author, whatever a person is called.
export async function matchPeople(
  db: Kysely<DB>,
  source: string,
  accounts: ReadonlyMap<string, { name: string; app: boolean }>,
): Promise<PeopleMatch> {
  // Both sides normalised once, by PostgreSQL (every ASCII whitespace trimmed, not only spaces; case-insensitive), so the JavaScript and the database rules can never disagree; keyed by the Jira name as given.
  const names = [...new Set([...accounts.values()].map(({ name }) => name))];
  const candidates = new Map<string, string[]>();
  if (names.length > 0) {
    const { rows } = await sql<{ wanted: string; id: string }>`
      select wanted.name as wanted, u.id
      from unnest(${names}::text[]) as wanted(name)
      join "user" u on lower(btrim(u.name, E' \\t\\n\\r\\f\\v')) = lower(btrim(wanted.name, E' \\t\\n\\r\\f\\v'))
      where u.kind = 'internal' and u.email not like ${`%@${PLACEHOLDER_DOMAIN}`}`.execute(db);
    for (const { wanted, id } of rows)
      candidates.set(wanted, [...(candidates.get(wanted) ?? []), id]);
  }

  const people = new Map<string, string>();
  const findings: Finding[] = [];
  let created = 0;
  for (const [accountId, { name, app }] of accounts) {
    const found = app || accountId === UNKNOWN_ACCOUNT ? [] : (candidates.get(name) ?? []);
    if (found.length === 1 && found[0] !== undefined) {
      people.set(accountId, found[0]);
      // Named in the report, so the operator sees whom history will name before it is permanent.
      findings.push({ kind: 'mapped', field: 'person' }, { kind: 'matched_person', value: name });
      continue;
    }
    if (app) findings.push({ kind: 'app_account', value: name });
    else if (found.length > 1) findings.push({ kind: 'ambiguous_person', value: name });
    findings.push({ kind: 'placeholder', value: name });
    const email = placeholderEmail(source, accountId);
    // Disabled and without a role binding: never a sign-in, never on the people screen (decision 17).
    const inserted = await db
      .insertInto('user')
      .values({ name, email, kind: 'internal', disabled_at: sql<Date>`now()` })
      .onConflict((oc) => oc.column('email').doNothing())
      .returning('id')
      .executeTakeFirst();
    if (inserted) created++;
    const { id } =
      inserted ??
      (await db
        .selectFrom('user')
        .select('id')
        .where('email', '=', email)
        .executeTakeFirstOrThrow());
    people.set(accountId, id);
  }
  return { people, created, findings };
}
