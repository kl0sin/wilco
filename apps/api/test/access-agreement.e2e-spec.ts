import { sql, type Kysely } from 'kysely';
import { subject } from '@casl/ability';
import { allowed, defineAbilityFor, projectRoleOf } from '../src/access/ability.js';
import { bindingsWithIdeas } from '../src/access/still-active.js';
import { readersOf, projectIdIs, visibleProjectIds } from '../src/access/visible-projects.js';
import { createDb } from '../src/db/create-db.js';
import type { DB } from '../src/db/db.types.js';
import { TEST_APP_URL, freshDatabase, one, rows } from './support/db.js';
import {
  accessOf,
  type Bound,
  MATRIX,
  type OrgRole,
  type Row,
  rowName,
} from './support/access-matrix.js';

// Decision 48: the SQL says what the rules say, row for row. ability-matrix.spec.ts checks CASL against the same table.
describe('visibleProjectIds and readersOf agree with the ability matrix', () => {
  let db: Kysely<DB>;
  const ids: Record<string, string> = {};
  // One person per organisation role and binding, bound the same way in FLT (organisation), IDEA (organisation_read) and SEC (private).
  const people = new Map<string, string>();
  const personKey = (org: OrgRole, bound: Bound) => `${org}/${bound}`;

  beforeAll(async () => {
    await freshDatabase();
    const creator = await one(
      sql<{
        id: string;
      }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
    );
    for (const [key, visibility] of [
      ['FLT', 'organisation'],
      ['SEC', 'private'],
      ['IDEA', 'organisation_read'],
      ['OPS', 'organisation'],
    ] as const)
      ids[key] = (
        await one(
          sql<{ id: string }>`insert into project (org_id, key, name, visibility, created_by)
            select o.id, ${key}, ${key}, ${visibility}, ${creator.id}::uuid from organisation o returning id`,
        )
      ).id;
    for (const org of ['Owner', 'Admin', 'Member', 'none'] as const)
      for (const bound of ['none', 'Viewer', 'Member', 'Admin'] as const) {
        const { id } = await one(
          sql<{
            id: string;
          }>`insert into "user" (name, email) values (${`${org} ${bound}`}, ${`${org}.${bound}@example.com`.toLowerCase()}) returning id`,
        );
        people.set(personKey(org, bound), id);
        if (org !== 'none')
          await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
            select o.id, 'user', ${id}::uuid, 'organisation', o.id, ${org} from organisation o`);
        if (bound !== 'none')
          for (const project of [ids.FLT, ids.SEC, ids.IDEA])
            await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
              select o.id, 'user', ${id}::uuid, 'project', ${project}::uuid, ${bound} from organisation o`);
      }
    // A disabled Owner reads nothing through readersOf.
    const { id: gone } = await one(
      sql<{
        id: string;
      }>`insert into "user" (name, email, disabled_at) values ('Tom R.', 'tom@example.com', now()) returning id`,
    );
    people.set('disabled', gone);
    await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
      select o.id, 'user', ${gone}::uuid, 'organisation', o.id, 'Owner' from organisation o`);
    // Each project's own Ideas (0021): its visibility the parent's, held by the trigger, and no binding of its own.
    for (const key of ['FLT', 'SEC', 'IDEA'] as const)
      ids[`${key}I`] = (
        await one(
          sql<{ id: string }>`insert into project (org_id, key, name, kind, parent_id, created_by)
            select o.id, ${`${key}I`}, ${key}, 'ideas', ${ids[key]!}::uuid, ${creator.id}::uuid from organisation o returning id`,
        )
      ).id;
    db = createDb<DB>(TEST_APP_URL);
  });
  afterAll(() => db?.destroy());

  const projectOf = (visibility: Row['visibility']) =>
    ({ organisation: ids.FLT!, organisation_read: ids.IDEA!, private: ids.SEC! })[visibility];
  it.each(MATRIX.map((r) => [rowName(r), r] as const))(
    'visibleProjectIds: %s',
    async (_name, r) => {
      const project = projectOf(r.visibility);
      const access = accessOf(r, project, ids.OPS!);
      const visible = await db
        .selectFrom('project')
        .select('id')
        .where('id', '=', project)
        .where('id', 'in', visibleProjectIds(db, access))
        .execute();
      expect(visible.length === 1).toBe(r.allowed['project read']);
    },
  );
  it.each(['organisation', 'organisation_read', 'private'] as const)(
    'readersOf a %s project is everyone the matrix lets read it with a session, and nobody disabled',
    async (visibility) => {
      const project = projectOf(visibility);
      const readers = new Set(
        (await readersOf(db, projectIdIs(db, project)).execute()).map((row) => row.id),
      );
      const expected = MATRIX.filter(
        (r) =>
          r.visibility === visibility && r.credential === 'session' && r.allowed['project read'],
      ).map((r) => people.get(personKey(r.org, r.bound)));
      // Anna, the creator in this file, holds no binding and so reads nothing.
      const byId = (a: string | undefined, b: string | undefined) =>
        (a ?? '').localeCompare(b ?? '');
      expect([...readers].sort(byId)).toEqual([...new Set(expected)].sort(byId));
      expect(readers.has(people.get('disabled')!)).toBe(false);
    },
  );
  // The Ideas per project rule in every place it lives (design, "The access rule"): the bindings as `bindingsWithIdeas` loads them, then visibleProjectIds, projectRoleOf, defineAbilityFor and readersOf unchanged, give a project's own Ideas exactly its project's answer.
  const childOf = (visibility: Row['visibility']) =>
    ({ organisation: ids.FLTI!, organisation_read: ids.IDEAI!, private: ids.SECI! })[visibility];
  it.each(MATRIX.filter((r) => r.credential === 'session').map((r) => [rowName(r), r] as const))(
    'a project’s own Ideas reads as its project: %s',
    async (_name, r) => {
      const child = childOf(r.visibility);
      const bindings = await bindingsWithIdeas(db, people.get(personKey(r.org, r.bound))!);
      const { caller } = accessOf(r);
      const access = { caller, bindings };
      const visible = await db
        .selectFrom('project')
        .select('id')
        .where('id', '=', child)
        .where('id', 'in', visibleProjectIds(db, access))
        .execute();
      expect(visible.length === 1).toBe(r.allowed['project read']);
      expect(projectRoleOf(bindings, { id: child, visibility: r.visibility })).toBe(r.role);
      const ability = defineAbilityFor(caller, bindings);
      expect(
        allowed(ability, 'read', subject('Project', { id: child, visibility: r.visibility })),
      ).toBe(r.allowed['project read']);
      expect(
        allowed(
          ability,
          'update',
          subject('Issue', { id: 'i-1', projectId: child, projectVisibility: r.visibility }),
        ),
      ).toBe(r.allowed['issue update']);
    },
  );
  it.each(['organisation', 'organisation_read', 'private'] as const)(
    'readersOf a %s project’s own Ideas is readersOf the project',
    async (visibility) => {
      const ofIds = async (id: string) =>
        (await readersOf(db, projectIdIs(db, id)).execute()).map((row) => row.id).sort();
      expect(await ofIds(childOf(visibility))).toEqual(await ofIds(projectOf(visibility)));
    },
  );

  it('readersOf several projects is the union, and of none is nobody', async () => {
    const union = await readersOf(db, db.selectFrom('project').select('project.id')).execute();
    const flt = await readersOf(db, projectIdIs(db, ids.FLT!)).execute();
    const sec = await readersOf(db, projectIdIs(db, ids.SEC!)).execute();
    const idea = await readersOf(db, projectIdIs(db, ids.IDEA!)).execute();
    expect(new Set(union.map((r) => r.id))).toEqual(
      new Set([...flt, ...sec, ...idea].map((r) => r.id)),
    );
    const none = await readersOf(
      db,
      db
        .selectFrom('project')
        .select('project.id')
        .where(sql<boolean>`false`),
    ).execute();
    // Not even an Owner: find_users of a token limited to nothing finds nobody (decision 28).
    expect(none).toEqual([]);
  });
});
