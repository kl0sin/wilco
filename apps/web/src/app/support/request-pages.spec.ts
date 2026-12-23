import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { PortalMe, PortalProject, PortalRequest } from '@wilco/contracts';
import { FakeXhr } from '../attachments/testing';
import { fakeServer, type Reply } from '../api/testing';
import { NOW } from '../ui/format/now';
import { DESCRIPTION_EDITOR } from '../issues/description-field';
import { PortalDashboardPage } from './dashboard-page';
import { PortalNewRequestPage } from './new-request-page';
import { PORTAL_XHR } from './portal.client';
import { portalMarkdown } from './portal-markdown';
import { PortalRequestPage } from './request-page';
import { SupportShell } from './support-shell';
import {
  DEPOT,
  DISPATCH,
  IZA_ME,
  LENA_ME,
  PREVIEW_ME,
  PRODUCTS,
  REQUEST_14,
  ROWS,
} from './testing';

const FILE = '019aa0c0-0000-7000-8000-0000000f0002';
const PICTURE_REPLY: PortalRequest = {
  ...REQUEST_14,
  messages: [
    ...REQUEST_14.messages,
    {
      id: '019aa0c0-0000-7000-8000-00000000f104',
      by: { name: 'Piotr', image: null, team: true, you: false },
      at: '2026-12-15T09:00:00.000Z',
      text: `The fix is in. ![The export](/api/v1/portal/files/${FILE}) [Old picture](javascript:alert(1)) <b>raw</b>`,
      files: [],
    },
  ],
};

const PHOTO = '019aa0c0-0000-7000-8000-0000000f0003';
const SHEET = '019aa0c0-0000-7000-8000-0000000f0004';
/** Marek's first message with a picture, a PDF and a CSV; Piotr's reply with a picture in its text, which the reply's files carry too. */
const WITH_FILES: PortalRequest = {
  ...REQUEST_14,
  messages: [
    {
      ...REQUEST_14.messages[0]!,
      files: [
        { id: PHOTO, name: 'scanner-photo.jpg', kind: 'jpeg', size: 245_760 },
        { id: SHEET, name: 'route-sheet.pdf', kind: 'pdf', size: 88_000 },
        REQUEST_14.messages[0]!.files[0]!,
      ],
    },
    {
      ...REQUEST_14.messages[1]!,
      text: `Here it is fixed: ![The export](/api/v1/portal/files/${FILE})`,
      files: [{ id: FILE, name: 'export-fixed.png', kind: 'png', size: 120_000 }],
    },
    REQUEST_14.messages[2]!,
  ],
};

// jsdom has no modal dialogs: showModal and close set `open` as a browser does.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

const tick = () => new Promise((done) => setTimeout(done));

async function open(
  url: string,
  options: {
    me?: PortalMe;
    products?: readonly PortalProject[];
    routes?: Record<string, Reply | readonly Reply[]>;
  } = {},
) {
  FakeXhr.made = [];
  const server = fakeServer({
    'GET /portal/me': { status: 200, body: options.me ?? LENA_ME },
    'GET /portal/projects': { status: 200, body: options.products ?? PRODUCTS },
    'GET /portal/requests': { status: 200, body: { items: ROWS, nextCursor: null } },
    'GET /portal/requests/14': { status: 200, body: REQUEST_14 },
    ...options.routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        {
          path: 'support',
          component: SupportShell,
          children: [
            { path: '', component: PortalDashboardPage },
            { path: 'new', component: PortalNewRequestPage },
            { path: 'requests/:number', component: PortalRequestPage },
          ],
        },
      ]),
      { provide: NOW, useValue: () => new Date('2026-12-16T15:00:00.000Z') },
      { provide: PORTAL_XHR, useValue: () => new FakeXhr() as unknown as XMLHttpRequest },
      // The editor's chunk never comes: its field stays the plain Markdown text area it starts as.
      { provide: DESCRIPTION_EDITOR, useValue: () => new Promise(() => undefined) },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await harness.fixture.whenStable();
  const host = harness.routeNativeElement as HTMLElement;
  const text = (el: Element | null = host) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const button = (name: string) =>
    [...host.querySelectorAll<HTMLElement>('button, a')].find((each) => text(each) === name);
  // A form field by its label, or the description editor's field by the name it gives itself.
  const field = (label: string) => {
    const id = [...host.querySelectorAll('label')].find((each) =>
      text(each).startsWith(label),
    )?.htmlFor;
    return (
      host.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`) ??
      host.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${label}"]`)!
    );
  };
  const type = (label: string, value: string) => {
    const control = field(label);
    control.value = value;
    control.dispatchEvent(new Event('input'));
  };
  return { harness, host, text, button, field, type, calls: server.calls };
}

