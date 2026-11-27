import { customFieldListSchema, customFieldSchema, type CustomField } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { TEST_APP_URL, auditRows, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

describe('custom field definitions', () => {
  let f: Fleet;
  let jan: Person; // organisation Admin
  let customer: CustomField;
  const as = (who: Person) => client(f.app, who);
  const field = (body: unknown) => customFieldSchema.parse(body);
  const sentBack = (options: CustomField['options']) =>
    options.map((o) => ({ id: o.id, label: o.label, color: o.color, retired: o.retired }));

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await rows(
      sql`update role_binding set role = 'Admin' where principal_id = ${jan.userId} and scope_type = 'organisation'`,
    );
  });
  afterAll(() => f?.app.close());

  it('lets an Admin create a select field, with server-made option ids, and records its type only', async () => {
    customer = field(
      (
        await as(jan)
          .post('/fields', {
            name: ' Customer ',
            type: 'select',
            options: [
              { label: 'Northwind', color: 'st-review' },
              { label: 'Contoso Ltd', color: 'st-inqa' },
            ],
          })
          .expect(201)
      ).body,
    );
    expect(customer).toMatchObject({
      name: 'Customer',
      type: 'select',
      version: 1,
      retiredAt: null,
    });
    expect(customer.options.map((o) => [o.label, o.retired])).toEqual([
      ['Northwind', false],
      ['Contoso Ltd', false],
    ]);
    expect(
      (await auditRows('custom_field_created')).map((e) => [e.target_type, e.target_id, e.details]),
    ).toEqual([['custom_field', customer.id, { type: 'select' }]]);
  });

  it('refuses a Member with 403 and records it, and lets every role list', async () => {
    const before = (await auditRows()).length;
    await as(f.piotr).post('/fields', { name: 'Due', type: 'date' }).expect(403);
    await as(f.piotr).patch(`/fields/${customer.id}`, { version: 1, name: 'Client' }).expect(403);
    // An id that names no field: the same 403, recorded without a target that names nothing.
    const invented = '019aa0c0-0000-7000-8000-0000000000ee';
    await as(f.piotr).patch(`/fields/${invented}`, { version: 1, name: 'Client' }).expect(403);
    await as(f.piotr).post(`/fields/${invented}/retire`, { version: 1 }).expect(403);
    expect(
      (await auditRows()).slice(before).map((e) => [e.action, e.outcome, e.target_id]),
    ).toEqual([
      ['custom_field_created', 'denied', null],
      ['custom_field_changed', 'denied', customer.id],
      ['custom_field_changed', 'denied', null],
      ['custom_field_retired', 'denied', null],
    ]);
    expect(
      customFieldListSchema
        .parse((await as(f.piotr).get('/fields').expect(200)).body)
        .map((x) => x.name),
    ).toEqual(['Customer']);
  });

  it('refuses a name another active field has, in any case, and options on a field without them', async () => {
    expect(
      (await as(jan).post('/fields', { name: 'customer', type: 'text' }).expect(422)).body.fields,
    ).toEqual({ name: 'taken' });
    expect(
      (
        await as(jan)
          .post('/fields', {
            name: 'Due',
            type: 'date',
            options: [{ label: 'x', color: 'st-todo' }],
          })
          .expect(422)
      ).body.fields,
    ).toEqual({ options: 'invalid_value' });
    expect(
      (
        await as(jan)
          .post('/fields', {
            name: 'Tier',
            type: 'select',
            options: [
              { label: 'Gold', color: 'st-done' },
              { label: 'GOLD', color: 'st-todo' },
            ],
          })
          .expect(422)
      ).body.fields,
    ).toEqual({ options: 'taken' });
    // Labels compare as names do, by PostgreSQL's lower(): JavaScript would lower the final Σ to ς.
    expect(
      (
        await as(jan)
          .post('/fields', {
            name: 'Tier',
            type: 'select',
            options: [
              { label: 'ΑΣ', color: 'st-done' },
              { label: 'ασ', color: 'st-todo' },
            ],
          })
          .expect(422)
      ).body.fields,
    ).toEqual({ options: 'taken' });
  });

  it('renames a field to its own name in another case, as the database compares names', async () => {
    let greek = field(
      (await as(jan).post('/fields', { name: 'ΑΣ', type: 'text' }).expect(201)).body,
    );
    greek = field(
      (await as(jan).patch(`/fields/${greek.id}`, { version: 1, name: 'ασ' }).expect(200)).body,
    );
    expect([greek.name, greek.version]).toEqual(['ασ', 2]);
    // Options only on the two select types, on a change as on a create.
    expect(
      (
        await as(jan)
          .patch(`/fields/${greek.id}`, {
            version: 2,
            options: [{ label: 'x', color: 'st-todo', retired: false }],
          })
          .expect(422)
      ).body.fields,
    ).toEqual({ options: 'invalid_value' });
    await as(jan).post(`/fields/${greek.id}/retire`, { version: 2 }).expect(200);
  });

  it('renames options in place, adds one, retires one, and keeps every id', async () => {
    const [northwind, contoso] = customer.options;
    customer = field(
      (
        await as(jan)
          .patch(`/fields/${customer.id}`, {
            version: 1,
            options: [
              { id: contoso?.id, label: 'Contoso', color: 'st-inqa', retired: false },
              { id: northwind?.id, label: 'Northwind', color: 'st-review', retired: true },
              { label: 'Tailspin', color: 'st-done', retired: false },
            ],
          })
          .expect(200)
      ).body,
    );
    expect(customer.options.map((o) => [o.label, o.retired])).toEqual([
      ['Contoso', false],
      ['Northwind', true],
      ['Tailspin', false],
    ]);
    expect(customer.options.slice(0, 2).map((o) => o.id)).toEqual([contoso?.id, northwind?.id]);
    expect(customer.version).toBe(2);
    expect((await auditRows('custom_field_changed')).at(-1)?.details).toEqual({
      fields: ['options'],
      optionIds: [northwind?.id, customer.options[2]?.id],
    });
  });

  it('never deletes an option, and refuses two active options with one label', async () => {
    const keep = sentBack(customer.options.slice(1));
    expect(
      (await as(jan).patch(`/fields/${customer.id}`, { version: 2, options: keep }).expect(422))
        .body.fields,
    ).toEqual({ options: 'invalid_value' });
    const unknown = [
      ...sentBack(customer.options),
      {
        id: '019aa0c0-0000-7000-8000-0000000000ff',
        label: 'Ghost',
        color: 'st-todo',
        retired: false,
      },
    ];
    expect(
      (await as(jan).patch(`/fields/${customer.id}`, { version: 2, options: unknown }).expect(422))
        .body.fields,
    ).toEqual({ options: 'invalid_value' });
    const twice = customer.options.map((o) => ({
      ...sentBack([o])[0],
      label: 'Same',
      retired: false,
    }));
    expect(
      (await as(jan).patch(`/fields/${customer.id}`, { version: 2, options: twice }).expect(422))
        .body.fields,
    ).toEqual({ options: 'taken' });
    const repeated = [...sentBack(customer.options), ...sentBack(customer.options.slice(0, 1))];
    expect(
      (await as(jan).patch(`/fields/${customer.id}`, { version: 2, options: repeated }).expect(422))
        .body.fields,
    ).toEqual({ options: 'invalid_value' });
    expect((await as(jan).get('/fields').expect(200)).body[0].version).toBe(2);
  });

  it('lets an active option share its label with a retired one', async () => {
    // Northwind is retired: an active option may take its label, in any case.
    const options = sentBack(customer.options).map((o) =>
      o.label === 'Tailspin' ? { ...o, label: 'NORTHWIND' } : o,
    );
    customer = field(
      (await as(jan).patch(`/fields/${customer.id}`, { version: 2, options }).expect(200)).body,
    );
    // A rename is named in fields alone: no option was added, retired or restored.
    expect((await auditRows('custom_field_changed')).at(-1)?.details).toEqual({
      fields: ['options'],
      optionIds: [],
    });
    const back = sentBack(customer.options).map((o) =>
      o.label === 'NORTHWIND' ? { ...o, label: 'Tailspin' } : o,
    );
    customer = field(
      (await as(jan).patch(`/fields/${customer.id}`, { version: 3, options: back }).expect(200))
        .body,
    );
    expect(customer.version).toBe(4);
  });

  it("refuses to change a field's type, through the API and in SQL", async () => {
    expect(
      (await as(jan).patch(`/fields/${customer.id}`, { version: 4, type: 'text' }).expect(422)).body
        .fields,
    ).toEqual({ type: 'unrecognized_keys' });
    await expect(
      rows(sql`update custom_field set type = 'text' where id = ${customer.id}`, TEST_APP_URL),
    ).rejects.toThrow(/permission denied/);
  });

  it('retires and restores, and a retired name can be used again', async () => {
    customer = field(
      (await as(jan).post(`/fields/${customer.id}/retire`, { version: 4 }).expect(200)).body,
    );
    expect(customer.retiredAt).not.toBeNull();
    const again = field(
      (await as(jan).post('/fields', { name: 'Customer', type: 'text' }).expect(201)).body,
    );
    expect(
      (await as(jan).post(`/fields/${customer.id}/restore`, { version: 5 }).expect(422)).body
        .fields,
    ).toEqual({ name: 'taken' });
    await as(jan).post(`/fields/${again.id}/retire`, { version: 1 }).expect(200);
    customer = field(
      (await as(jan).post(`/fields/${customer.id}/restore`, { version: 5 }).expect(200)).body,
    );
    expect(customer.retiredAt).toBeNull();
    expect(
      (await auditRows())
        .filter((e) => e.target_id === customer.id && e.outcome === 'success')
        .slice(-2)
        .map((e) => [e.action, e.details]),
    ).toEqual([
      ['custom_field_retired', {}],
      ['custom_field_restored', {}],
    ]);
  });

  it('writes nothing for a restore of an active field or a retire of a retired one', async () => {
    const before = (await auditRows()).length;
    const same = field(
      (await as(jan).post(`/fields/${customer.id}/restore`, { version: 6 }).expect(200)).body,
    );
    expect(same.version).toBe(6);
    const retired = customFieldListSchema
      .parse((await as(jan).get('/fields').expect(200)).body)
      .find((x) => x.retiredAt !== null && x.name === 'Customer');
    const still = field(
      (
        await as(jan)
          .post(`/fields/${retired?.id}/retire`, { version: retired?.version })
          .expect(200)
      ).body,
    );
    expect(still.version).toBe(retired?.version);
    expect((await auditRows()).length).toBe(before);
  });

  it('writes nothing for the same options again', async () => {
    const before = (await auditRows()).length;
    const same = field(
      (
        await as(jan)
          .patch(`/fields/${customer.id}`, {
            version: 6,
            name: 'Customer',
            options: sentBack(customer.options),
          })
          .expect(200)
      ).body,
    );
    expect(same.version).toBe(6);
    expect((await auditRows()).length).toBe(before);
  });

  it('refuses a stale version with the current one, and answers 404 for an unknown field', async () => {
    const stale = await as(jan)
      .patch(`/fields/${customer.id}`, { version: 1, name: 'Client' })
      .expect(409);
    expect(stale.body).toMatchObject({ code: 'version_conflict', version: 6 });
    const missing = '019aa0c0-0000-7000-8000-0000000000ff';
    for (const send of [
      as(jan).patch(`/fields/${missing}`, { version: 1, name: 'Client' }),
      as(jan).post(`/fields/${missing}/retire`, { version: 1 }),
      as(jan).post(`/fields/${missing}/restore`, { version: 1 }),
    ])
      expect((await send.expect(404)).body.code).toBe('field_not_found');
    await as(jan).patch('/fields/not-a-uuid', { version: 1, name: 'Client' }).expect(400);
  });

  it('lists retired fields after the active ones', async () => {
    await as(jan).post('/fields', { name: 'Due', type: 'date' }).expect(201);
    const list = customFieldListSchema.parse((await as(jan).get('/fields').expect(200)).body);
    expect(list.map((x) => [x.name, x.retiredAt === null])).toEqual([
      ['Customer', true],
      ['Due', true],
      ['Customer', false],
      ['ασ', false],
    ]);
  });
});
