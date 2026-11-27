import type { Issue } from '@wilco/contracts';
import { sql } from 'kysely';
import { TEST_APP_URL, one, rows } from './support/db.js';
import { type Fleet, createIssue, startFleet, uuidv7 } from './support/fleet.js';

const FIXED = "A link's kind and ends never change, and a removed link cannot be changed.";
const THIRD = "A link event belongs to one of the link's issues.";

// What the database itself guarantees about links (migration 0013), whatever the code does: one live link per pair, no self link, what a link is never changes, a removed link is final, history points only at a link of its own issue, and the application role can neither hard-delete a link nor change what it is.
describe('migration 0013_issue_links', () => {
  let f: Fleet;
  let a: Issue;
  let b: Issue;
  let c: Issue;
  beforeAll(async () => {
    f = await startFleet();
    a = await createIssue(f, { title: 'Route sheet prints twice' });
    b = await createIssue(f, { title: 'Depot printer drops the second page' });
    c = await createIssue(f, { title: 'Dispatch board loses its filter' });
  });
  afterAll(() => f?.app.close());

  // A link row written with the owner role (or `url`), which may also insert it already removed. Answers its id.
  const insertLink = async (
    from: Issue,
    to: Issue,
    kind = 'blocks',
    how: { removedAt?: boolean; removedBy?: string | null; url?: string } = {},
  ): Promise<string> => {
    const id = await uuidv7();
    const columns =
      how.removedAt === undefined && how.removedBy === undefined
        ? sql`(id, kind, from_issue_id, to_issue_id, created_by) values (${id}::uuid, ${kind}, ${from.id}::uuid, ${to.id}::uuid, ${f.anna.userId}::uuid)`
        : sql`(id, kind, from_issue_id, to_issue_id, created_by, removed_at, removed_by) values (${id}::uuid, ${kind}, ${from.id}::uuid, ${to.id}::uuid, ${f.anna.userId}::uuid, ${how.removedAt ? sql`now()` : sql`null`}, ${how.removedBy ?? null}::uuid)`;
    await rows(sql`insert into issue_link ${columns}`, how.url);
    return id;
  };
  const remove = (id: string, url?: string) =>
    rows(
      sql`update issue_link set removed_at = now(), removed_by = ${f.piotr.userId}::uuid where id = ${id}::uuid`,
      url,
    );
  // A pair starts unlinked in each case: every live link of the three issues is removed first.
  const unlinkAll = () =>
    rows(
      sql`update issue_link set removed_at = now(), removed_by = ${f.anna.userId}::uuid where removed_at is null`,
    );
  const insertEvent = (kind: string, linkId: string | null, issue: Issue = a) =>
    rows(
      sql`insert into issue_event (issue_id, project_id, actor_id, actor_kind, via, request_id, kind, link_id)
        values (${issue.id}::uuid, ${f.fleet.id}::uuid, ${f.anna.userId}::uuid, 'user', 'web', ${sql`uuidv7()`}, ${kind}, ${linkId}::uuid)`,
    );

  it('refuses a link from an issue to itself', async () => {
    await expect(insertLink(a, a)).rejects.toThrow(/check constraint/);
  });

  it.each([
    ['the same direction and kind', (x: Issue, y: Issue) => insertLink(x, y, 'blocks')],
    ['the opposite direction', (x: Issue, y: Issue) => insertLink(y, x, 'blocks')],
    ['another kind', (x: Issue, y: Issue) => insertLink(x, y, 'relates')],
    ['another kind the other way', (x: Issue, y: Issue) => insertLink(y, x, 'duplicates')],
  ])('refuses a second live link on one pair: %s', async (_, second) => {
    await unlinkAll();
    await insertLink(a, b, 'blocks');
    await expect(second(a, b)).rejects.toThrow(/issue_link_pair/);
  });

  it('links a pair anew after its link is removed, and keeps both rows', async () => {
    await unlinkAll();
    const first = await insertLink(a, b, 'blocks');
    await remove(first);
    const again = await insertLink(b, a, 'relates');
    const found = await rows(
      sql<{
        id: string;
        live: boolean;
      }>`select id, removed_at is null as live from issue_link where id in (${first}::uuid, ${again}::uuid) order by id`,
    );
    expect(found).toEqual([
      { id: first, live: false },
      { id: again, live: true },
    ]);
  });

  it('refuses a remove time without a remover, and a remover without a time', async () => {
    await unlinkAll();
    await expect(insertLink(a, c, 'relates', { removedAt: true })).rejects.toThrow(
      /check constraint/,
    );
    await expect(insertLink(a, c, 'relates', { removedBy: f.piotr.userId })).rejects.toThrow(
      /check constraint/,
    );
    const id = await insertLink(a, c, 'relates');
    await expect(
      rows(sql`update issue_link set removed_at = now() where id = ${id}::uuid`),
    ).rejects.toThrow(/check constraint/);
  });

  it('refuses a kind it does not know', async () => {
    await unlinkAll();
    await expect(insertLink(a, c, 'clones')).rejects.toThrow(/check constraint/);
  });

  it.each([
    ['kind', () => sql`kind = 'relates'`],
    ['from_issue_id', () => sql`from_issue_id = ${c.id}::uuid`],
    ['to_issue_id', () => sql`to_issue_id = ${c.id}::uuid`],
    ['created_by', () => sql`created_by = ${f.piotr.userId}::uuid`],
    ['created_at', () => sql`created_at = now() - interval '1 day'`],
    ['removed_at', () => sql`removed_at = now() + interval '1 second'`],
    ['removed_by', () => sql`removed_by = ${f.anna.userId}::uuid`],
  ])('refuses any change of a removed link, its %s too, to the owner role', async (_, set) => {
    await unlinkAll();
    const id = await insertLink(a, b, 'blocks');
    await remove(id);
    await expect(rows(sql`update issue_link set ${set()} where id = ${id}::uuid`)).rejects.toThrow(
      FIXED,
    );
    // Reviving a removed link is a change of the row too.
    await expect(
      rows(sql`update issue_link set removed_at = null, removed_by = null where id = ${id}::uuid`),
    ).rejects.toThrow(FIXED);
  });

  it('refuses the application role a second remove or a revival of a removed link', async () => {
    await unlinkAll();
    const id = await insertLink(a, b, 'blocks');
    await remove(id, TEST_APP_URL);
    // The role may update these two columns of a live link, so the trigger is what stops it here.
    await expect(remove(id, TEST_APP_URL)).rejects.toThrow(FIXED);
    await expect(
      rows(
        sql`update issue_link set removed_at = null, removed_by = null where id = ${id}::uuid`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(FIXED);
  });

  it.each([
    ['kind', () => sql`kind = 'relates'`],
    ['from_issue_id', () => sql`from_issue_id = ${c.id}::uuid`],
    ['to_issue_id', () => sql`to_issue_id = ${c.id}::uuid`],
    ['created_by', () => sql`created_by = ${f.piotr.userId}::uuid`],
    ['created_at', () => sql`created_at = now() - interval '1 day'`],
  ])('refuses a change of a live link’s %s, to the owner role', async (_, set) => {
    await unlinkAll();
    const id = await insertLink(a, b, 'blocks');
    await expect(rows(sql`update issue_link set ${set()} where id = ${id}::uuid`)).rejects.toThrow(
      FIXED,
    );
    expect(
      await one(
        sql<{
          live: boolean;
        }>`select removed_at is null as live from issue_link where id = ${id}::uuid`,
      ),
    ).toEqual({ live: true });
  });

  it('ties a link event to a link, and a change event to none', async () => {
    await unlinkAll();
    const link = await insertLink(a, b, 'blocks');
    await expect(insertEvent('link_added', link, a)).resolves.toBeDefined();
    await expect(insertEvent('link_removed', link, b)).resolves.toBeDefined();
    await expect(insertEvent('link_added', null)).rejects.toThrow(/issue_event_link_kind/);
    await expect(insertEvent('link_removed', null)).rejects.toThrow(/issue_event_link_kind/);
    await expect(insertEvent('field_changed', link)).rejects.toThrow(/issue_event_link_kind/);
    await expect(insertEvent('commented', link)).rejects.toThrow(
      /issue_event_link_kind|issue_event_comment_kind/,
    );
  });

  it('refuses a link event on a third issue, and one naming no link at all', async () => {
    await unlinkAll();
    const link = await insertLink(a, b, 'relates');
    await expect(insertEvent('link_added', link, c)).rejects.toThrow(THIRD);
    await expect(insertEvent('link_added', await uuidv7(), a)).rejects.toThrow(THIRD);
  });

  it('lets the application role write a link and remove it through its named columns', async () => {
    await unlinkAll();
    const id = await insertLink(a, c, 'duplicates', { url: TEST_APP_URL });
    // The time of a link is the database's clock, and a remove is stamped at update, never at insert.
    await expect(
      rows(
        sql`insert into issue_link (kind, from_issue_id, to_issue_id, created_by, created_at)
          values ('relates', ${b.id}::uuid, ${c.id}::uuid, ${f.anna.userId}::uuid, now())`,
        TEST_APP_URL,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      insertLink(b, c, 'relates', { removedAt: true, removedBy: f.anna.userId, url: TEST_APP_URL }),
    ).rejects.toThrow(/permission denied/);
    await remove(id, TEST_APP_URL);
    await rows(
      sql`insert into issue_event (issue_id, project_id, actor_id, actor_kind, via, request_id, kind, link_id)
        values (${a.id}::uuid, ${f.fleet.id}::uuid, ${f.anna.userId}::uuid, 'user', 'web', uuidv7(), 'link_removed', ${id}::uuid)`,
      TEST_APP_URL,
    );
    expect(
      await one(
        sql<{
          live: boolean;
          by: string;
        }>`select removed_at is null as live, removed_by as by from issue_link where id = ${id}::uuid`,
      ),
    ).toEqual({ live: false, by: f.piotr.userId });
  });

  it('lets the application role delete no link and change none of what it is', async () => {
    await unlinkAll();
    const id = await insertLink(a, b, 'blocks');
    await expect(rows(sql`delete from issue_link`, TEST_APP_URL)).rejects.toThrow(
      /permission denied/,
    );
    await expect(rows(sql`truncate issue_link`, TEST_APP_URL)).rejects.toThrow(/permission denied/);
    for (const change of [
      sql`kind = 'relates'`,
      sql`from_issue_id = ${c.id}::uuid`,
      sql`to_issue_id = ${c.id}::uuid`,
      sql`created_by = ${f.piotr.userId}::uuid`,
      sql`created_at = now()`,
    ])
      await expect(
        rows(sql`update issue_link set ${change} where id = ${id}::uuid`, TEST_APP_URL),
      ).rejects.toThrow(/permission denied/);
  });

  it('still lets the application role neither change nor delete history', async () => {
    await unlinkAll();
    const link = await insertLink(a, b, 'blocks');
    await insertEvent('link_added', link, a);
    await expect(
      rows(sql`update issue_event set link_id = null where link_id = ${link}::uuid`, TEST_APP_URL),
    ).rejects.toThrow(/permission denied/);
    await expect(
      rows(sql`delete from issue_event where link_id = ${link}::uuid`, TEST_APP_URL),
    ).rejects.toThrow(/permission denied/);
  });
});
