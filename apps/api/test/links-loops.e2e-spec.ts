import { type Kysely, sql } from 'kysely';
import type { DB } from '../src/db/db.types.js';
import { LinkService } from '../src/issues/link.service.js';
import { connect, one, rows, TEST_MIGRATION_URL, untilWaiting } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { bulkRank, seedIssue, seedLink, setDeleted } from './support/links.js';

// No loop of "blocks" through issues the caller can see, and the walk that checks it is bounded (links plan, task 1.7, "Loops"; design "Loops and blocking"). Piotr reads Dispatch (DSP) and not Harbour (HRB).
describe('loops of blockers', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const issue = (key: string, title: string) => seedIssue(key, title, f.anna.userId);
  const chain = async (...issues: { id: string }[]) => {
    for (let n = 0; n + 1 < issues.length; n++)
      await seedLink(issues[n]!.id, issues[n + 1]!.id, 'blocks', f.anna.userId);
  };
  // "x blocks y", sent from x's page.
  const blocks = (x: { key: string }, y: { key: string }, who: Person = f.anna) =>
    as(who).post(`/issues/${x.key}/links`, { as: 'blocks', other: y.key });
  const loop = (path: string[]) => ({
    statusCode: 422,
    code: 'link_loop',
    message: 'This link would make a loop of blockers.',
    path,
  });
  const UNCHECKED = {
    statusCode: 422,
    code: 'link_loop_unchecked',
    message: 'This chain of blockers is too long to check; the link was not made.',
  };
  const liveBetween = (a: string, b: string) =>
    rows(
      sql`select 1 from issue_link where removed_at is null and least(from_issue_id, to_issue_id) = least(${a}::uuid, ${b}::uuid) and greatest(from_issue_id, to_issue_id) = greatest(${a}::uuid, ${b}::uuid)`,
    );
  const times: string[] = [];
  const timed = async <T>(name: string, work: () => PromiseLike<T>): Promise<T> => {
    const start = performance.now();
    const result = await work();
    const ms = performance.now() - start;
    times.push(`${name}: ${ms.toFixed(1)} ms`);
    expect(ms, name).toBeLessThan(1000);
    return result;
  };

  beforeAll(async () => {
    f = await startFleet();
    for (const [key, name, visibility] of [
      ['DSP', 'Dispatch', 'organisation'],
      ['HRB', 'Harbour', 'private'],
      ['LAT', 'Lattice', 'organisation'],
      ['CHN', 'Chain', 'organisation'],
    ])
      await as(f.anna).post('/projects', { key, name, template: 'simple', visibility }).expect(201);
  });
  afterAll(async () => {
    if (process.env.LINKS_COST === '1') process.stdout.write(`\n${times.join('\n')}\n`);
    await f?.app.close();
  });

  it('answers the direct loop as already linked', async () => {
    const [a, b] = [await issue('DSP', 'Loading bay rota'), await issue('DSP', 'Bay door repair')];
    await blocks(a, b).expect(201);
    await blocks(b, a)
      .expect(409)
      .expect((r) => expect(r.body).toMatchObject({ code: 'already_linked', as: 'blocked_by' }));
  });

  it('refuses a chain of three with its path, from the blocked end to the blocker, from either page', async () => {
    const [a, b, c] = [
      await issue('DSP', 'Route sheet prints twice'),
      await issue('DSP', 'Printer driver update'),
      await issue('DSP', 'Printer vendor visit'),
    ];
    await chain(a, b, c);
    await blocks(c, a).expect(422, loop([a.key, b.key, c.key]));
    await as(f.anna)
      .post(`/issues/${a.key}/links`, { as: 'blocked_by', other: c.key })
      .expect(422, loop([a.key, b.key, c.key]));
    expect(await liveBetween(a.id, c.id)).toEqual([]);
  });

  it('refuses a chain of six closed by its last link, naming all six', async () => {
    const six = [];
    for (let n = 1; n <= 6; n++) six.push(await issue('DSP', `Depot step ${n}`));
    await chain(...six);
    await blocks(six[5]!, six[0]!).expect(422, loop(six.map((i) => i.key)));
  });

  it('names the shorter of two visible routes', async () => {
    const [y, p, q, r, x] = [
      await issue('DSP', 'Cold store door alarm'),
      await issue('DSP', 'Door sensor battery'),
      await issue('DSP', 'Alarm panel firmware'),
      await issue('DSP', 'Alarm vendor call'),
      await issue('DSP', 'Cold store audit'),
    ];
    await chain(y, q, r, x);
    await chain(y, p, x);
    await blocks(x, y).expect(422, loop([y.key, p.key, x.key]));
  });

  it('names the longer visible route when the shorter one runs through an issue the caller cannot see, and holds no hidden key', async () => {
    const [y, p, q, x] = [
      await issue('DSP', 'Van check sheet'),
      await issue('DSP', 'Van tyre order'),
      await issue('DSP', 'Tyre supplier call'),
      await issue('DSP', 'Van inspection'),
    ];
    const h = await issue('HRB', 'Berth plan for the night shift');
    await chain(y, h, x);
    await chain(y, p, q, x);
    const answer = await blocks(x, y, f.piotr).expect(422, loop([y.key, p.key, q.key, x.key]));
    expect(answer.text).not.toContain(h.key);
    // Anna sees the shorter one.
    await blocks(x, y).expect(422, loop([y.key, h.key, x.key]));
  });

  it('accepts a link whose only loop runs through an issue the caller cannot see, or through a deleted one', async () => {
    const [y, x] = [
      await issue('DSP', 'Shift summary email'),
      await issue('DSP', 'Shift rota export'),
    ];
    const h = await issue('HRB', 'Crane schedule for the morning');
    await chain(y, h, x);
    await blocks(x, y, f.piotr).expect(201);
    const [y2, d, x2] = [
      await issue('DSP', 'Pallet labels print blank'),
      await issue('DSP', 'Old pallet label form'),
      await issue('DSP', 'Label printer out of ribbon'),
    ];
    await chain(y2, d, x2);
    await setDeleted(d.id, f.anna.userId);
    await blocks(x2, y2).expect(201);
  });

  it('accepts a redundant link that closes no loop', async () => {
    const [a, b, c] = [
      await issue('DSP', 'Night shift handover sheet'),
      await issue('DSP', 'Handover notes by depot'),
      await issue('DSP', 'Handover sign-off'),
    ];
    await chain(a, b, c);
    await blocks(a, c).expect(201);
  });

  it('lets one of two links that close a loop together through, and refuses the other', async () => {
    const [a, b, c] = [
      await issue('DSP', 'Yard gate log'),
      await issue('DSP', 'Gate barrier sensor'),
      await issue('DSP', 'Gate contractor visit'),
    ];
    await chain(a, b);
    // Both wait on the loop lock, held here, and then run one after the other.
    const db = connect(TEST_MIGRATION_URL) as Kysely<DB>;
    const trx = await db.startTransaction().execute();
    try {
      await sql`select pg_advisory_xact_lock(hashtextextended('wilco.issue_link.blocks', 0))`.execute(
        trx,
      );
      const answers = Promise.all([Promise.resolve(blocks(b, c)), Promise.resolve(blocks(c, a))]);
      await untilWaiting(2);
      await trx.commit().execute();
      const statuses = (await answers).map((r) => r.status).sort((x, y) => x - y);
      expect(statuses).toEqual([201, 422]);
    } finally {
      await db.destroy();
    }
    expect((await liveBetween(b.id, c.id)).length + (await liveBetween(c.id, a.id)).length).toBe(1);
  });

  it('walks a lattice of 25 layers once per issue: a link into it passes, one closing it is refused with one issue a layer', async () => {
    const layers: { id: string; key: string }[][] = [];
    for (let n = 1; n <= 25; n++)
      layers.push([await issue('LAT', `Layer ${n} left`), await issue('LAT', `Layer ${n} right`)]);
    await rows(sql`
      insert into issue_link (kind, from_issue_id, to_issue_id, created_by)
      select 'blocks', a.id, b.id, ${f.anna.userId}::uuid
      from unnest(${layers
        .slice(0, -1)
        .flat()
        .map((i) => i.id)}::uuid[]) with ordinality as a(id, n)
      join unnest(${layers
        .slice(1)
        .flat()
        .map((i) => i.id)}::uuid[]) with ordinality as b(id, m)
        on (b.m + 1) / 2 = (a.n + 1) / 2`);
    expect(
      (
        await one(
          sql<{
            n: number;
          }>`select count(*)::int as n from issue_link l join issue i on i.id = l.from_issue_id join project p on p.id = i.project_id where p.key = 'LAT'`,
        )
      ).n,
    ).toBe(96);
    const outside = await issue('LAT', 'Lattice planning');
    const top = layers[0]!;
    const bottom = layers[24]!;
    await timed('lattice, a link into it (49 issues reached)', () => blocks(outside, top[0]!)).then(
      (r) => expect(r.status).toBe(201),
    );
    const refused = await timed('lattice, a link closing it (25-key path)', () =>
      blocks(bottom[0]!, top[1]!),
    );
    expect(refused.status).toBe(422);
    expect(refused.body.code).toBe('link_loop');
    const path = refused.body.path as string[];
    expect(path).toHaveLength(25);
    expect(path[0]).toBe(top[1]!.key);
    expect(path[24]).toBe(bottom[0]!.key);
    path.forEach((key, n) => expect(layers[n]!.map((i) => i.key)).toContain(key));
  });

  it(
    'refuses past 10,000 reached issues without a path, never with a 500',
    { timeout: 60_000 },
    async () => {
      // A chain of 10,002 issues, CHN-1 blocking CHN-2 … : a link onto its head reaches all of them.
      await rows(sql`
        insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank)
        select p.id, g, t.id, s.id, 'Chain step ' || g, ${f.anna.userId}::uuid, ${bulkRank(sql.ref('g'))}
        from project p
        join issue_type t on t.project_id = p.id and t.position = 0
        join status s on s.project_id = p.id and s.position = 0
        cross join generate_series(1, 10002) g
        where p.key = 'CHN'`);
      await rows(sql`
        insert into issue_link (kind, from_issue_id, to_issue_id, created_by)
        select 'blocks', a.id, b.id, ${f.anna.userId}::uuid
        from issue a join issue b on b.project_id = a.project_id and b.number = a.number + 1
        where a.project_id = (select id from project where key = 'CHN')`);
      const outside = await issue('DSP', 'Chain owner');
      const start = performance.now();
      await blocks(outside, { key: 'CHN-1' }).expect(422, UNCHECKED);
      times.push(`a reach of 10,002 issues: ${(performance.now() - start).toFixed(1)} ms`);
      expect(
        await liveBetween(
          outside.id,
          (
            await one(
              sql<{
                id: string;
              }>`select id from issue where number = 1 and project_id = (select id from project where key = 'CHN')`,
            )
          ).id,
        ),
      ).toEqual([]);
    },
  );

  describe('a walk cancelled by its timeout (plan decision 11)', () => {
    const cancel = async (trx: Kysely<DB>) => {
      await sql`set local statement_timeout = '10ms'`.execute(trx);
      await sql`select pg_sleep(1)`.execute(trx);
    };
    afterEach(() => vi.restoreAllMocks());

    it('answers 422 link_loop_unchecked, with nothing written', async () => {
      const [a, b] = [
        await issue('DSP', 'Forklift charger trips'),
        await issue('DSP', 'Charger fuse order'),
      ];
      vi.spyOn(LinkService.prototype, 'reach').mockImplementation(async (trx) => {
        await cancel(trx);
        return [];
      });
      await blocks(a, b).expect(422, UNCHECKED);
      expect(await liveBetween(a.id, b.id)).toEqual([]);
      expect(
        await rows(sql`select 1 from issue_event where issue_id in (${a.id}::uuid, ${b.id}::uuid)`),
      ).toEqual([]);
    });

    it('answers 422 link_loop_unchecked when the loop’s path is cancelled, with nothing written', async () => {
      const [a, b, c] = [
        await issue('DSP', 'Dock leveller sticks'),
        await issue('DSP', 'Leveller hydraulics check'),
        await issue('DSP', 'Hydraulics contractor visit'),
      ];
      await chain(a, b, c);
      const events = () =>
        rows(sql`select 1 from issue_event where issue_id in (${a.id}::uuid, ${c.id}::uuid)`);
      const before = (await events()).length;
      vi.spyOn(LinkService.prototype, 'loopPath').mockImplementation(async (trx) => {
        await cancel(trx);
        return [];
      });
      await blocks(c, a).expect(422, UNCHECKED);
      expect(await liveBetween(a.id, c.id)).toEqual([]);
      expect(await events()).toHaveLength(before);
    });

    it('reads the answer outside the walk’s 2 s limit', async () => {
      const [a, b] = [
        await issue('DSP', 'Gate barrier sensor'),
        await issue('DSP', 'Barrier sensor spares'),
      ];
      // The real read runs after the check, called with its own `this`.
      // oxlint-disable-next-line typescript/unbound-method
      const draw = LinkService.prototype.drawLink;
      const limits: string[] = [];
      vi.spyOn(LinkService.prototype, 'drawLink').mockImplementation(async function (
        this: LinkService,
        trx,
        ...rest
      ) {
        limits.push(
          (await sql<{ statement_timeout: string }>`show statement_timeout`.execute(trx)).rows[0]!
            .statement_timeout,
        );
        return draw.call(this, trx, ...rest);
      });
      await blocks(a, b).expect(201);
      expect(limits).toHaveLength(1);
      expect(limits[0]).not.toBe('2s');
    });

    it('answers a cancellation after the walk with a 500, with nothing written', async () => {
      const [a, b] = [
        await issue('DSP', 'Bay lights on the night shift'),
        await issue('DSP', 'Bay light bulbs'),
      ];
      vi.spyOn(LinkService.prototype, 'drawLink').mockImplementation(async (trx) => {
        await cancel(trx);
        throw new Error('Not reached: the statement above is cancelled.');
      });
      await blocks(a, b).expect(500);
      expect(await liveBetween(a.id, b.id)).toEqual([]);
      expect(
        await rows(sql`select 1 from issue_event where issue_id in (${a.id}::uuid, ${b.id}::uuid)`),
      ).toEqual([]);
    });
  });
});
