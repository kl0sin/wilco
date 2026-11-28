import { type Kysely, sql } from 'kysely';
import type request from 'supertest';
import { LinkService } from '../src/issues/link.service.js';
import { connect, rows, TEST_MIGRATION_URL, untilWaiting } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { deliveryIssue, putIdea, startBoard, startDelivery } from './support/ideas.js';

// Attaches that meet (Ideas design, "The delivers link", rules 2 and 3; plan task 1.5): the lock on the work's row orders them, so no order of requests ties one piece of work to two live ideas, and nothing answers 500.
describe('delivers races', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const liveDelivers = (issueId: string) =>
    rows(
      sql<{
        to_issue_id: string;
      }>`select to_issue_id from issue_link where kind = 'delivers' and removed_at is null and from_issue_id = ${issueId}::uuid`,
    );

  // Holds Dispatch's project row as a settings command does until every request waits on it, then lets them run at once.
  async function released(requests: request.Test[]): Promise<request.Response[]> {
    const db = connect(TEST_MIGRATION_URL) as Kysely<unknown>;
    const trx = await db.startTransaction().execute();
    try {
      await sql`select id from project where key = 'DSP' for update`.execute(trx);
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
    await startBoard(f);
    await startDelivery(f, 'DSP', 'Dispatch');
  });
  afterAll(() => f?.app.close());
  afterEach(() => vi.restoreAllMocks());

  it('attaches one epic to one of two ideas sent at once: one 201, one 409 delivers_another naming the other', async () => {
    const [a, b] = [
      await putIdea(f, 'Customers see a live arrival window'),
      await putIdea(f, 'Drivers get the next stop by voice'),
    ];
    const epic = await deliveryIssue(f, 'DSP', 'Next stop service', { epic: true });
    const answers = await released([
      as(f.anna).post(`/issues/${epic.key}/links`, { as: 'delivers', other: a.key }),
      as(f.anna).post(`/issues/${b.key}/links`, { as: 'delivered_by', other: epic.key }),
    ]);
    expect(answers.map((r) => r.status).sort((x, y) => x - y)).toEqual([201, 409]);
    const live = await liveDelivers(epic.id);
    expect(live).toHaveLength(1);
    const won = live[0]?.to_issue_id === a.id ? a : b;
    expect(answers.find((r) => r.status === 409)?.body).toEqual({
      statusCode: 409,
      code: 'delivers_another',
      message: 'This work already delivers another idea.',
      idea: { key: won.key, title: won.title },
    });
  });

  it('answers the same attach sent twice at once one 201 and one 200 with the same link', async () => {
    const idea = await putIdea(f, 'Shift handover in the app');
    const task = await deliveryIssue(f, 'DSP', 'Handover note on the last stop');
    const answers = await released([
      as(f.anna).post(`/issues/${task.key}/links`, { as: 'delivers', other: idea.key }),
      as(f.anna).post(`/issues/${idea.key}/links`, { as: 'delivered_by', other: task.key }),
    ]);
    expect(answers.map((r) => r.status).sort((x, y) => x - y)).toEqual([200, 201]);
    expect(new Set(answers.map((r) => r.body.id)).size).toBe(1);
    expect(await liveDelivers(task.id)).toEqual([{ to_issue_id: idea.id }]);
  });

  it('refuses an issue whose epic is being attached to another idea: it waits for the epic’s attach and answers epic_delivers', async () => {
    const [ofEpic, ofChild] = [
      await putIdea(f, 'Depot floor knows every pallet’s place'),
      await putIdea(f, 'Forklift drivers see their next pallet'),
    ];
    const epic = await deliveryIssue(f, 'DSP', 'Pallet places', { epic: true });
    const child = await deliveryIssue(f, 'DSP', 'Scan the bay label', { parent: epic.id });
    // The epic's attach, held after its insert (its transaction open, the epic's row locked) until the child's attach waits.
    let childAnswer: Promise<request.Response> | undefined;
    const spy = vi.spyOn(LinkService.prototype, 'drawLink');
    spy.mockImplementationOnce(async function (
      this: LinkService,
      ...args: Parameters<LinkService['drawLink']>
    ) {
      childAnswer = Promise.resolve(
        as(f.anna).post(`/issues/${child.key}/links`, { as: 'delivers', other: ofChild.key }),
      );
      await untilWaiting(1);
      return spy.apply(this, args);
    });
    await as(f.anna)
      .post(`/issues/${epic.key}/links`, { as: 'delivers', other: ofEpic.key })
      .expect(201);
    const answer = await childAnswer;
    expect([answer?.status, answer?.body]).toEqual([
      422,
      {
        statusCode: 422,
        code: 'validation_failed',
        message: 'Some fields are not valid.',
        fields: { other: 'epic_delivers' },
        idea: { key: ofEpic.key, title: ofEpic.title },
      },
    ]);
    expect(await liveDelivers(child.id)).toEqual([]);
  });
});
