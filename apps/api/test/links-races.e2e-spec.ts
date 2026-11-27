import { issueLinkSchema } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type request from 'supertest';
import { connect, rows, TEST_MIGRATION_URL, untilWaiting } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { LinkService } from '../src/issues/link.service.js';
import { seedIssue, seedLink, sessionAccess } from './support/links.js';

// Commands that meet: never a 500, never two live links on a pair (links plan, task 1.7, "Races and repeats"; design "The order of checks").
describe('link races and repeats', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const issue = (key: string, title: string) => seedIssue(key, title, f.anna.userId);
  const liveBetween = (a: string, b: string) =>
    rows(
      sql<{
        id: string;
      }>`select id from issue_link where removed_at is null and least(from_issue_id, to_issue_id) = least(${a}::uuid, ${b}::uuid) and greatest(from_issue_id, to_issue_id) = greatest(${a}::uuid, ${b}::uuid)`,
    );

  // Holds the project row of `key` FOR UPDATE, as a settings command does, until every request waits on it; then lets them all run at once.
  async function released(key: string, requests: request.Test[]): Promise<request.Response[]> {
    const db = connect(TEST_MIGRATION_URL) as Kysely<unknown>;
    const trx = await db.startTransaction().execute();
    try {
      await sql`select id from project where key = ${key} for update`.execute(trx);
      const answers = Promise.all(requests.map((r) => Promise.resolve(r)));
      await untilWaiting(requests.length);
      await trx.commit().execute();
      return await answers;
    } finally {
      await db.destroy();
    }
  }

  beforeAll(async () => {
    f = await startFleet();
    await as(f.anna)
      .post('/projects', { key: 'DSP', name: 'Dispatch', template: 'simple' })
      .expect(201);
  });
  afterAll(() => f?.app.close());

  it.each(['relates', 'blocks'] as const)(
    'makes one link of two identical %s links at once: one 201, one 200 with the same link',
    async (wording) => {
      const [a, b] = [
        await issue('DSP', `Route sheet prints twice (${wording})`),
        await issue('DSP', `Printer driver (${wording})`),
      ];
      const answers = await released('DSP', [
        as(f.anna).post(`/issues/${a.key}/links`, { as: wording, other: b.key }),
        as(f.anna).post(`/issues/${a.key}/links`, { as: wording, other: b.key }),
      ]);
      expect(answers.map((r) => r.status).sort((x, y) => x - y)).toEqual([200, 201]);
      const [one, other] = answers.map((r) => issueLinkSchema.parse(r.body));
      expect(one).toEqual(other);
      expect(await liveBetween(a.id, b.id)).toEqual([{ id: one!.id }]);
      expect(
        await rows(sql`select 1 from issue_event where link_id = ${one!.id}::uuid`),
      ).toHaveLength(2);
    },
  );

  it('answers opposite blocks links at once one 201 and one 409, as one after the other would', async () => {
    const [a, b] = [await issue('DSP', 'Loading bay rota'), await issue('DSP', 'Bay door repair')];
    const answers = await released('DSP', [
      as(f.anna).post(`/issues/${a.key}/links`, { as: 'blocks', other: b.key }),
      as(f.anna).post(`/issues/${b.key}/links`, { as: 'blocks', other: a.key }),
    ]);
    expect(answers.map((r) => r.status).sort((x, y) => x - y)).toEqual([201, 409]);
    expect(answers.find((r) => r.status === 409)?.body.code).toBe('already_linked');
    expect(await liveBetween(a.id, b.id)).toHaveLength(1);
  });

  it('makes a link anew when a remove of the pair commits while the link waits for its row', async () => {
    const [a, b] = [
      await issue('DSP', 'Cold store door alarm'),
      await issue('DSP', 'Door sensor battery'),
    ];
    const old = await seedLink(a.id, b.id, 'relates', f.anna.userId);
    // A remove in flight, played by hand: it holds the link row as a remove does, stamps it, then commits.
    const db = connect(TEST_MIGRATION_URL) as Kysely<unknown>;
    const trx = await db.startTransaction().execute();
    try {
      await sql`select id from issue_link where id = ${old}::uuid for no key update`.execute(trx);
      const answer = Promise.resolve(
        as(f.anna).post(`/issues/${a.key}/links`, { as: 'relates', other: b.key }),
      );
      await untilWaiting(1);
      await sql`update issue_link set removed_at = now(), removed_by = ${f.anna.userId}::uuid where id = ${old}::uuid`.execute(
        trx,
      );
      await trx.commit().execute();
      const made = await answer;
      expect(made.status).toBe(201);
      expect(made.body.id).not.toBe(old);
      expect(await liveBetween(a.id, b.id)).toEqual([{ id: made.body.id }]);
    } finally {
      await db.destroy();
    }
  });

  it('settles a link and a remove of the same pair sent at once without a 500 or two live links', async () => {
    const [a, b] = [await issue('DSP', 'Van check sheet'), await issue('DSP', 'Van tyre order')];
    const old = await seedLink(a.id, b.id, 'relates', f.anna.userId);
    const [linked, removed] = await released('DSP', [
      as(f.anna).post(`/issues/${a.key}/links`, { as: 'relates', other: b.key }),
      as(f.anna).delete(`/issues/${b.key}/links/${old}`),
    ]);
    expect(removed?.status).toBe(204);
    const live = await liveBetween(a.id, b.id);
    if (linked?.status === 201) {
      // The remove went first: the link was made anew.
      expect(live).toEqual([{ id: linked.body.id }]);
      expect(linked.body.id).not.toBe(old);
    } else {
      // The link went first and found the old one live, then the remove took it.
      expect(linked?.status).toBe(200);
      expect(linked?.body.id).toBe(old);
      expect(live).toEqual([]);
    }
  });

  it('removes a pair once when two removes by pair run at once: one removed, one not, no deadlock', async () => {
    const [a, b] = [
      await issue('DSP', 'Depot keys handover'),
      await issue('DSP', 'Depot key cabinet'),
    ];
    const linked = await seedLink(a.id, b.id, 'duplicates', f.anna.userId);
    const service = f.app.get(LinkService);
    const db = connect(TEST_MIGRATION_URL) as Kysely<unknown>;
    const trx = await db.startTransaction().execute();
    try {
      await sql`select id from project where key = 'DSP' for update`.execute(trx);
      const answers = Promise.all([
        service.removeBetween(await sessionAccess(f.anna.userId), a.key, b.key),
        service.removeBetween(await sessionAccess(f.anna.userId), b.key, a.key),
      ]);
      await untilWaiting(2);
      await trx.commit().execute();
      const removed = (await answers).map((answer) => String(answer.removed)).sort();
      expect(removed).toEqual(['false', 'true']);
    } finally {
      await db.destroy();
    }
    expect(
      await rows(
        sql`select 1 from issue_event where link_id = ${linked}::uuid and kind = 'link_removed'`,
      ),
    ).toHaveLength(2);
  });

  it('answers a remove of a removed id 204 when the pair is unlinked, and 409 link_replaced with the live link when it was linked again', async () => {
    const [a, b] = [await issue('DSP', 'Tyre check log'), await issue('DSP', 'Tyre supplier call')];
    const old = await seedLink(a.id, b.id, 'blocks', f.anna.userId, { removedBy: f.anna.userId });
    await as(f.anna).delete(`/issues/${a.key}/links/${old}`).expect(204);
    const again = issueLinkSchema.parse(
      (
        await as(f.anna)
          .post(`/issues/${b.key}/links`, { as: 'blocked_by', other: a.key })
          .expect(201)
      ).body,
    );
    // The live link as GET /links draws it from the request's issue.
    const fromA = (await as(f.anna).get(`/issues/${a.key}/links`).expect(200)).body.items[0];
    expect(fromA).toMatchObject({ id: again.id, as: 'blocks' });
    await as(f.anna).delete(`/issues/${a.key}/links/${old}`).expect(409, {
      statusCode: 409,
      code: 'link_replaced',
      message: 'These issues were linked again meanwhile.',
      link: fromA,
    });
  });
});
