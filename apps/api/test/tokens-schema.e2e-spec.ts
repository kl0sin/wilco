import { sql } from 'kysely';
import { TEST_APP_URL, TEST_MIGRATION_URL, freshDatabase, one, rows } from './support/db.js';

const HASH = (n: number) => sql`decode(${n.toString(16).padStart(64, '0')}, 'hex')`;

describe('the api_token table', () => {
  let anna: { id: string };
  const insert = (
    fields: {
      hash?: number;
      name?: string;
      prefix?: string;
      scope?: string;
      projects?: string[] | null;
      expires?: string;
      created?: string;
    },
    url = TEST_MIGRATION_URL,
  ) =>
    rows(
      sql`insert into api_token (org_id, user_id, name, secret_hash, prefix, scope, project_ids, created_at, expires_at)
        select o.id, ${anna.id}::uuid, ${fields.name ?? 'Claude Code on laptop'}, ${HASH(fields.hash ?? 1)}, ${fields.prefix ?? 'wilco_3f9a1c2e'}, ${fields.scope ?? 'issues:read'},
          ${fields.projects === undefined ? null : fields.projects}::uuid[], ${fields.created ?? '2026-11-20T10:00:00Z'}::timestamptz, ${fields.expires ?? '2027-02-18T10:00:00Z'}::timestamptz
        from organisation o returning id`,
      url,
    );

  beforeAll(async () => {
    await freshDatabase();
    anna = await one(
      sql<{
        id: string;
      }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
    );
  });

  it('takes a well-formed token, as the application role too', async () => {
    expect(await insert({ hash: 1 })).toHaveLength(1);
    // The application role names only the columns it is granted; the database dates the token.
    expect(
      await rows(
        sql`insert into api_token (org_id, user_id, name, secret_hash, prefix, scope, project_ids, expires_at)
          select o.id, ${anna.id}::uuid, 'Claude Code on laptop', ${HASH(2)}, 'wilco_3f9a1c2e', 'issues:write',
            ${['019aa0c0-0000-7000-8000-0000000000f1']}::uuid[], now() + interval '90 days'
          from organisation o returning id`,
        TEST_APP_URL,
      ),
    ).toHaveLength(1);
  });
  it.each([
    ['id', sql`id`, sql`'00000000-0000-7000-8000-000000000001'::uuid`],
    ['created_at', sql`created_at`, sql`'2200-01-01T00:00:00Z'::timestamptz`],
    ['last_used_at', sql`last_used_at`, sql`'1999-01-01T00:00:00Z'::timestamptz`],
    ['revoked_at', sql`revoked_at`, sql`now()`],
  ])('does not let the application role choose %s on insert', async (_column, column, value) => {
    await expect(
      rows(
        sql`insert into api_token (org_id, user_id, name, secret_hash, prefix, scope, expires_at, ${column})
          select o.id, ${anna.id}::uuid, 'x', ${HASH(30)}, 'wilco_00000000', 'issues:read', now() + interval '1 day', ${value}
          from organisation o`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(/permission denied/);
  });
  it.each([
    ['an empty name', { hash: 10, name: '   ' }],
    ['a name of 101 characters', { hash: 11, name: 'x'.repeat(101) }],
    ['a prefix of another shape', { hash: 12, prefix: 'wlc_3f9a1c2e' }],
    ['an unknown scope', { hash: 13, scope: 'issues:admin' }],
    ['an empty project list', { hash: 14, projects: [] }],
    [
      '51 projects',
      {
        hash: 15,
        projects: Array.from(
          { length: 51 },
          (_, i) => `019aa0c0-0000-7000-8000-${String(i).padStart(12, '0')}`,
        ),
      },
    ],
    ['an expiry before creation', { hash: 16, expires: '2026-11-20T09:00:00Z' }],
    ['an expiry past 366 days', { hash: 17, expires: '2027-11-22T10:00:00Z' }],
  ])('refuses %s', async (_name, fields) => {
    await expect(insert(fields)).rejects.toThrow(/violates check constraint/);
  });
  it('refuses a hash that is not 32 bytes, and the same hash twice', async () => {
    await expect(
      rows(
        sql`insert into api_token (org_id, user_id, name, secret_hash, prefix, scope, expires_at) select o.id, ${anna.id}::uuid, 'x', '\\x00'::bytea, 'wilco_00000000', 'issues:read', now() + interval '1 day' from organisation o`,
      ),
    ).rejects.toThrow(/violates check constraint/);
    await expect(insert({ hash: 1 })).rejects.toThrow(/duplicate key/);
  });
  it.each([
    ['secret_hash', sql`secret_hash = ${HASH(99)}`],
    ['scope', sql`scope = 'issues:write'`],
    ['project_ids', sql`project_ids = null`],
    ['user_id', sql`user_id = user_id`],
    ['expires_at', sql`expires_at = expires_at + interval '1 day'`],
    ['name', sql`name = 'renamed'`],
    ['prefix', sql`prefix = prefix`],
  ])('does not let the application role change %s', async (_column, set) => {
    await expect(rows(sql`update api_token set ${set}`, TEST_APP_URL)).rejects.toThrow(
      /permission denied/,
    );
  });
  it('lets the application role stamp the last use and revoke, and nothing else', async () => {
    await rows(
      sql`update api_token set last_used_at = now(), revoked_at = now() where secret_hash = ${HASH(1)}`,
      TEST_APP_URL,
    );
    await expect(rows(sql`delete from api_token`, TEST_APP_URL)).rejects.toThrow(
      /permission denied/,
    );
    await expect(rows(sql`truncate api_token`, TEST_APP_URL)).rejects.toThrow(/permission denied/);
  });
  it('keeps a revoked token revoked, as the application role too', async () => {
    // HASH(1) was revoked by the test above.
    for (const url of [TEST_APP_URL, TEST_MIGRATION_URL]) {
      await expect(
        rows(sql`update api_token set revoked_at = null where secret_hash = ${HASH(1)}`, url),
      ).rejects.toThrow(/a revoked token stays revoked/);
      await expect(
        rows(
          sql`update api_token set revoked_at = now() + interval '1 day' where secret_hash = ${HASH(1)}`,
          url,
        ),
      ).rejects.toThrow(/a revoked token stays revoked/);
    }
    await rows(
      sql`update api_token set last_used_at = now() where secret_hash = ${HASH(1)}`,
      TEST_APP_URL,
    );
    expect(
      await rows(
        sql`update api_token set revoked_at = now() where secret_hash = ${HASH(1)} and revoked_at is null returning id`,
        TEST_APP_URL,
      ),
    ).toEqual([]);
  });
  it('lets the application role lock a token row for share', async () => {
    // stillActive (Task 3) reads the token row `for share`; PostgreSQL wants UPDATE on at least one column for it, which the column grant gives.
    expect(
      await rows(
        sql`select 1 from api_token where secret_hash = ${HASH(2)} for share`,
        TEST_APP_URL,
      ),
    ).toHaveLength(1);
  });
});
