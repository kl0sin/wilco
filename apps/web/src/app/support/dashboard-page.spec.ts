import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { PortalMe, PortalProject, PortalRequestRow } from '@wilco/contracts';
import { fakeServer } from '../api/testing';
import { NOW } from '../ui/format/now';
import { PortalDashboardPage } from './dashboard-page';
import { SupportShell } from './support-shell';
import { DISPATCH, EIGHT, LENA_ME, PREVIEW_ME, PRODUCTS, ROWS } from './testing';

async function open(
  options: {
    me?: PortalMe;
    products?: readonly PortalProject[];
    rows?: readonly PortalRequestRow[];
    next?: string | null;
  } = {},
) {
  const server = fakeServer({
    'GET /portal/me': { status: 200, body: options.me ?? LENA_ME },
    'GET /portal/projects': { status: 200, body: options.products ?? PRODUCTS },
    'GET /portal/requests': {
      status: 200,
      body: { items: options.rows ?? ROWS, nextCursor: options.next ?? null },
    },
    'GET /portal/requests?cursor=c2': {
      status: 200,
      body: {
        items: [{ ...ROWS[0]!, number: 3, title: 'Labels print twice' }],
        nextCursor: null,
      },
    },
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        {
          path: 'support',
          component: SupportShell,
          children: [{ path: '', component: PortalDashboardPage }],
        },
      ]),
      { provide: NOW, useValue: () => new Date('2026-12-16T15:00:00.000Z') },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/support');
  await harness.fixture.whenStable();
  const host = harness.routeNativeElement as HTMLElement;
  const text = (el: Element | null = host) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const titles = () => [...host.querySelectorAll('.what b')].map((b) => b.textContent?.trim());
  const button = (name: string) =>
    [...host.querySelectorAll<HTMLElement>('button, a')].find((each) => text(each) === name);
  return { harness, host, text, titles, button, calls: server.calls };
}

describe('the portal’s dashboard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });
  it('leads with the company’s open requests, by number and product, never a key', async () => {
    const { host, text, titles, button } = await open();
    expect(host.querySelector('h1')?.textContent).toBe('Requests');
    expect(text()).toContain('Everything Northwind Logistics asked Harbor Systems.');
    expect(titles()).toEqual([
      'Holiday routes do not open for Mon 21 Dec',
      'Route export leaves out the last stop',
      'Scanner beeps twice on a good label',
      'Ask for the seal number at the gate check',
    ]);
    const first = host.querySelector('.req')!;
    expect(first.getAttribute('href')).toBe('/support/requests/15');
    expect(text(first)).toMatch(/Dispatch ·\s?Request 15/);
    expect(text(first)).toContain('With the team');
    expect(text(first)).toContain('Lena P. wrote · Today, ');
    expect(text(host.querySelectorAll('.req')[1]!)).toContain('Piotr replied · Today, ');
    expect(text()).not.toMatch(/DSP|DPF/);
    expect(button('New request')?.getAttribute('href')).toBe('/support/new');
  });
  it('filters by state with pressed toggles, and says when a filter has nothing', async () => {
    const { harness, host, titles, button } = await open();
    button('Finished')!.click();
    await harness.fixture.whenStable();
    expect(button('Finished')!.getAttribute('aria-pressed')).toBe('true');
    expect(titles()).toEqual([
      'Drivers see yesterday’s stops after midnight',
      'A van’s plate is spelled wrong',
    ]);
    expect(
      [...host.querySelectorAll('app-state-words')].map((each) => each.textContent?.trim()),
    ).toEqual(['Solved', 'Closed']);
    button('The team replied')!.click();
    await harness.fixture.whenStable();
    expect(titles()).toEqual([
      'Route export leaves out the last stop',
      'Scanner beeps twice on a good label',
    ]);
    button('With the team')!.click();
    await harness.fixture.whenStable();
    expect(titles().length).toBe(2);
  });
  it('shows up to three products in full beside the list, each with Ask about and its phone to call', async () => {
    const { host, text, button } = await open();
    const rail = host.querySelector('aside')!;
    expect(text(rail.querySelector('h2'))).toBe('Your products');
    expect([...rail.querySelectorAll('h3')].map((h) => h.textContent?.trim())).toEqual([
      'Dispatch',
      'Depot floor',
      'Yard check',
    ]);
    expect(rail.querySelector('a[href^="tel:"]')?.getAttribute('href')).toBe('tel:225550120');
    expect(button('Ask about Dispatch')?.getAttribute('href')).toBe(
      `/support/new?product=${DISPATCH.id}`,
    );
    expect(rail.querySelectorAll('details').length).toBe(0);
  });
  it('beyond three products, each is one row that opens', async () => {
    const { harness, host } = await open({ products: EIGHT });
    const rows = host.querySelectorAll<HTMLButtonElement>('aside .toggle');
    expect(rows.length).toBe(8);
    expect(rows[0]!.textContent).toContain('Dispatch');
    expect(rows[0]!.textContent).toContain('Mon to Fri, 8:00 to 18:00 CET');
    expect(rows[0]!.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('aside')?.textContent).not.toContain('Ask about Dispatch');
    rows[0]!.click();
    await harness.fixture.whenStable();
    expect(rows[0]!.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('aside')?.textContent).toContain('Ask about Dispatch');
  });
  it('opens on the product’s page when the company has one product', async () => {
    const { host, text, button } = await open({
      products: [DISPATCH],
      rows: ROWS.filter((row) => row.project.id === DISPATCH.id),
    });
    expect(host.querySelector('h1')?.textContent).toBe('Dispatch');
    expect(text()).toContain('Requests from Northwind Logistics');
    expect(text()).toContain('Getting help');
    expect(text(host.querySelector('.req'))).not.toContain('Dispatch');
    expect(button('New request')?.getAttribute('href')).toBe(`/support/new?product=${DISPATCH.id}`);
  });
  it('says so when the company has no request yet', async () => {
    const { text, button } = await open({ rows: [] });
    expect(text()).toContain('No requests yet.');
    expect(button('New request')).toBeDefined();
    expect(button('Open')).toBeUndefined();
  });
  it('wraps a long title whole', async () => {
    const title = 'Holiday routes for the whole of the Gdańsk depot do not open on Monday';
    const { host } = await open({ rows: [{ ...ROWS[0]!, title }] });
    expect(host.querySelector('.what b')?.textContent?.trim()).toBe(title);
    expect(getComputedStyle(host.querySelector('.what')!).overflowWrap).toBe('anywhere');
  });
  it('shows more requests on asking, page by page', async () => {
    const { harness, titles, button } = await open({ next: 'c2' });
    button('Show more')!.click();
    await harness.fixture.whenStable();
    expect(titles()).toContain('Labels print twice');
    expect(button('Show more')).toBeUndefined();
  });
  it('in a preview: no New request and no Ask about', async () => {
    sessionStorage.setItem(
      'wilco.portal-preview',
      JSON.stringify({ company: '019aa0c0-0000-7000-8000-00000000c001', person: null }),
    );
    const { text, button } = await open({
      me: PREVIEW_ME,
      rows: ROWS.filter((row) => row.number < 10),
    });
    expect(button('New request')).toBeUndefined();
    expect(text()).not.toContain('Ask about');
    expect(text()).toContain('Nothing open.');
  });
});
