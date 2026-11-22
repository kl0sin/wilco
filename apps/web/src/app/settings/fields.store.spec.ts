import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CustomField } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionStore } from '../session/session.store';
import { FieldsStore } from './fields.store';
import { ORG_FIELDS, customer, due, refused, region } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const names = (fields: readonly CustomField[]) => fields.map((field) => field.name);

function setup(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      FieldsStore,
      { provide: SessionStore, useValue: { refresh: () => Promise.resolve() } },
    ],
  });
  return { store: TestBed.inject(FieldsStore), calls: server.calls };
}

describe('FieldsStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('loads the fields', async () => {
    const { store } = setup({ 'GET /fields': ok(ORG_FIELDS) });
    expect(store.state()).toBe('loading');
    await store.load();
    expect([store.state(), names(store.fields())]).toEqual([
      'ready',
      [
        'Customer',
        'Due',
        'Estimate hours',
        'Needs design',
        'Platforms',
        'Reviewer',
        'Release note',
        'Region',
      ],
    ]);
  });

  it('says failed when the list does not come', async () => {
    const { store } = setup({ 'GET /fields': 'offline' });
    await store.load();
    expect(store.state()).toBe('failed');
  });

  it('keeps the list it had when a reading again fails', async () => {
    const { store } = setup({ 'GET /fields': [ok(ORG_FIELDS), 'offline'] });
    await store.load();
    await store.load();
    expect([store.state(), store.fields().length]).toEqual(['ready', ORG_FIELDS.length]);
  });

  it('creates and puts the answer in order: after the active fields, before the retired ones', async () => {
    const created: CustomField = {
      ...due,
      id: '019aa0c0-0000-7000-8000-000000000599',
      name: 'Severity',
    };
    const { store, calls } = setup({
      'GET /fields': ok(ORG_FIELDS),
      'POST /fields': ok(created),
    });
    await store.load();
    const pending = store.create({ name: 'Severity', type: 'date' });
    expect(store.busy().has('create')).toBe(true);
    // The created field's id, so the page can put focus on its row whatever name the server kept.
    expect(await pending).toEqual({ ok: true, id: created.id });
    expect(store.busy().has('create')).toBe(false);
    expect(names(store.fields()).slice(-3)).toEqual(['Release note', 'Severity', 'Region']);
    expect(calls.at(-1)?.body).toEqual({ name: 'Severity', type: 'date' });
  });

  it('sends the field’s version and replaces it with the answer', async () => {
    const renamed = { ...customer, name: 'Client', version: 2 };
    const { store, calls } = setup({
      'GET /fields': ok(ORG_FIELDS),
      [`PATCH /fields/${customer.id}`]: ok(renamed),
    });
    await store.load();
    const pending = store.change(customer.id, { name: 'Client' });
    // Never optimistic: the row keeps its name and is busy until the answer.
    expect([store.busy().has(customer.id), store.fields()[0]?.name]).toEqual([true, 'Customer']);
    expect(await pending).toEqual({ ok: true, id: customer.id });
    expect([store.busy().has(customer.id), store.fields()[0]]).toEqual([false, renamed]);
    expect(calls.at(-1)?.body).toEqual({ name: 'Client', version: 1 });
  });

  it('reads again after a conflict', async () => {
    const theirs = { ...customer, name: 'Client', version: 2 };
    const { store, calls } = setup({
      'GET /fields': [ok(ORG_FIELDS), ok([theirs, ...ORG_FIELDS.slice(1)])],
      [`PATCH /fields/${customer.id}`]: refused(409, 'version_conflict', { version: 2 }),
    });
    await store.load();
    expect(await store.change(customer.id, { name: 'Customers' })).toEqual({
      ok: false,
      reason: 'conflict',
    });
    expect(store.fields()[0]).toEqual(theirs);
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'GET /fields',
      `PATCH /fields/${customer.id}`,
      'GET /fields',
    ]);
  });

  it('answers invalid with the fields, and keeps the list as it was', async () => {
    const { store, calls } = setup({
      'GET /fields': ok(ORG_FIELDS),
      'POST /fields': refused(422, 'validation_failed', { fields: { name: 'taken' } }),
    });
    await store.load();
    expect(await store.create({ name: 'customer', type: 'text' })).toEqual({
      ok: false,
      reason: 'invalid',
      fields: { name: 'taken' },
    });
    expect([store.fields().length, calls.length]).toEqual([ORG_FIELDS.length, 2]);
  });

  it('answers forbidden and gone, reading the list again after gone', async () => {
    const { store, calls } = setup({
      'GET /fields': ok(ORG_FIELDS),
      [`POST /fields/${customer.id}/retire`]: refused(403, 'forbidden'),
      [`POST /fields/${due.id}/retire`]: refused(404, 'field_not_found'),
    });
    await store.load();
    expect(await store.retire(customer.id)).toEqual({ ok: false, reason: 'forbidden' });
    expect(await store.retire(due.id)).toEqual({ ok: false, reason: 'gone' });
    expect(calls.filter((call) => call.method === 'GET')).toHaveLength(2);
  });

  it('retires with the version shown, and lists the field with the retired ones by name', async () => {
    const retired = { ...customer, version: 2, retiredAt: '2026-11-22T09:00:00.000Z' };
    const { store, calls } = setup({
      'GET /fields': ok(ORG_FIELDS),
      [`POST /fields/${customer.id}/retire`]: ok(retired),
    });
    await store.load();
    expect(await store.retire(customer.id)).toEqual({ ok: true, id: customer.id });
    expect(calls.at(-1)?.body).toEqual({ version: 1 });
    expect(names(store.fields()).slice(-2)).toEqual(['Customer', 'Region']);
  });

  it('restores and reads the list again, so the field comes back to its place', async () => {
    const restored = { ...region, version: 4, retiredAt: null };
    const { store, calls } = setup({
      'GET /fields': [ok(ORG_FIELDS), ok([restored, ...ORG_FIELDS.slice(0, -1)])],
      [`POST /fields/${region.id}/restore`]: ok(restored),
    });
    await store.load();
    expect(await store.restore(region.id)).toEqual({ ok: true, id: region.id });
    expect(calls.at(1)?.body).toEqual({ version: 3 });
    expect(names(store.fields())[0]).toBe('Region');
  });

  it('runs one command per field at a time', async () => {
    const { store, calls } = setup({
      'GET /fields': ok(ORG_FIELDS),
      [`POST /fields/${customer.id}/retire`]: ok({
        ...customer,
        retiredAt: '2026-11-22T09:00:00.000Z',
      }),
    });
    await store.load();
    const first = store.retire(customer.id);
    expect(await store.retire(customer.id)).toEqual({ ok: false, reason: 'failed' });
    await first;
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);
  });
});