describe('New request', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });
  // An install that sends no mail promises none (CS D2 review, I1); one that does says when the email comes.
  it('promises an email only on an install that sends mail', async () => {
    const mailed = await open('/support/new');
    expect(mailed.text()).toContain('We email you when the team answers.');
    expect(mailed.text()).toContain('Someone answers here, in support hours. You get an email.');
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const { text } = await open('/support/new', { me: { ...LENA_ME, mail: false } });
    expect(text()).toContain('Someone answers here, in support hours.');
    expect(text()).not.toMatch(/email/i);
  });
  it('refuses each missing part beside it, and focuses the first', async () => {
    const { harness, host, text, button, calls } = await open('/support/new');
    button('Send request')!.click();
    await harness.fixture.whenStable();
    expect(text()).toContain('Choose the product.');
    expect(text()).toContain('Give it a title.');
    expect(text()).toContain('Tell us what you need.');
    expect(document.activeElement).toBe(host.querySelector('input[type="radio"]'));
    expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
    // Choosing the product asks for the kind next.
    (host.querySelector(`input[value="${DISPATCH.id}"]`) as HTMLInputElement).click();
    button('Send request')!.click();
    await harness.fixture.whenStable();
    expect(text()).toContain('Choose what kind it is.');
  });
  it('a product with one kind asks no kind; sends, then the files one by one, then opens the request', async () => {
    const navigate = vi.spyOn(Router.prototype, 'navigate');
    const { harness, host, text, button, type, calls } = await open(
      `/support/new?product=${DEPOT.id}&follows=14`,
      {
        routes: {
          'POST /portal/requests': { status: 201, body: { ...REQUEST_14, number: 16 } },
          'GET /portal/requests/16': { status: 200, body: { ...REQUEST_14, number: 16 } },
        },
      },
    );
    expect(text()).toContain(
      'Follows your earlier request 14, “Route export leaves out the last stop”.',
    );
    expect(text()).not.toContain('What kind of request is it?');
    expect((host.querySelector(`input[value="${DEPOT.id}"]`) as HTMLInputElement).checked).toBe(
      true,
    );
    type('Title', 'Scanner beeps twice');
    type('Describe it', 'At the Gdańsk depot.\nBoth scanners.');
    const picker = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    const files = [new File(['a'], 'scan.jpg'), new File(['bb'], 'log.txt')];
    Object.defineProperty(picker, 'files', { value: files, configurable: true });
    picker.dispatchEvent(new Event('change'));
    await harness.fixture.whenStable();
    expect(text()).toContain('scan.jpg');
    button('Send request')!.click();
    for (let i = 0; i < 10 && !FakeXhr.made.length; i++) await tick();
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      project: DEPOT.id,
      kind: DEPOT.kinds[0]!.id,
      title: 'Scanner beeps twice',
      message: 'At the Gdańsk depot.\nBoth scanners.',
      follows: 14,
    });
    expect(FakeXhr.made.length).toBe(1);
    expect(FakeXhr.made[0]!.query()).toEqual({ name: 'scan.jpg' });
    FakeXhr.made[0]!.answer(201, { id: FILE, name: 'scan.jpg', kind: 'image', size: 1 });
    for (let i = 0; i < 10 && FakeXhr.made.length < 2; i++) await tick();
    FakeXhr.made[1]!.answer(201, { id: FILE, name: 'log.txt', kind: 'text', size: 2 });
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/support/requests/16');
    // The sent form left the history: Back never shows an empty New request.
    expect(navigate.mock.calls.at(-1)?.[1]).toEqual({ replaceUrl: true });
  });
  it('says a file it cannot send in its row as it is chosen, and sends only the others (role scan 2026-12-20)', async () => {
    const { harness, host, text, button, type } = await open(`/support/new?product=${DEPOT.id}`, {
      routes: {
        'POST /portal/requests': { status: 201, body: { ...REQUEST_14, number: 16 } },
        'GET /portal/requests/16': { status: 200, body: { ...REQUEST_14, number: 16 } },
      },
    });
    expect(text()).toContain('Screenshots, photos or logs, up to 25 MB each.');
    type('Title', 'Scanner beeps twice');
    type('Describe it', 'At the Gdańsk depot.');
    const big = new File(['c'], 'big-route-log.txt');
    Object.defineProperty(big, 'size', { value: 26 * 1024 * 1024 });
    const picker = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(picker, 'files', {
      value: [new File(['a'], 'scan.jpg'), new File(['b'], 'setup-driver.exe'), big],
      configurable: true,
    });
    picker.dispatchEvent(new Event('change'));
    await harness.fixture.whenStable();
    const row = (name: string) =>
      text(
        [...host.querySelectorAll('app-portal-files li')].find((li) => text(li).includes(name))!,
      );
    expect(row('setup-driver.exe')).toContain('This kind is not allowed.');
    expect(row('big-route-log.txt')).toContain('Too large: 25 MB at most.');
    expect(row('scan.jpg')).not.toMatch(/allowed|Too large/);
    button('Send request')!.click();
    for (let i = 0; i < 10 && !FakeXhr.made.length; i++) await tick();
    FakeXhr.made[0]!.answer(201, { id: FILE, name: 'scan.jpg', kind: 'image', size: 1 });
    await harness.fixture.whenStable();
    for (let i = 0; i < 5; i++) await tick();
    // Only the file it could send went; the sent request shows no row of the others.
    expect(FakeXhr.made.map((xhr) => xhr.query())).toEqual([{ name: 'scan.jpg' }]);
    expect(TestBed.inject(Router).url).toBe('/support/requests/16');
    expect(text()).not.toMatch(/setup-driver|big-route-log|Could not be sent|Too large/);
  });
  it('keeps what is typed when the customer leaves, gives it back, and drops it once sent (customer review I1)', async () => {
    const routes = {
      'POST /portal/requests': { status: 201, body: { ...REQUEST_14, number: 16 } },
      'GET /portal/requests/16': { status: 200, body: { ...REQUEST_14, number: 16 } },
    };
    const first = await open(`/support/new?product=${DEPOT.id}`, { routes });
    first.type('Title', 'Scanner beeps twice');
    first.type('Describe it', 'At the Gdańsk depot.');
    first.harness.fixture.destroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const back = await open(`/support/new?product=${DEPOT.id}`, { routes });
    expect(back.field('Title').value).toBe('Scanner beeps twice');
    expect(back.field('Describe it').value).toBe('At the Gdańsk depot.');
    back.button('Send request')!.click();
    for (let i = 0; i < 10 && TestBed.inject(Router).url !== '/support/requests/16'; i++)
      await tick();
    expect(back.calls.find((call) => call.method === 'POST')?.body).toMatchObject({
      title: 'Scanner beeps twice',
      message: 'At the Gdańsk depot.',
    });
    expect(Object.keys(sessionStorage).filter((key) => key.includes('portal-'))).toEqual([]);
  });
  it('offers the products and kinds as many across as fit, each product with its tile', async () => {
    const { harness, host } = await open('/support/new');
    const products = host.querySelector('app-radio-tiles')!;
    expect(
      [...products.querySelectorAll('.heading')].map((heading) => [
        heading.querySelector('app-project-tile')?.textContent?.trim(),
        heading.querySelector('.name')?.textContent,
      ]),
    ).toEqual([
      ['D', 'Dispatch'],
      ['DF', 'Depot floor'],
      ['YC', 'Yard check'],
    ]);
    expect(getComputedStyle(products).getPropertyValue('--radio-tiles-columns')).toContain(
      'auto-fit',
    );
    (host.querySelector(`input[value="${DISPATCH.id}"]`) as HTMLInputElement).click();
    await harness.fixture.whenStable();
    expect(host.querySelectorAll('app-radio-tiles').length).toBe(2);
  });
  it('for a company of one: nobody else will see it', async () => {
    const { text } = await open('/support/new', { me: IZA_ME });
    expect(text()).toContain('Harbor Systems answers here.');
    expect(text()).toContain('Answer on the request’s page.');
    expect(text()).not.toContain('Everyone at');
  });
  it('in a preview, opens the portal’s start instead', async () => {
    sessionStorage.setItem(
      'wilco.portal-preview',
      JSON.stringify({ company: '019aa0c0-0000-7000-8000-00000000c001', person: null }),
    );
    const { harness } = await open('/support/new', { me: PREVIEW_ME });
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/support');
  });
});

