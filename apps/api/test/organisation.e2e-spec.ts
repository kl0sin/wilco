import { organisationSchema, sprintListSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import request from 'supertest';
import { signInAs } from './support/auth.js';
import { auditRows, one, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

describe('organisation settings', () => {
  let f: Fleet;
  let jan: Person; // organisation Admin
  const as = (who: Person) => client(f.app, who);
  const read = async (who: Person) =>
    organisationSchema.parse((await as(who).get('/organisation').expect(200)).body);
  const stored = () =>
    one(
      sql<{
        name: string;
        settings: unknown;
        version: number;
      }>`select name, settings, version from organisation`,
    );

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await rows(
      sql`update role_binding set role = 'Admin' where principal_id = ${jan.userId} and scope_type = 'organisation'`,
    );
  });
  afterAll(() => f.app.close());

  it('lets every role read the name and the zone in use, UTC until one is set', async () => {
    for (const who of [f.anna, jan, f.piotr])
      expect(await read(who)).toEqual({ name: 'wilco', timeZone: 'UTC', version: 1 });
  });

  it('answers 401 without a session, to a read and to a change', async () => {
    const server = f.app.getHttpServer();
    for (const answer of [
      await request(server).get('/api/v1/organisation'),
      await request(server).patch('/api/v1/organisation').send({ version: 1, name: 'Dispatch' }),
    ])
      expect([answer.status, answer.body.code]).toEqual([401, 'unauthenticated']);
    expect(await stored()).toEqual({ name: 'wilco', settings: {}, version: 1 });
  });

  it('refuses an Admin and a Member with 403, records it, and changes nothing', async () => {
    const before = (await auditRows()).length;
    const org = await one(sql<{ id: string }>`select id from organisation`);
    await as(jan).patch('/organisation', { version: 1, name: 'Dispatch' }).expect(403);
    await as(f.piotr).patch('/organisation', { version: 1, timeZone: 'Europe/Warsaw' }).expect(403);
    expect(
      (await auditRows())
        .slice(before)
        .map((e) => [e.action, e.outcome, e.actor_id, e.target_type, e.target_id, e.details]),
    ).toEqual([
      ['organisation_updated', 'denied', jan.userId, 'organisation', org.id, {}],
      ['organisation_updated', 'denied', f.piotr.userId, 'organisation', org.id, {}],
    ]);
    expect(await stored()).toEqual({ name: 'wilco', settings: {}, version: 1 });
  });

  it('lets an Owner change the name and the zone, records which parts changed and no value', async () => {
    const changed = organisationSchema.parse(
      (
        await as(f.anna)
          .patch('/organisation', { version: 1, name: ' Depot floor ', timeZone: 'europe/warsaw' })
          .expect(200)
      ).body,
    );
    expect(changed).toEqual({ name: 'Depot floor', timeZone: 'Europe/Warsaw', version: 2 });
    expect(await read(f.piotr)).toEqual(changed);
    expect(
      (await auditRows('organisation_updated'))
        .filter((e) => e.outcome === 'success')
        .map((e) => [e.actor_id, e.target_type, e.details]),
    ).toEqual([[f.anna.userId, 'organisation', { fields: ['name', 'timeZone'] }]]);
  });

  it('keeps settings it does not change, and writes nothing for the same values again', async () => {
    await rows(sql`update organisation set settings = settings || '{"weekStart":"monday"}'::jsonb`);
    const before = (await auditRows()).length;
    const same = await as(f.anna)
      .patch('/organisation', { version: 2, name: 'Depot floor', timeZone: 'Europe/Warsaw' })
      .expect(200);
    expect(organisationSchema.parse(same.body).version).toBe(2);
    expect((await auditRows()).length).toBe(before);
    await as(f.anna).patch('/organisation', { version: 2, name: 'Dispatch' }).expect(200);
    expect(await stored()).toEqual({
      name: 'Dispatch',
      settings: { timeZone: 'Europe/Warsaw', weekStart: 'monday' },
      version: 3,
    });
  });

  it('refuses a change based on an old version and says which one is current', async () => {
    const { body } = await as(f.anna)
      .patch('/organisation', { version: 2, name: 'Fleet' })
      .expect(409);
    expect(body).toMatchObject({ code: 'version_conflict', version: 3 });
    expect((await stored()).name).toBe('Dispatch');
  });

  it('refuses a name or a zone that does not fit, and a zone PostgreSQL does not know', async () => {
    const fields = async (body: object) =>
      (await as(f.anna).patch('/organisation', body).expect(422)).body.fields;
    expect(await fields({ version: 3, name: '   ' })).toEqual({ name: 'too_small' });
    expect(await fields({ version: 3, name: 'x'.repeat(101) })).toEqual({ name: 'too_big' });
    expect(await fields({ version: 3, timeZone: 'Mars/Olympus' })).toEqual({ timeZone: 'custom' });
    expect(await fields({ version: 3, settings: {} })).toEqual({ settings: 'unrecognized_keys' });
    // The runtime takes an offset as a zone; PostgreSQL's list of zones, which reads the days, has none.
    expect(await fields({ version: 3, timeZone: '+01:00' })).toEqual({
      timeZone: 'invalid_value',
    });
    expect(await stored()).toMatchObject({ settings: { timeZone: 'Europe/Warsaw' }, version: 3 });
  });

  it("counts a sprint's today in the zone set here", async () => {
    let version = 3;
    // 26 hours apart, so at every hour at least one of them differs from UTC's date.
    for (const zone of ['Etc/GMT-14', 'Etc/GMT+12']) {
      const changed = organisationSchema.parse(
        (await as(f.anna).patch('/organisation', { version, timeZone: zone }).expect(200)).body,
      );
      version = changed.version;
      expect(changed.timeZone).toBe(zone);
      const expected = await one(
        sql<{ day: string }>`select (now() at time zone ${zone})::date::text as day`,
      );
      const sprints = sprintListSchema.parse(
        (await as(f.piotr).get('/projects/FLT/sprints').expect(200)).body,
      );
      expect(sprints.today).toBe(expected.day);
    }
  });
});
