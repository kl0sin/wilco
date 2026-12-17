import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { CustomerCompanyDetail, CustomerCompanyList, CustomerPerson } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { NOW } from '../ui/format/now';
import { ConfirmDialog, type ConfirmRequest } from '../ui/molecules/confirm-dialog';
import { CustomerCompanyPage, outsideDomain, signedInWords } from './customer-company-page';
import { OrgCustomersSection, companyMatches } from './org-customers-section';

const id = (n: number) => `019aa0c0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const person = (n: number, name: string, email: string, seen: string | null): CustomerPerson => ({
  id: id(n),
  name,
  email,
  image: null,
  disabledAt: null,
  addedAt: '2026-11-30T09:00:00.000Z',
  lastSeenAt: seen,
});
const LENA = person(11, 'Lena P.', 'lena@northwind.example', '2026-12-17T08:00:00.000Z');
const MAREK = person(12, 'Marek D.', 'marek@northwind.example', null);
const KAI = person(13, 'Kai B.', 'kai@example.com', null);
const NORTHWIND: CustomerCompanyDetail = {
  id: id(1),
  name: 'Northwind Logistics',
  shortName: null,
  domain: 'northwind.example',
  archivedAt: null,
  lastRequestAt: null,
  projects: [
    { key: 'DSP', name: 'Dispatch' },
    { key: 'DPF', name: 'Depot floor' },
  ],
  people: [LENA, MAREK],
};
const ref = (each: CustomerPerson) => ({ id: each.id, name: each.name, image: null });
const list = (mail: CustomerCompanyList['mail']): CustomerCompanyList => ({
  companies: [
    {
      ...NORTHWIND,
      id: id(2),
      name: 'Baltic Cold Chain',
      domain: null,
      archivedAt: '2026-12-01T09:00:00.000Z',
      people: [],
    },
    { ...NORTHWIND, people: [LENA, MAREK].map(ref) },
    // Added without a domain, two people: no "on their own" (review I7).
    {
      ...NORTHWIND,
      id: id(3),
      name: 'Oakline Freight',
      domain: null,
      people: [LENA, MAREK].map(ref),
    },
    // A person on their own: one person, the company named after them.
    { ...NORTHWIND, id: id(4), name: 'Kai B.', domain: null, people: [ref(KAI)] },
    // One person so far in a company of its own name: no line.
    { ...NORTHWIND, id: id(5), name: 'Harbour Tools', domain: null, people: [ref(MAREK)] },
  ],
  mail,
});
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
/** Each text node's words, apart: what a reader hears cell by cell. */
const words = (node: Element) => {
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const found: string[] = [];
  while (walker.nextNode()) found.push(walker.currentNode.textContent ?? '');
  return found.join(' ').replace(/\s+/g, ' ').trim();
};

async function render(
  url: string,
  routes: Record<string, Reply> = {},
  mail = { ready: true, failing: false },
) {
  const asked: ConfirmRequest[] = [];
  const server = fakeServer({
    'GET /customers': { status: 200, body: list(mail) },
    [`GET /customers/${NORTHWIND.id}`]: { status: 200, body: NORTHWIND },
    'GET /projects': { status: 200, body: [] },
    'GET /organisation': {
      status: 200,
      body: { name: 'Harbor Systems', timeZone: 'UTC', version: 1 },
    },
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'settings/customers', component: OrgCustomersSection },
        { path: 'settings/customers/:id', component: CustomerCompanyPage },
      ]),
      { provide: SessionStore, useValue: { refresh: () => Promise.resolve(), person: () => null } },
      { provide: NOW, useValue: () => new Date('2026-12-17T12:00:00.000Z') },
      { provide: ToastService, useValue: { show: vi.fn() } },
      {
        provide: ConfirmDialog,
        useValue: {
          confirm: (request: ConfirmRequest) => {
            asked.push(request);
            return Promise.resolve(false);
          },
        },
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await harness.fixture.whenStable();
  harness.detectChanges();
  return { el: harness.routeNativeElement as HTMLElement, harness, asked, calls: server.calls };
}

describe('Organisation › Customers', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the companies with a few people, archived ones last, and no count', async () => {
    const { el } = await render('/settings/customers');
    const rows = [...el.querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('td')].map(words),
    );
    expect(rows).toEqual([
      [
        'Northwind Logistics northwind.example',
        'People L Lena P. M Marek D.',
        'Projects DSP Dispatch DPF Depot floor',
        'Last request None yet',
      ],
      [
        'Oakline Freight',
        'People L Lena P. M Marek D.',
        'Projects DSP Dispatch DPF Depot floor',
        'Last request None yet',
      ],
      [
        'Kai B. A person on their own',
        'People K Kai B.',
        'Projects DSP Dispatch DPF Depot floor',
        'Last request None yet',
      ],
      [
        'Harbour Tools',
        'People M Marek D.',
        'Projects DSP Dispatch DPF Depot floor',
        'Last request None yet',
      ],
      [
        'Baltic Cold Chain Archived',
        'People Nobody yet',
        'Projects DSP Dispatch DPF Depot floor',
        'Last request None yet',
      ],
    ]);
    expect(text(el.querySelector('.lead'))).toBe(
      'Companies that ask for help in the customer portal. Everyone in a company sees its requests, never another company’s. Customers are not people of Harbor Systems: they see only the portal.',
    );
    expect(el.querySelector('.mail')).toBeNull();
  });

  it('says once that the install cannot send email, or that some emails failed', async () => {
    const { el } = await render('/settings/customers', {}, { ready: false, failing: false });
    expect(text(el.querySelector('.mail'))).toBe(
      'This install cannot send email yet. Its administrator sets SMTP_URL and MAIL_FROM.',
    );
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const failing = await render('/settings/customers', {}, { ready: true, failing: true });
    expect(text(failing.el.querySelector('.mail'))).toBe('Some emails could not be sent.');
  });

  it('finds a company by its name, domain or a person', () => {
    const company = list({ ready: true, failing: false }).companies[1]!;
    expect(
      ['north', 'NORTHWIND.EX', 'marek', '  ', 'oakline'].map((typed) =>
        companyMatches(company, typed),
      ),
    ).toEqual([true, true, true, true, false]);
  });
});

describe('A customer company', () => {
  afterEach(() => vi.restoreAllMocks());

  it('says when each person signed in, and warns of an address outside the domain', async () => {
    const { el } = await render(`/settings/customers/${NORTHWIND.id}`);
    expect(text(el.querySelector('h1'))).toBe('Northwind Logistics');
    expect([...el.querySelectorAll('.row small')].map(text)).toEqual([
      'lena@northwind.example',
      'Signed in today',
      'marek@northwind.example',
      'Never signed in',
    ]);
    expect(signedInWords('2026-12-15T09:00:00.000Z', new Date('2026-12-17T12:00:00.000Z'))).toBe(
      'Signed in Tue 15 Dec',
    );
    expect(outsideDomain('kasia@mail.example', 'northwind.example')).toBe(true);
    expect(outsideDomain('kasia@northwind.example', 'northwind.example')).toBe(false);
    expect(outsideDomain('kasia@mail.example', null)).toBe(false);
  });

  it('asks before archiving, taking a project and removing a person, saying what the customer loses', async () => {
    const { el, harness, asked } = await render(`/settings/customers/${NORTHWIND.id}`);
    el.querySelector<HTMLButtonElement>('app-page-header button:not(.help)')!.click();
    await harness.fixture.whenStable();
    el.querySelector<HTMLButtonElement>('button[aria-label="Remove Dispatch"]')!.click();
    await harness.fixture.whenStable();
    const page = harness.routeDebugElement!.componentInstance as {
      remove(person: CustomerPerson): Promise<void>;
    };
    await page.remove(LENA);
    expect(asked.map((each) => [each.heading, each.body, each.action])).toEqual([
      [
        'Archive Northwind Logistics?',
        'Lena P. and Marek D. can no longer sign in, and the company loses Dispatch and Depot floor in the portal. Their requests stay with the team.',
        'Archive the company',
      ],
      [
        'Take Dispatch from Northwind Logistics?',
        'Everyone at Northwind Logistics stops seeing Dispatch and its requests at once. The issues stay in Dispatch.',
        'Take it away',
      ],
      [
        'Remove Lena P. from Northwind Logistics?',
        'Lena P. can no longer sign in or see the company’s requests. What they wrote keeps their name.',
        'Remove',
      ],
    ]);
  });

  it('says a refusal of an address in words under the field', async () => {
    const { el, harness } = await render(`/settings/customers/${NORTHWIND.id}`, {
      [`POST /customers/${NORTHWIND.id}/people`]: {
        status: 409,
        body: { statusCode: 409, code: 'team_address', message: 'x' },
      },
    });
    const type = (name: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    type('name', 'Piotr');
    type('email', 'piotr@example.com');
    harness.detectChanges();
    el.querySelector<HTMLFormElement>('form.add')!.dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(text(el.querySelector('form.add .wl-error, form.add [id$="-error"]'))).toContain(
      'This address belongs to a team member or an open invitation.',
    );
  });
});