describe('A request’s page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });
  it('shows "Request 14", its state in words and the conversation oldest first, a customer’s text as Markdown', async () => {
    const { host, text } = await open('/support/requests/14');
    expect(text(host.querySelector('nav'))).toMatch(/^Requests ?Request 14$/);
    expect(host.querySelector('h1')?.textContent?.trim()).toBe(
      'Route export leaves out the last stop',
    );
    expect(text()).toContain('The team replied');
    expect(text(host.querySelector('.line'))).toContain(
      'Something is broken · opened by Marek D. on Mon 14 Dec',
    );
    const messages = [...host.querySelectorAll('app-message-entry')];
    // Lena's own message: "You".
    expect(messages.map((each) => text(each.querySelector('.head b')))).toEqual([
      'Marek D.',
      'Piotr',
      'You',
    ]);
    expect(text(host.querySelector('aside .names'))).toBe(
      'Harbor Systems and everyone at Northwind Logistics: you, Marek D., and Ola S.',
    );
    // A customer's text is the app's Markdown, as they wrote it in the description editor, its line breaks kept; their files read as links.
    expect(messages[0]!.querySelector('.prose br')).not.toBeNull();
    expect(
      getComputedStyle(messages[0]!.querySelector('app-portal-files a')!).textDecorationLine,
    ).toBe('underline');
    expect(text(messages[1]!.querySelector('.from'))).toContain('Harbor Systems');
    expect(messages[1]!.querySelector('.prose strong')?.textContent).toBe('18:00');
    expect(messages[0]!.querySelector('.prose')?.innerHTML).toContain(
      'last stop of each route.<br>We export',
    );
    expect(messages[0]!.querySelector('a')?.getAttribute('href')).toBe(
      '/api/v1/portal/files/019aa0c0-0000-7000-8000-0000000f0001',
    );
    expect(text()).toContain('Piotr replied. Write here if you need anything else.');
    expect(text()).not.toMatch(/DSP-/);
  });
  it('draws a team reply’s picture of the request, and nothing else it should not', async () => {
    const { host } = await open('/support/requests/14', {
      routes: { 'GET /portal/requests/14': { status: 200, body: PICTURE_REPLY } },
    });
    const last = [...host.querySelectorAll('app-message-entry')].at(-1)!;
    expect(last.querySelector('img')?.getAttribute('src')).toBe(`/api/v1/portal/files/${FILE}`);
    expect(last.querySelector('a[href^="javascript"]')).toBeNull();
    expect(last.querySelector('b')?.textContent).not.toBe('raw');
  });
  it('draws a picture as its thumbnail and any other file as a line with its kind’s glyph; a picture or PDF opens the viewer at the portal’s addresses', async () => {
    const { harness, host, calls } = await open('/support/requests/14', {
      routes: { 'GET /portal/requests/14': { status: 200, body: WITH_FILES } },
    });
    const [first, reply] = [...host.querySelectorAll('app-message-entry')];
    const tile = first!.querySelector<HTMLButtonElement>('button.tile')!;
    expect([
      tile.getAttribute('aria-label'),
      tile.querySelector('img')?.getAttribute('src'),
      [...first!.querySelectorAll('app-portal-files li')].map((li) => [
        li.querySelector('a, button.name')?.tagName,
        li.querySelector('a, button.name')?.textContent?.trim(),
      ]),
      first!.querySelector('app-portal-files a')?.hasAttribute('download'),
    ]).toEqual([
      'Open scanner-photo.jpg, image, 240 KB',
      `/api/v1/portal/files/${PHOTO}/thumb`,
      [
        ['BUTTON', 'route-sheet.pdf'],
        ['A', 'route-export-14-12.csv'],
      ],
      true,
    ]);
    // The reply's picture is in its text: drawn there, not again under it.
    expect(reply!.querySelector('button.tile')).toBeNull();
    expect(reply!.querySelector('app-portal-files')).toBeNull();

    tile.click();
    await harness.fixture.whenStable();
    const dialog = host.querySelector('dialog')!;
    expect([
      dialog.open,
      dialog.querySelector('.name')?.textContent,
      dialog.querySelector('img.one')?.getAttribute('src'),
      dialog.querySelector('a[download]')?.getAttribute('href'),
      dialog.textContent?.includes('Copy link'),
      dialog.textContent?.includes('Delete'),
      dialog.querySelector('.nav.next')?.getAttribute('aria-label'),
    ]).toEqual([
      true,
      'scanner-photo.jpg',
      `/api/v1/portal/files/${PHOTO}`,
      `/api/v1/portal/files/${PHOTO}/download`,
      false,
      false,
      'Next: route-sheet.pdf',
    ]);
    // The reply's picture in its text opens it too, by Enter as by a click.
    dialog.querySelector<HTMLButtonElement>('.close')!.click();
    await new Promise((done) => setTimeout(done, 150));
    await harness.fixture.whenStable();
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(tile);
    const inText = reply!.querySelector<HTMLImageElement>('.prose img')!;
    inText.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await harness.fixture.whenStable();
    expect([dialog.open, dialog.querySelector('img.one')?.getAttribute('src')]).toEqual([
      true,
      `/api/v1/portal/files/${FILE}`,
    ]);
    expect(calls.some((call) => call.path.includes('/attachments'))).toBe(false);
  });
  it('in a preview, a thumbnail and the viewer name the company', async () => {
    sessionStorage.setItem(
      'wilco.portal-preview',
      JSON.stringify({ company: '019aa0c0-0000-7000-8000-00000000c001', person: null }),
    );
    const { harness, host } = await open('/support/requests/14', {
      me: PREVIEW_ME,
      routes: { 'GET /portal/requests/14': { status: 200, body: WITH_FILES } },
    });
    const tile = host.querySelector<HTMLButtonElement>('button.tile')!;
    expect(tile.querySelector('img')?.getAttribute('src')).toMatch(
      new RegExp(`^/api/v1/portal/files/${PHOTO}/thumb\\?preview=`),
    );
    tile.click();
    await harness.fixture.whenStable();
    expect(host.querySelector('dialog img.one')?.getAttribute('src')).toMatch(
      new RegExp(`^/api/v1/portal/files/${PHOTO}\\?preview=`),
    );
  });
  it('sends a reply, then asks again', async () => {
    const { harness, text, button, type, calls } = await open('/support/requests/14', {
      routes: {
        'POST /portal/requests/14/replies': {
          status: 201,
          body: {
            ...REQUEST_14.messages[2]!,
            id: '019aa0c0-0000-7000-8000-00000000f109',
            text: 'Thanks!',
          },
        },
      },
    });
    button('Send')!.click();
    await harness.fixture.whenStable();
    expect(text()).toContain('Write your message first.');
    type('Add a message', 'Thanks!');
    button('Send')!.click();
    await harness.fixture.whenStable();
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.body)).toEqual([
      { text: 'Thanks!' },
    ]);
    expect(calls.filter((call) => call.path === '/portal/requests/14').length).toBe(2);
  });
  it('says a file of a reply it cannot send as it is chosen, too large included, and sends only the others', async () => {
    const { harness, host, text, button, type } = await open('/support/requests/14', {
      routes: {
        'POST /portal/requests/14/replies': {
          status: 201,
          body: { ...REQUEST_14.messages[2]!, id: '019aa0c0-0000-7000-8000-00000000f109' },
        },
      },
    });
    type('Add a message', 'The log is attached.');
    // Over the install's limit (minors line 323): the reply box knows it too.
    const big = new File(['c'], 'big-route-log.txt');
    Object.defineProperty(big, 'size', { value: 26 * 1024 * 1024 });
    const picker = host.querySelector<HTMLInputElement>('app-reply-box input[type="file"]')!;
    Object.defineProperty(picker, 'files', {
      value: [new File(['a'], 'route.log'), new File(['b'], 'setup-driver.exe'), big],
      configurable: true,
    });
    picker.dispatchEvent(new Event('change'));
    await harness.fixture.whenStable();
    const row = (name: string) =>
      text(
        [...host.querySelectorAll('app-reply-box app-portal-files li')].find((li) =>
          text(li).includes(name),
        )!,
      );
    expect(row('setup-driver.exe')).toContain('This kind is not allowed.');
    expect(row('big-route-log.txt')).toContain('Too large: 25 MB at most.');
    button('Send')!.click();
    for (let i = 0; i < 10 && !FakeXhr.made.length; i++) await tick();
    FakeXhr.made[0]!.answer(201, { id: FILE, name: 'route.log', kind: 'text', size: 1 });
    await harness.fixture.whenStable();
    for (let i = 0; i < 5; i++) await tick();
    expect(FakeXhr.made.map((xhr) => xhr.query())).toEqual([
      { name: 'route.log', message: expect.any(String) },
    ]);
    expect(text()).not.toMatch(/setup-driver|big-route-log|Could not be sent|Too large/);
  });
  it('keeps a reply typed when the customer leaves, gives it back, and drops it once sent (customer review I1)', async () => {
    const routes = {
      'POST /portal/requests/14/replies': {
        status: 201,
        body: { ...REQUEST_14.messages[2]!, id: '019aa0c0-0000-7000-8000-00000000f109' },
      },
    };
    const first = await open('/support/requests/14', { routes });
    first.type('Add a message', 'Van 4 again.');
    first.harness.fixture.destroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const back = await open('/support/requests/14', { routes });
    expect(back.field('Add a message').value).toBe('Van 4 again.');
    back.button('Send')!.click();
    await back.harness.fixture.whenStable();
    expect(back.calls.filter((call) => call.method === 'POST').map((call) => call.body)).toEqual([
      { text: 'Van 4 again.' },
    ]);
    expect(Object.keys(sessionStorage).filter((key) => key.includes('portal-'))).toEqual([]);
  });
  it.each([
    ['solved', '2026-12-16T09:00:00.000Z', 'Solved today.'],
    ['closed', '2026-12-15T09:00:00.000Z', 'Closed yesterday.'],
    ['solved', '2026-12-14T09:00:00.000Z', 'Solved on Mon 14 Dec.'],
  ] as const)(
    'after the week, a %s request (%s) has no box, but Raise a new request that follows it',
    async (state, finishedAt, said) => {
      const { host, text, button } = await open('/support/requests/14', {
        routes: {
          'GET /portal/requests/14': {
            status: 200,
            body: { ...REQUEST_14, state, finishedAt, closed: state === 'closed' },
          },
        },
      });
      expect(host.querySelector('textarea')).toBeNull();
      expect(text(host.querySelector('.said'))).toBe(said);
      expect(button('Raise a new request')?.getAttribute('href')).toBe(
        `/support/new?product=${DISPATCH.id}&follows=14`,
      );
    },
  );
  it('a request finished while the customer wrote says the message did not go', async () => {
    const { harness, host, text, button, type } = await open('/support/requests/14', {
      routes: {
        'POST /portal/requests/14/replies': {
          status: 409,
          body: { statusCode: 409, code: 'request_solved', message: 'Solved.' },
        },
        'GET /portal/requests/14': [
          { status: 200, body: REQUEST_14 },
          {
            status: 200,
            body: { ...REQUEST_14, state: 'solved', finishedAt: '2026-12-16T14:00:00.000Z' },
          },
        ],
      },
    });
    type('Add a message', 'One more thing');
    button('Send')!.click();
    await harness.fixture.whenStable();
    expect(host.querySelector('textarea')).toBeNull();
    expect(text()).toContain('The request was finished before your message went. It was not sent.');
  });
  // Solved-when-shipped design, "The portal": the foot reads the stamps, never the state word.
  const held = (fields: Partial<PortalRequest>) => ({
    routes: {
      'GET /portal/requests/14': {
        status: 200,
        body: { ...REQUEST_14, state: 'fixed', fixedAt: '2026-12-14T13:40:00.000Z', ...fields },
      },
    },
  });
  const FIXED =
    'The team fixed it on Mon 14 Dec. It reaches you with the next update. We email you then.';
  it('a held request reads Fixed, on its way, with the fixed sentence above the reply box', async () => {
    const { host, text } = await open('/support/requests/14', held({}));
    expect(text(host.querySelector('app-state-words'))).toBe('Fixed, on its way');
    const said = host.querySelector('.on-way')!;
    expect(text(said)).toBe(FIXED);
    expect(said.querySelector('svg path.tick')).not.toBeNull();
    const box = host.querySelector('app-reply-box')!;
    expect(said.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(text()).toContain('Piotr replied. Write here if you need anything else.');
    expect(text()).not.toMatch(/Solved|1\.1|DSP-|release/);
  });
  it('a held request promises no email on an install that sends none', async () => {
    const { host, text } = await open('/support/requests/14', {
      ...held({}),
      me: { ...LENA_ME, mail: false },
    });
    expect(text(host.querySelector('.on-way'))).toBe(
      'The team fixed it on Mon 14 Dec. It reaches you with the next update.',
    );
    expect(text()).not.toMatch(/email/i);
  });
  it('keeps the fixed sentence while the customer’s message waits, the pill With the team', async () => {
    const { host, text } = await open('/support/requests/14', held({ state: 'with_team' }));
    expect(text(host.querySelector('app-state-words'))).toBe('With the team');
    expect(text(host.querySelector('.on-way'))).toBe(FIXED);
    expect(host.querySelector('textarea')).not.toBeNull();
  });
  it('a request written on while held and then shipped says Solved, not Closed, under the pill With the team', async () => {
    const { host, text } = await open(
      '/support/requests/14',
      held({ state: 'with_team', fixedAt: null, finishedAt: '2026-12-16T10:00:00.000Z' }),
    );
    expect(text(host.querySelector('app-state-words'))).toBe('With the team');
    expect(host.querySelector('textarea')).toBeNull();
    expect(host.querySelector('.on-way')).toBeNull();
    expect(text(host.querySelector('.foot .said'))).toBe('Solved today.');
  });
  it('a won’t-do request reads Closed by its stamp', async () => {
    const { host, text } = await open(
      '/support/requests/14',
      held({
        state: 'closed',
        fixedAt: null,
        finishedAt: '2026-12-16T10:00:00.000Z',
        closed: true,
      }),
    );
    expect(text(host.querySelector('.foot .said'))).toBe('Closed today.');
  });
  // A week to answer (solved-when-shipped design, "The portal (Lena P.)"): the box stays while writeUntil is set, with the week's words.
  const week = (fields: Partial<PortalRequest>) => ({
    routes: {
      'GET /portal/requests/14': {
        status: 200,
        body: {
          ...REQUEST_14,
          state: 'solved',
          finishedAt: '2026-12-14T15:00:00.000Z',
          writeUntil: '2026-12-21',
          ...fields,
        },
      },
    },
  });
  it('a solved request keeps its box for the week, says the update and the last day', async () => {
    const { host, text } = await open('/support/requests/14', week({ withUpdate: true }));
    expect(text(host.querySelector('app-state-words'))).toBe('Solved');
    expect(text(host.querySelector('.week'))).toBe(
      'Solved on Mon 14 Dec. The fix came with that day’s update.',
    );
    expect(host.querySelector('textarea')).not.toBeNull();
    expect(text(host.querySelector('app-reply-box'))).toContain(
      'Still something wrong? Tell us here until Mon 21 Dec. The team gets it back.',
    );
    // The day never wraps inside itself (review cs1 minor 1: "until Mon 21" / "Dec." at 390).
    expect(host.querySelector('app-reply-box')?.textContent).toContain(
      'until Mon\u00a021\u00a0Dec.',
    );
    expect(text()).not.toContain('Raise a new request');
  });
  it.each([
    [false, 'Solved today.'],
    [true, 'Solved today. The fix came with today’s update.'],
  ])('told today (by a ship: %s) says %s', async (withUpdate, said) => {
    const { host, text } = await open(
      '/support/requests/14',
      week({ finishedAt: '2026-12-16T09:00:00.000Z', withUpdate }),
    );
    expect(text(host.querySelector('.week'))).toBe(said);
  });
  it('a closed one asks for questions until its last day', async () => {
    const { host, text } = await open(
      '/support/requests/14',
      week({
        state: 'closed',
        closed: true,
        finishedAt: '2026-12-15T09:00:00.000Z',
        writeUntil: '2026-12-22',
      }),
    );
    expect(text(host.querySelector('.week'))).toBe('Closed yesterday.');
    expect(text(host.querySelector('app-reply-box'))).toContain(
      'Questions about it? Tell us here until Tue 22 Dec.',
    );
    expect(text()).not.toContain('The team gets it back');
  });
  it('after writing, the pill is With the team and the box says the team has the message', async () => {
    const { host, text } = await open(
      '/support/requests/14',
      week({ state: 'with_team', withUpdate: true }),
    );
    expect(text(host.querySelector('app-state-words'))).toBe('With the team');
    expect(host.querySelector('.week')).toBeNull();
    expect(text(host.querySelector('app-reply-box'))).toContain(
      'The team has your message. You can write here until Mon 21 Dec.',
    );
  });
  it('the preview shows the same words without the box', async () => {
    sessionStorage.setItem(
      'wilco.portal-preview',
      JSON.stringify({ company: '019aa0c0-0000-7000-8000-00000000c001', person: null }),
    );
    const { host, text } = await open('/support/requests/14', {
      me: PREVIEW_ME,
      ...week({ withUpdate: true }),
    });
    expect(host.querySelector('textarea')).toBeNull();
    expect(text(host.querySelector('.week'))).toBe(
      'Solved on Mon 14 Dec. The fix came with that day’s update.',
    );
    expect(text(host.querySelector('.foot'))).toBe(
      'Still something wrong? Tell us here until Mon 21 Dec. The team gets it back.',
    );
    expect(text()).not.toContain('Raise a new request');
  });
  it('in a preview: no box and no Raise a new request', async () => {
    sessionStorage.setItem(
      'wilco.portal-preview',
      JSON.stringify({ company: '019aa0c0-0000-7000-8000-00000000c001', person: null }),
    );
    const { host, text } = await open('/support/requests/14', { me: PREVIEW_ME });
    expect(host.querySelector('textarea')).toBeNull();
    expect(text()).not.toContain('Raise a new request');
  });
  it('for a company of one: “you” opened it, and only the organisation sees it besides', async () => {
    const { host, text } = await open('/support/requests/14', {
      me: IZA_ME,
      routes: {
        'GET /portal/requests/14': {
          status: 200,
          body: { ...REQUEST_14, raisedBy: 'Iza K.', raisedByYou: true, kind: null },
        },
      },
    });
    expect(text(host.querySelector('.line'))).toContain('Opened by you on Mon 14 Dec');
    expect(text(host.querySelector('aside .names'))).toBe('Only you and Harbor Systems.');
  });
  it('names the request it follows, a time as its messages write it, and whose message the team has (customer review M2, M5; design review minor 7)', async () => {
    const { host, text } = await open('/support/requests/14', {
      routes: {
        'GET /portal/requests/14': {
          status: 200,
          body: {
            ...REQUEST_14,
            state: 'with_team',
            follows: 6,
            messages: [{ ...REQUEST_14.messages[0]!, at: '2026-12-16T09:05:00.000Z' }],
          },
        },
      },
    });
    const line = host.querySelector('.line')!;
    const at = new Date('2026-12-16T09:05:00.000Z');
    const pad = (value: number) => String(value).padStart(2, '0');
    expect(text(line)).toContain(
      `Something is broken · opened by Marek D. today at ${pad(at.getHours())}:${pad(at.getMinutes())} · follows request 6`,
    );
    expect(line.querySelector('a')?.getAttribute('href')).toBe('/support/requests/6');
    // Marek wrote last, not Lena who reads it.
    expect(text()).toContain('The team has Marek D.’s last message. Add anything that helps.');
  });
  it('a number that is not the company’s is not found', async () => {
    const { host } = await open('/support/requests/99');
    expect(host.querySelector('h1')?.textContent).toBe('Request not found');
  });
});

