import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CustomerCompanyDetail, CustomerPerson } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionStore } from '../session/session.store';
import { CustomersStore, customerRefusal } from './customers.store';

const id = (n: number) => `019aa0c0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const LENA: CustomerPerson = {
  id: id(11),
  name: 'Lena P.',
  email: 'lena@northwind.example',
  image: null,
  disabledAt: null,
  addedAt: '2026-11-30T09:00:00.000Z',
  lastSeenAt: '2026-12-15T09:00:00.000Z',
};
const NORTHWIND: CustomerCompanyDetail = {
  id: id(1),
  name: 'Northwind Logistics',
  shortName: 'Northwind',
  domain: 'northwind.example',
  archivedAt: null,
  lastRequestAt: null,
  projects: [{ key: 'DSP', name: 'Dispatch' }],
  people: [LENA],
};
const LIST = {
  companies: [{ ...NORTHWIND, people: [{ id: LENA.id, name: LENA.name, image: null }] }],
  mail: { ready: true, failing: false },
};
const refusal = (status: number, code: string, fields?: Record<string, string>): Reply => ({
  status,
  body: { statusCode: status, code, message: code, ...(fields ? { fields } : {}) },
});

function setup(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer({
    'GET /customers': { status: 200, body: LIST },
    [`GET /customers/${NORTHWIND.id}`]: { status: 200, body: NORTHWIND },
    'GET /projects': { status: 200, body: [] },
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      CustomersStore,
      { provide: SessionStore, useValue: { refresh: () => Promise.resolve() } },
    ],
  });
  return { store: TestBed.inject(CustomersStore), calls: server.calls };
}

describe('CustomersStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('loads the companies and the mail lines', async () => {
    const { store } = setup({});
    expect(store.state()).toBe('loading');
    await store.load();
    expect([store.state(), store.companies().map((company) => company.name), store.mail()]).toEqual(
      ['ready', ['Northwind Logistics'], { ready: true, failing: false }],
    );
  });

  it('says failed, or missing for a company that is not there', async () => {
    const { store } = setup({
      'GET /customers': 'offline',
      [`GET /customers/${id(9)}`]: refusal(404, 'not_found'),
    });
    await store.load();
    expect(store.state()).toBe('failed');
    await store.loadCompany(id(9));
    expect(store.companyState()).toBe('missing');
  });

  it("says refused, not failed, when the list is not the reader's to see (a Member)", async () => {
    const { store } = setup({ 'GET /customers': refusal(403, 'forbidden') });
    await store.load();
    expect(store.state()).toBe('refused');
  });

  it('says missing, not failed, for a company a Member may not open (review minor 14)', async () => {
    const { store } = setup({
      'GET /customers': refusal(403, 'forbidden'),
      [`GET /customers/${id(9)}`]: refusal(403, 'forbidden'),
    });
    await store.loadCompany(id(9));
    expect(store.companyState()).toBe('missing');
  });

  it('adds a person to the company it shows, once the server answered', async () => {
    const kasia: CustomerPerson = {
      ...LENA,
      id: id(12),
      name: 'Kasia',
      email: 'kasia@mail.example',
    };
    const { store, calls } = setup({
      [`POST /customers/${NORTHWIND.id}/people`]: { status: 201, body: kasia },
    });
    await store.loadCompany(NORTHWIND.id);
    const outcome = await store.addPerson(NORTHWIND.id, {
      name: 'Kasia',
      email: 'kasia@mail.example',
    });
    expect(outcome).toEqual({ ok: true, data: kasia });
    expect(store.company()?.people.map((person) => person.name)).toEqual(['Lena P.', 'Kasia']);
    expect(calls.at(-1)?.body).toEqual({ name: 'Kasia', email: 'kasia@mail.example' });
  });

  it('removes a person, and archives the company', async () => {
    const { store, calls } = setup({
      [`DELETE /customers/${NORTHWIND.id}/people/${LENA.id}`]: { status: 204 },
      [`POST /customers/${NORTHWIND.id}/archive`]: {
        status: 200,
        body: { ...NORTHWIND, people: [], archivedAt: '2026-12-17T10:00:00.000Z' },
      },
    });
    await store.loadCompany(NORTHWIND.id);
    expect((await store.remove(NORTHWIND.id, LENA.id)).ok).toBe(true);
    expect(store.company()?.people).toEqual([]);
    expect((await store.archive(NORTHWIND.id)).ok).toBe(true);
    expect(store.company()?.archivedAt).toBe('2026-12-17T10:00:00.000Z');
    expect(calls.map((call) => `${call.method} ${call.path}`)).toContain(
      `POST /customers/${NORTHWIND.id}/archive`,
    );
  });

  it('gives a project and reads the company again; offers only delivery projects it lacks', async () => {
    const project = (key: string, kind: 'delivery' | 'ideas') => ({
      id: id(key.length * 100 + key.charCodeAt(0)),
      key,
      name: key,
      description: null,
      visibility: 'organisation',
      kind,
      archivedAt: null,
      sprints: kind === 'delivery',
      assignedToMe: 0,
      activity: Array(14).fill(0),
      lastChangeAt: null,
      recentActors: [],
      role: 'Admin',
    });
    const { store, calls } = setup({
      'GET /projects': {
        status: 200,
        body: [project('DSP', 'delivery'), project('DPF', 'delivery'), project('IDEA', 'ideas')],
      },
      [`PUT /customers/${NORTHWIND.id}/projects/DPF`]: { status: 204 },
    });
    await store.loadCompany(NORTHWIND.id);
    expect(store.givable().map((each) => each.key)).toEqual(['DPF']);
    expect((await store.access(NORTHWIND.id, 'DPF', true)).ok).toBe(true);
    expect(calls.filter((call) => call.path === `/customers/${NORTHWIND.id}`)).toHaveLength(2);
  });

  it('keeps a refusal’s code and fields, and says each in words', async () => {
    const { store } = setup({
      [`POST /customers/${NORTHWIND.id}/people`]: [
        refusal(409, 'team_address'),
        refusal(409, 'customer_elsewhere'),
        refusal(422, 'validation_failed', { email: 'invalid' }),
      ],
    });
    await store.loadCompany(NORTHWIND.id);
    const body = { name: 'Tom R.', email: 'tom@example.com' };
    const codes = [];
    for (let i = 0; i < 3; i++) {
      const outcome = await store.addPerson(NORTHWIND.id, body);
      if (!outcome.ok) codes.push([outcome.code, outcome.fields]);
    }
    expect(codes).toEqual([
      ['team_address', {}],
      ['customer_elsewhere', {}],
      ['validation_failed', { email: 'invalid' }],
    ]);
    expect(customerRefusal('team_address')).toBe(
      'This address belongs to a team member or an open invitation.',
    );
    expect(customerRefusal('customer_elsewhere')).toBe(
      'This person is already a customer of another company.',
    );
    expect(customerRefusal('validation_failed')).toBeNull();
  });
});
