import { subject } from '@casl/ability';
import type { OrganisationRole } from '@wilco/contracts';
import { sql, type Kysely } from 'kysely';
import {
  defineAbilityFor,
  type CallerBinding,
  type ProjectSubject,
} from '../src/access/ability.js';
import type { Caller } from '../src/access/caller.js';
import { visibleProjectIds } from '../src/access/visible-projects.js';
import { createDb } from '../src/db/create-db.js';
import type { DB } from '../src/db/db.types.js';
import { TEST_APP_URL, freshDatabase, one, rows } from './support/db.js';

const ORG = '019aa0c0-0000-7000-8000-0000000000a0';
const caller: Caller = {
  userId: '019aa0c0-0000-7000-8000-000000000001',
  credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' },
  via: 'web',
  ip: null,
  userAgent: null,
  requestId: '019aa0c0-0000-7000-8000-0000000000c0',
  clientName: null,
};
const org = (role: OrganisationRole): CallerBinding => ({
  scopeType: 'organisation',
  scopeId: ORG,
  role,
});

describe('visibleProjectIds', () => {
  let db: Kysely<DB>;
  beforeAll(async () => {
    await freshDatabase();
    const anna = await one(
      sql<{
        id: string;
      }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
    );
    // Nothing in the product makes a project private before milestone 6, so the test writes the column itself.
    await rows(sql`
      insert into project (org_id, key, name, visibility, created_by)
      select o.id, p.key, p.name, p.visibility, ${anna.id}::uuid from organisation o,
        (values ('FLT', 'Fleet', 'organisation'), ('OPS', 'Operations', 'organisation'), ('SEC', 'Secret', 'private')) as p (key, name, visibility)`);
    db = createDb<DB>(TEST_APP_URL);
  });
  afterAll(() => db?.destroy());
  it.each<[who: string, bindings: CallerBinding[], expected: string[]]>([
    ['an Owner', [org('Owner')], ['FLT', 'OPS', 'SEC']],
    ['an Admin', [org('Admin')], ['FLT', 'OPS', 'SEC']], // project Admin everywhere (decision 3)
    ['a Member who is also an Admin', [org('Member'), org('Admin')], ['FLT', 'OPS', 'SEC']],
    ['a Member', [org('Member')], ['FLT', 'OPS']],
    ['somebody with no binding', [], []],
  ])(
    'gives %s exactly the projects the ability lets them read',
    async (_who, bindings, expected) => {
      const visible = await db
        .selectFrom('project')
        .select('key')
        .where('id', 'in', visibleProjectIds(db, { caller, bindings }))
        .orderBy('key')
        .execute();
      expect(visible.map((project) => project.key)).toEqual(expected);
      const ability = defineAbilityFor(caller, bindings);
      const all = await db
        .selectFrom('project')
        .select(['id', 'key', 'visibility'])
        .orderBy('key')
        .execute();
      const readable = all.filter((project) =>
        ability.can(
          'read',
          subject('Project', {
            id: project.id,
            visibility: project.visibility as ProjectSubject['visibility'],
          }),
        ),
      );
      expect(readable.map((project) => project.key)).toEqual(expected);
    },
  );
  it("limits the visible projects to the token's list in SQL, inside what the owner sees", async () => {
    const ids = Object.fromEntries(
      (await db.selectFrom('project').select(['key', 'id']).execute()).map((p) => [p.key, p.id]),
    );
    const limited = (role: OrganisationRole, keys: string[]) => ({
      caller: {
        ...caller,
        via: 'mcp' as const,
        credential: {
          kind: 'token' as const,
          id: caller.credential.id,
          scope: 'issues:read' as const,
          projectIds: keys.map((key) => ids[key]!),
        },
      },
      bindings: [org(role)],
    });
    const visible = async (access: ReturnType<typeof limited>) =>
      (
        await db
          .selectFrom('project')
          .select('key')
          .where('id', 'in', visibleProjectIds(db, access))
          .orderBy('key')
          .execute()
      ).map((p) => p.key);
    expect(await visible(limited('Owner', ['FLT', 'SEC']))).toEqual(['FLT', 'SEC']);
    expect(await visible(limited('Member', ['FLT', 'SEC']))).toEqual(['FLT']); // SEC is private: the limit never adds
    expect(await visible(limited('Member', ['SEC']))).toEqual([]);
    expect(await visible({ ...limited('Owner', ['FLT']), bindings: [] })).toEqual([]);
    expect(await visible(limited('Owner', []))).toEqual([]); // an empty limit is no project (decision 27)
  });
  it('gives a Member bound as Viewer in the private SEC the organisation projects and SEC', async () => {
    const { id: secId } = await one(sql<{ id: string }>`select id from project where key = 'SEC'`);
    const bindings: CallerBinding[] = [
      org('Member'),
      { scopeType: 'project', scopeId: secId, role: 'Viewer' },
    ];
    const visible = await db
      .selectFrom('project')
      .select('key')
      .where('id', 'in', visibleProjectIds(db, { caller, bindings }))
      .orderBy('key')
      .execute();
    expect(visible.map((project) => project.key)).toEqual(['FLT', 'OPS', 'SEC']);
  });
  // Last: it adds IDEA, a project everyone reads and only its members change (Ideas design, "Permissions and visibility").
  it('gives every role an organisation_read project, as the ability does, and a limited token only inside its limit', async () => {
    const { id: ideaId } = await one(
      sql<{ id: string }>`insert into project (org_id, key, name, visibility, created_by)
        select o.id, 'IDEA', 'Ideas', 'organisation_read', p.created_by from organisation o, project p where p.key = 'FLT'
        returning id`,
    );
    const keys = async (access: Parameters<typeof visibleProjectIds>[1]) =>
      (
        await db
          .selectFrom('project')
          .select('key')
          .where('id', 'in', visibleProjectIds(db, access))
          .orderBy('key')
          .execute()
      ).map((p) => p.key);
    for (const [bindings, expected] of [
      [[org('Owner')], ['FLT', 'IDEA', 'OPS', 'SEC']],
      [[org('Admin')], ['FLT', 'IDEA', 'OPS', 'SEC']],
      [[org('Member')], ['FLT', 'IDEA', 'OPS']],
      [[], []],
    ] as const) {
      expect(await keys({ caller, bindings: [...bindings] })).toEqual(expected);
      const ability = defineAbilityFor(caller, [...bindings]);
      expect(
        ability.can(
          'read',
          subject('Project', { id: ideaId, visibility: 'organisation_read' as const }),
        ),
      ).toBe(expected.includes('IDEA' as never));
    }
    const token = (projectIds: string[]) => ({
      caller: {
        ...caller,
        via: 'mcp' as const,
        credential: {
          kind: 'token' as const,
          id: caller.credential.id,
          scope: 'issues:read' as const,
          projectIds,
        },
      },
      bindings: [org('Member')],
    });
    expect(await keys(token([ideaId]))).toEqual(['IDEA']);
    const { id: fltId } = await one(sql<{ id: string }>`select id from project where key = 'FLT'`);
    expect(await keys(token([fltId]))).toEqual(['FLT']); // the board is hidden from a token limited away from it
  });
});