describe('portalMarkdown', () => {
  it('keeps links to web and mail addresses only, with no referrer', () => {
    const html = portalMarkdown(
      '[a](https://x.example) [b](mailto:a@x.example) [c](javascript:alert(1)) [d](/projects)',
    );
    expect(html).toContain('<a href="https://x.example" rel="noopener noreferrer">a</a>');
    expect(html).toContain('<a href="mailto:a@x.example" rel="noopener noreferrer">b</a>');
    expect(html).not.toContain('javascript');
    expect(html).not.toContain('/projects');
  });
  it('draws a picture only of the request’s files, with the preview when given', () => {
    expect(
      portalMarkdown(
        `![x](/api/v1/portal/files/${FILE}) ![y](https://evil.example/y.png)`,
        (id) => `/f/${id}?preview=1`,
      ),
    ).toBe(
      `<p><img src="/f/${FILE}?preview=1" alt="x" loading="lazy" class="wl-file" role="button" tabindex="0" aria-label="Open x"> y</p>\n`,
    );
  });
  it('turns raw HTML into text and a heading into strong text', () => {
    expect(portalMarkdown('# Hi\n<script>x</script>')).toBe(
      '<p><strong>Hi</strong></p>\n&lt;script&gt;x&lt;/script&gt;',
    );
  });
});
