import {
  type CustomField,
  customFieldSchema,
  historyPageSchema,
  type Issue,
  issueSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { eventRows, one } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

describe('custom values on issues', () => {
  let f: Fleet;
  let tom: Person;
  let customer: CustomField; // select, required for Bug alone
  let due: CustomField; // date
  let reviewer: CustomField; // user
  let needsDesign: CustomField; // checkbox
  let releaseNote: CustomField; // text, for Task alone
  let platforms: CustomField; // multi-select
  let estimate: CustomField; // number
  const as = (who: Person = f.anna) => client(f.app, who);
  const option = (field: CustomField, label: string) =>
    field.options.find((o) => o.label === label)?.id ?? '';
  const define = async (body: object) =>
    customFieldSchema.parse((await as().post('/fields', body).expect(201)).body);
  const switchOn = async (field: CustomField, body: object = {}) =>
    as()
      .put(`/projects/FLT/fields/${field.id}`, {
        version: await f.version(),
        enabled: true,
        required: false,
        typeIds: null,
        ...body,
      })
      .expect(200);
  const save = (issue: Issue, body: object) =>
    as().patch(`/issues/${issue.key}`, { version: issue.version, ...body });
  const saved = async (issue: Issue, body: object) =>
    issueSchema.parse((await save(issue, body).expect(200)).body);
  const read = async (issue: Issue) =>
    issueSchema.parse((await as().get(`/issues/${issue.key}`).expect(200)).body);
  const retireOption = async (field: CustomField, label: string) =>
    customFieldSchema.parse(
      (
        await as()
          .patch(`/fields/${field.id}`, {
            version: field.version,
            options: field.options.map((o) => ({
              id: o.id,
              label: o.label,
              color: o.color,
              retired: o.retired || o.label === label,
            })),
          })
          .expect(200)
      ).body,
    );
  const visibility = async (to: 'organisation' | 'private') =>
    as()
      .patch('/projects/FLT', { version: await f.version(), visibility: to })
      .expect(200);

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    customer = await define({
      name: 'Customer',
      type: 'select',
      options: [
        { label: 'Northwind', color: 'st-review' },
        { label: 'Contoso', color: 'st-inqa' },
        { label: 'Fabrikam', color: 'st-todo' },
      ],
    });
    due = await define({ name: 'Due', type: 'date' });
    reviewer = await define({ name: 'Reviewer', type: 'user' });
    needsDesign = await define({ name: 'Needs design', type: 'checkbox' });
    releaseNote = await define({ name: 'Release note', type: 'text' });
    platforms = await define({
      name: 'Platforms',
      type: 'multi_select',
      options: [
        { label: 'iOS', color: 'st-todo' },
        { label: 'Android', color: 'st-progress' },
        { label: 'Web', color: 'st-done' },
      ],
    });
    estimate = await define({ name: 'Estimate hours', type: 'number' });
    await switchOn(customer, { required: true, typeIds: [f.type('Bug').id] });
    for (const field of [due, reviewer, needsDesign, platforms, estimate]) await switchOn(field);
    await switchOn(releaseNote, { typeIds: [f.type('Task').id] });
  });
  afterAll(() => f?.app.close());

  it('sets values, one history row per field in the organisation order, with frozen labels', async () => {
    const issue = await createIssue(f, { title: 'Sync stalls', typeId: f.type('Bug').id });
    expect(issue.customValues).toEqual({});
    const northwind = option(customer, 'Northwind');
    const after = await saved(issue, {
      title: 'Sync stalls at night',
      customValues: {
        [due.id]: '2026-12-12',
        [customer.id.toUpperCase()]: northwind.toUpperCase(),
      },
    });
    expect(after.customValues).toEqual({ [customer.id]: northwind, [due.id]: '2026-12-12' });
    expect(after.version).toBe(2);
    const rows = (await eventRows(issue.id)).slice(-3);
    expect(rows.map((r) => [r.field_key, r.new_value, r.new_display])).toEqual([
      ['title', 'Sync stalls at night', 'Sync stalls at night'],
      [customer.id, northwind, 'Northwind'],
      [due.id, '2026-12-12', '2026-12-12'],
    ]);
    expect(new Set(rows.map((r) => r.request_id)).size).toBe(1);
  });

  it('sets values when an issue is made, checked as a save checks them, as part of its created row', async () => {
    const northwind = option(customer, 'Northwind');
    const made = issueSchema.parse(
      (
        await as()
          .post('/projects/FLT/issues', {
            title: 'Route list loses its place',
            typeId: f.type('Bug').id,
            customValues: { [customer.id]: northwind, [due.id]: '2026-12-20', [estimate.id]: null },
          })
          .expect(201)
      ).body,
    );
    expect([made.version, made.customValues]).toEqual([
      1,
      { [customer.id]: northwind, [due.id]: '2026-12-20' },
    ]);
    expect((await eventRows(made.id)).map((r) => r.kind)).toEqual(['created']);
    // Against the type it is made with, with the built-in fields in one answer; nothing is made.
    const before = (await eventRows()).length;
    const refused = await as()
      .post('/projects/FLT/issues', {
        title: 'Never made',
        typeId: f.type('Bug').id,
        assigneeId: '019aa0c0-0000-7000-8000-0000000000ff',
        customValues: { [releaseNote.id]: 'Tasks only', [due.id]: '2026-02-30' },
      })
      .expect(422);
    expect(refused.body.fields).toEqual({
      assigneeId: 'unknown',
      [`customValues.${releaseNote.id}`]: 'unknown',
      [`customValues.${due.id}`]: 'invalid_value',
    });
    // An unknown type is refused alone: its values are not checked against another type.
    const typeless = await as()
      .post('/projects/FLT/issues', {
        title: 'Never made',
        typeId: '019aa0c0-0000-7000-8000-0000000000fe',
        customValues: { [customer.id]: northwind },
      })
      .expect(422);
    expect(typeless.body.fields).toEqual({ typeId: 'unknown' });
    expect((await eventRows()).length).toBe(before);
  });

  it('words every type in history: trimmed text, numbers as sent, labels joined, nothing for checkbox and people', async () => {
    const issue = await createIssue(f, { title: 'Offline mode' });
    const after = await saved(issue, {
      customValues: {
        [releaseNote.id]: '  Works without a network. ',
        [needsDesign.id]: false,
        [platforms.id]: [option(platforms, 'Web'), option(platforms, 'iOS')],
        [reviewer.id]: f.piotr.userId,
        [estimate.id]: 6.5,
      },
    });
    expect(after.customValues).toEqual({
      [reviewer.id]: f.piotr.userId,
      [needsDesign.id]: false,
      [releaseNote.id]: 'Works without a network.',
      [platforms.id]: [option(platforms, 'Web'), option(platforms, 'iOS')],
      [estimate.id]: 6.5,
    });
    expect(
      (await eventRows(issue.id)).slice(-5).map((r) => [r.field_key, r.new_value, r.new_display]),
    ).toEqual([
      [reviewer.id, f.piotr.userId, null],
      [needsDesign.id, false, null],
      [releaseNote.id, 'Works without a network.', 'Works without a network.'],
      [platforms.id, [option(platforms, 'Web'), option(platforms, 'iOS')], 'Web, iOS'],
      [estimate.id, 6.5, '6.5'],
    ]);
    expect(
      (await save(after, { customValues: { [estimate.id]: '6.5' } }).expect(422)).body.fields,
    ).toEqual({ [`customValues.${estimate.id}`]: 'invalid_value' });
  });

  it("shows a custom change in history with the field's current name, and the reviewer's name for a user field", async () => {
    const issue = await createIssue(f, { title: 'Export to PDF', typeId: f.type('Bug').id });
    await saved(issue, {
      customValues: { [customer.id]: option(customer, 'Contoso'), [reviewer.id]: f.piotr.userId },
    });
    customer = customFieldSchema.parse(
      (
        await as()
          .patch(`/fields/${customer.id}`, { version: customer.version, name: 'Client' })
          .expect(200)
      ).body,
    );
    const page = historyPageSchema.parse(
      (await as().get(`/issues/${issue.key}/history`).expect(200)).body,
    );
    const changes = page.items[0]?.changes ?? [];
    expect(changes).toEqual([
      {
        kind: 'field_changed',
        field: customer.id,
        fieldName: 'Client',
        oldId: null,
        newId: null,
        oldDisplay: null,
        newDisplay: 'Contoso',
      },
      {
        kind: 'field_changed',
        field: reviewer.id,
        fieldName: 'Reviewer',
        oldId: null,
        newId: f.piotr.userId,
        oldDisplay: null,
        newDisplay: 'Piotr',
      },
    ]);
    customer = customFieldSchema.parse(
      (
        await as()
          .patch(`/fields/${customer.id}`, { version: customer.version, name: 'Customer' })
          .expect(200)
      ).body,
    );
  });

  it('refuses a field that is off, retired, of another type or unknown, with the built-in fields in one answer', async () => {
    const off = await define({ name: 'Legacy id', type: 'text' });
    const old = await define({ name: 'Old code', type: 'text' });
    await switchOn(old);
    await as().post(`/fields/${old.id}/retire`, { version: 1 }).expect(200);
    const missing = '019aa0c0-0000-7000-8000-0000000000ff';
    const issue = await createIssue(f, { title: 'Battery drain', typeId: f.type('Bug').id });
    const refused = await save(issue, {
      title: 'Battery drain on idle',
      assigneeId: missing,
      customValues: {
        [off.id]: 'A-1',
        [old.id]: 'B-2',
        [releaseNote.id]: 'For Task only',
        [missing]: 'x',
        [due.id]: '2026-12-12',
      },
    }).expect(422);
    expect(refused.body.fields).toEqual({
      assigneeId: 'unknown',
      [`customValues.${off.id}`]: 'unknown',
      [`customValues.${old.id}`]: 'unknown',
      [`customValues.${releaseNote.id}`]: 'unknown',
      [`customValues.${missing}`]: 'unknown',
    });
    // One field id twice, in another case: refused, never one of them silently kept.
    const twice = await save(issue, {
      customValues: { [due.id]: '2026-12-12', [due.id.toUpperCase()]: '2026-12-13' },
    }).expect(422);
    expect(twice.body.fields).toEqual({ customValues: 'invalid_value' });
    expect((await read(issue)).version).toBe(1);
  });

  it('checks custom values against the type a save changes the issue to', async () => {
    const one = await createIssue(f, { title: 'Wrong totals' });
    const bug = await saved(one, {
      typeId: f.type('Bug').id,
      customValues: { [customer.id]: option(customer, 'Contoso') },
    });
    expect([bug.type.name, bug.customValues[customer.id]]).toEqual([
      'Bug',
      option(customer, 'Contoso'),
    ]);
    const two = await createIssue(f, { title: 'Missing note' });
    expect(
      (
        await save(two, {
          typeId: f.type('Bug').id,
          customValues: { [releaseNote.id]: 'Only for Task' },
        }).expect(422)
      ).body.fields,
    ).toEqual({ [`customValues.${releaseNote.id}`]: 'unknown' });
    // An unknown type is refused alone: its values are not checked against the issue's own.
    expect(
      (
        await save(two, {
          typeId: '019aa0c0-0000-7000-8000-0000000000fe',
          customValues: { [customer.id]: option(customer, 'Contoso') },
        }).expect(422)
      ).body.fields,
    ).toEqual({ typeId: 'unknown' });
    expect((await read(two)).type.name).toBe('Task');
  });

  it('refuses a value that does not fit, and a reviewer who cannot read the project', async () => {
    const issue = await createIssue(f, { title: 'Dark mode', typeId: f.type('Bug').id });
    customer = await retireOption(customer, 'Fabrikam');
    const refused = await save(issue, {
      customValues: {
        [due.id]: '2026-02-30',
        [needsDesign.id]: 'yes',
        [customer.id]: option(customer, 'Fabrikam'),
        [platforms.id]: [option(platforms, 'Web'), option(platforms, 'Web')],
        [reviewer.id]: '019aa0c0-0000-7000-8000-0000000000ff',
      },
    }).expect(422);
    expect(refused.body.fields).toEqual({
      [`customValues.${customer.id}`]: 'invalid_value',
      [`customValues.${due.id}`]: 'invalid_value',
      [`customValues.${reviewer.id}`]: 'invalid_value',
      [`customValues.${needsDesign.id}`]: 'invalid_value',
      [`customValues.${platforms.id}`]: 'invalid_value',
    });
    await saved(issue, { customValues: { [reviewer.id]: tom.userId } });
    await visibility('private');
    try {
      const other = await createIssue(f, { title: 'Font sizes' });
      expect(
        (await save(other, { customValues: { [reviewer.id]: tom.userId } }).expect(422)).body
          .fields,
      ).toEqual({ [`customValues.${reviewer.id}`]: 'invalid_value' });
      // Tom lost access: the issue that holds him keeps him on a save that does not change him.
      const after = await saved(await read(issue), {
        title: 'Dark mode everywhere',
        customValues: { [reviewer.id]: tom.userId.toUpperCase() },
      });
      expect([after.customValues[reviewer.id], after.version]).toEqual([tom.userId, 3]);
    } finally {
      await visibility('organisation');
    }
  });

  it('refuses clearing a required field, and never asks for it on a save that does not touch it', async () => {
    const issue = await createIssue(f, { title: 'Slow search', typeId: f.type('Bug').id });
    // Never set, never asked: a title edit, and an empty value sent for an empty field, both pass.
    let current = await saved(issue, { title: 'Slow search on large projects' });
    current = await saved(current, { customValues: { [customer.id]: null } });
    current = await saved(current, { customValues: { [customer.id]: '' } });
    current = await saved(current, { customValues: { [customer.id]: [] } });
    expect(current.version).toBe(2);
    current = await saved(current, {
      customValues: { [customer.id]: option(customer, 'Contoso') },
    });
    for (const empty of [null, '', []])
      expect(
        (await save(current, { customValues: { [customer.id]: empty } }).expect(422)).body.fields,
      ).toEqual({ [`customValues.${customer.id}`]: 'required' });
    current = await saved(current, { title: 'Slow search, again' });
    expect(current.customValues[customer.id]).toBe(option(customer, 'Contoso'));
    // A Task does not show Customer, so it is not required there.
    const task = await createIssue(f, { title: 'Index rebuild' });
    expect(
      (await save(task, { customValues: { [customer.id]: null } }).expect(422)).body.fields,
    ).toEqual({ [`customValues.${customer.id}`]: 'unknown' });
  });

  it('never refuses a stored value on a save that does not change it: a retired option, a reviewer who lost access', async () => {
    const issue = await createIssue(f, { title: 'Sticky header', typeId: f.type('Bug').id });
    let current = await saved(issue, {
      customValues: { [customer.id]: option(customer, 'Northwind') },
    });
    customer = await retireOption(customer, 'Northwind');
    const northwind = option(customer, 'Northwind');
    current = await saved(current, { title: 'Sticky header on scroll' });
    current = await saved(current, {
      title: 'Sticky header on fast scroll',
      customValues: { [customer.id]: northwind.toUpperCase() },
    });
    expect([current.customValues[customer.id], current.version]).toEqual([northwind, 4]);
    // Retired: offered no more, so a new choice of it is refused elsewhere.
    const other = await createIssue(f, { title: 'Logo blurry', typeId: f.type('Bug').id });
    expect(
      (await save(other, { customValues: { [customer.id]: northwind } }).expect(422)).body.fields,
    ).toEqual({ [`customValues.${customer.id}`]: 'invalid_value' });
  });

  it('adds an active option to a multi-select that holds a retired one', async () => {
    const issue = await createIssue(f, { title: 'Push notifications' });
    const [ios, android, web] = ['iOS', 'Android', 'Web'].map((label) => option(platforms, label));
    let current = await saved(issue, { customValues: { [platforms.id]: [ios, web] } });
    platforms = await retireOption(platforms, 'iOS');
    current = await saved(current, { customValues: { [platforms.id]: [ios, web, android] } });
    expect(current.customValues[platforms.id]).toEqual([ios, web, android]);
    expect((await eventRows(issue.id)).at(-1)?.new_display).toBe('iOS, Web, Android');
  });

  it('keeps the values of a field switched off and shows them again when it is switched on', async () => {
    const issue = await createIssue(f, { title: 'Calendar sync' });
    let current = await saved(issue, { customValues: { [due.id]: '2027-01-15' } });
    await as()
      .put(`/projects/FLT/fields/${due.id}`, {
        version: await f.version(),
        enabled: false,
        required: false,
        typeIds: null,
      })
      .expect(200);
    current = await read(current);
    expect(current.customValues).toEqual({});
    expect(
      (
        await one(
          sql<{
            due: string;
          }>`select custom_values->>${due.id} as due from issue where id = ${issue.id}`,
        )
      ).due,
    ).toBe('2027-01-15');
    // Off: not settable either.
    expect(
      (await save(current, { customValues: { [due.id]: null } }).expect(422)).body.fields,
    ).toEqual({ [`customValues.${due.id}`]: 'unknown' });
    await switchOn(due);
    expect((await read(current)).customValues).toEqual({ [due.id]: '2027-01-15' });
  });

  it('writes nothing for the same values again', async () => {
    const issue = await createIssue(f, { title: 'Avatar upload' });
    const values = {
      [due.id]: '2027-02-01',
      [needsDesign.id]: true,
      [platforms.id]: [option(platforms, 'Web')],
      [releaseNote.id]: 'Bigger avatars.',
    };
    const current = await saved(issue, { customValues: values });
    const before = (await eventRows(issue.id)).length;
    const again = await saved(current, {
      customValues: { ...values, [releaseNote.id]: '  Bigger avatars. ' },
    });
    expect(again.version).toBe(current.version);
    expect((await eventRows(issue.id)).length).toBe(before);
  });

  it('clears a value with null and writes the old one in history', async () => {
    const issue = await createIssue(f, { title: 'Holiday banner' });
    let current = await saved(issue, { customValues: { [due.id]: '2026-12-24' } });
    current = await saved(current, { customValues: { [due.id]: null } });
    expect(current.customValues).toEqual({});
    expect((await eventRows(issue.id)).at(-1)).toMatchObject({
      field_key: due.id,
      old_value: '2026-12-24',
      new_value: null,
      old_display: '2026-12-24',
      new_display: null,
    });
  });
});
