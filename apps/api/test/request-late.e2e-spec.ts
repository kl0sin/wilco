import { issueSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { LateWatch } from '../src/service/late-watch.js';
import { type Desk, startDesk } from './support/customers.js';
import { one, rows } from './support/db.js';
import { forYou, rowOf } from './support/for-you.js';
import { client } from './support/http.js';

// Late requests (Customer Service design, "Late"): one entry per target ever, by nobody, in For you for the assignee and the project's watchers only, never in the history.
describe('late requests', () => {
  let d: Desk;
  let watch: LateWatch;
  const later = () => new Date(Date.now() + 2 * 3600_000);
  const raise = async (title: string) => {
    const sent = await d.raise(d.lena, title);
    return one(
      sql<{
        key: string;
        id: string;
      }>`select p.key || '-' || i.number as key, i.id from service_request r join issue i on i.id = r.issue_id join project p on p.id = i.project_id
        where r.company_id = ${d.northwind}::uuid and r.number = ${sent.number}`,
    );
  };
  const numberOf = async (key: string) =>
    (
      await one(
        sql<{
          number: number;
        }>`select r.number from service_request r join issue i on i.id = r.issue_id join project p on p.id = i.project_id
          where p.key || '-' || i.number = ${key}`,
      )
    ).number;
  const lateRows = (id: string) =>
    rows(
      sql<{
        target: string;
        actor_id: string | null;
        via: string;
      }>`select meta ->> 'target' as target, actor_id, via from issue_event where issue_id = ${id}::uuid and kind = 'request_late'`,
    );

  beforeAll(async () => {
    d = await startDesk();
    watch = d.app.get(LateWatch);
    await client(d.app, d.anna)
      .patch('/projects/DSP/service', {
        version: (await d.service('DSP')).version,
        targets: { firstReplyMinutes: 60, solveMinutes: null, workingHours: null, timeZone: null },
      })
      .expect(200);
  });
  afterAll(() => d?.app.close());

  it('writes one late entry past the reply due time and tells the assignee and the watchers only', async () => {
    const { key, id } = await raise('Gate 3 scanner offline');
    const { version } = issueSchema.parse((await client(d.app, d.anna).get(`/issues/${key}`)).body);
    await client(d.app, d.anna)
      .patch(`/issues/${key}`, { version, assigneeId: d.anna.userId })
      .expect(200);
    expect(await watch.run()).toBe(0);
    expect(await watch.run(later())).toBe(1);
    expect(await lateRows(id)).toEqual([{ target: 'reply', actor_id: null, via: 'automation' }]);
    expect(await watch.run(later())).toBe(0);
    for (const who of [d.piotr, d.anna]) {
      const row = rowOf(await forYou(d.app, who), key);
      expect(row?.part).toBe('needs');
      expect(row?.item.issue.customer).toBe('Northwind');
      expect(row?.item.acts.find((act) => act.kind === 'late')).toMatchObject({
        actor: null,
        target: 'reply',
      });
    }
    expect(rowOf(await forYou(d.app, d.jan), key)).toBeNull();
    const history = (await client(d.app, d.anna).get(`/issues/${key}/history`).expect(200))
      .body as { items: { changes: { kind: string }[] }[] };
    expect(JSON.stringify(history)).not.toContain('request_late');
  });

  it("tells a customer's acts as the portal's: raised and wrote, never a colleague's", async () => {
    const { key } = await raise('Labels print blank');
    await d
      .portal(d.marek)
      .post('/requests/' + (await numberOf(key)) + '/replies', { text: 'Same here.' })
      .expect(201);
    const acts = rowOf(await forYou(d.app, d.piotr), key)?.item.acts ?? [];
    expect(acts.map((act) => [act.kind, act.actor?.name, act.viaPortal ?? false])).toEqual([
      ['created', 'Lena P.', true],
      ['commented', 'Marek D.', true],
    ]);
    await client(d.app, d.anna)
      .post(`/issues/${key}/comments`, { body: 'Looking.', visibility: 'public' })
      .expect(201);
    const after = rowOf(await forYou(d.app, d.piotr), key)?.item.acts.at(-1);
    expect(after).toMatchObject({ kind: 'commented', actor: { name: 'Anna K.' } });
    expect(after).not.toHaveProperty('viaPortal');
  });

  it('writes one entry when two passes run together, and none for a request answered in time', async () => {
    const together = await raise('Dock door 4 stuck');
    const counts = await Promise.all([watch.run(later()), watch.run(later())]);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(1);
    expect(await lateRows(together.id)).toHaveLength(1);
    const answered = await raise('Labels blank');
    await client(d.app, d.anna)
      .post(`/issues/${answered.key}/comments`, { body: 'Fixed.', visibility: 'public' })
      .expect(201);
    expect(await watch.run(later())).toBe(0);
    expect(await lateRows(answered.id)).toEqual([]);
  });

  it('writes none for a company that lost access, and one once it has it again', async () => {
    const lost = await raise('Scale reads zero');
    await client(d.app, d.anna)
      .delete(`/projects/DSP/service/companies/${d.northwind}`)
      .expect(200);
    expect(await watch.run(later())).toBe(0);
    expect(await lateRows(lost.id)).toEqual([]);
    await client(d.app, d.anna).put(`/projects/DSP/service/companies/${d.northwind}`).expect(200);
    expect(await watch.run(later())).toBe(1);
    expect(await lateRows(lost.id)).toHaveLength(1);
  });

  it('writes none for a project that switched Customer Service off', async () => {
    const off = await raise('Printer jams');
    await client(d.app, d.anna)
      .post('/projects/DSP/service/off', { version: (await d.service('DSP')).version })
      .expect(200);
    expect(await watch.run(later())).toBe(0);
    expect(await lateRows(off.id)).toEqual([]);
  });
});
