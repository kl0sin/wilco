import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeServer, type Call, type Reply } from '../api/testing';
import { PortalLinkPage } from './link-page';
import { PORTAL_LOAD } from './portal.client';
import { PortalSignInPage, portalNext } from './sign-in-page';

const HELLO = { status: 200, body: { organisation: 'Harbor Systems', mail: true } };

async function open(url: string, routes: Record<string, Reply> = {}) {
  const server = fakeServer({
    'GET /portal/hello': HELLO,
    'POST /api/auth/sign-in/magic-link': { status: 200, body: { status: true } },
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const load = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: PORTAL_LOAD, useValue: load },
      provideRouter([
        { path: 'support/sign-in', component: PortalSignInPage },
        { path: 'support/sign-in/link', component: PortalLinkPage },
        { path: '**', children: [] },
      ]),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await harness.fixture.whenStable();
  const host = () => harness.routeNativeElement as HTMLElement;
  const text = () => host().textContent?.replace(/\s+/g, ' ').trim() ?? '';
  return { harness, host, text, calls: server.calls, load };
}
const button = (host: HTMLElement, name: string) =>
  [...host.querySelectorAll('button')].find((each) => each.textContent?.trim() === name)!;
const linkAsked = (calls: Call[]) =>
  calls.filter((call) => call.path === '/api/auth/sign-in/magic-link').map((call) => call.body);

describe('the portal’s sign-in', () => {
  afterEach(() => vi.restoreAllMocks());
  it('asks for an address, names the organisation, and leads team members to their own sign-in', async () => {
    const { host, text } = await open('/support/sign-in');
    expect(host().querySelector('h1')?.textContent).toBe('Sign in');
    expect(text()).toContain('Harbor Systems Support');
    expect(text()).toContain(
      'Type your work address. We email you a link to sign in. No password.',
    );
    const team = [...host().querySelectorAll('a')].find((a) =>
      a.textContent?.includes('Team members'),
    );
    expect(team?.getAttribute('href')).toBe('/sign-in');
    // A plain link, not the router's: the team's app loads afresh and reads its own session.
    let routed: boolean | undefined;
    const stop = (event: Event) => {
      routed = event.defaultPrevented;
      event.preventDefault();
    };
    document.addEventListener('click', stop);
    team!.click();
    document.removeEventListener('click', stop);
    expect(routed).toBe(false);
    expect(text()).toContain('Runs on wilco');
  });
  it('does not name Google to team members where they have links by email', async () => {
    const { text } = await open('/support/sign-in', {
      'GET /portal/hello': { status: 200, body: { ...HELLO.body, teamMail: true } },
    });
    expect(text()).toContain('Team members: sign in');
    expect(text()).not.toContain('Google');
  });
  it('refuses a blank or malformed address beside the field, and focuses it', async () => {
    const { harness, host, calls } = await open('/support/sign-in');
    const input = host().querySelector('input')!;
    for (const value of ['', 'lena@']) {
      input.value = value;
      button(host(), 'Send me a link').click();
      await harness.fixture.whenStable();
      expect(host().querySelector('.wl-error')?.textContent?.trim()).toBe('Type an email address.');
      expect(document.activeElement).toBe(input);
    }
    expect(linkAsked(calls)).toEqual([]);
  });
  it('sends a link with the page to come back to, and says the same whatever the address', async () => {
    const { harness, host, text, calls } = await open(
      '/support/sign-in?next=%2Fsupport%2Frequests%2F14',
    );
    host().querySelector('input')!.value = 'lena@northwind.example';
    button(host(), 'Send me a link').click();
    await harness.fixture.whenStable();
    expect(linkAsked(calls)).toEqual([
      { email: 'lena@northwind.example', callbackURL: '/support/requests/14' },
    ]);
    expect(host().querySelector('h1')?.textContent).toBe('Check your email');
    expect(text()).toContain(
      'If lena@northwind.example may use Harbor Systems’ support, a link is on its way. It works once, for 15 minutes.',
    );
    button(host(), 'Use another address').click();
    await harness.fixture.whenStable();
    expect(host().querySelector('h1')?.textContent).toBe('Sign in');
  });
  it('is busy while the link is on its way', async () => {
    const { harness, host } = await open('/support/sign-in');
    let answer: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise((done) => (answer = done)));
    host().querySelector('input')!.value = 'lena@northwind.example';
    const send = button(host(), 'Send me a link');
    send.click();
    harness.fixture.detectChanges();
    expect(send.getAttribute('aria-busy')).toBe('true');
    answer(new Response('{}'));
    await harness.fixture.whenStable();
    expect(host().querySelector('h1')?.textContent).toBe('Check your email');
  });
  it.each([
    [
      'expired',
      'This link has expired',
      'A link works once, for 15 minutes. Send yourself a new one.',
    ],
    [
      'blocked',
      'This address cannot sign in',
      'Ask your contact at Harbor Systems to let you in again.',
    ],
  ])('shows a %s link’s state in its words', async (state, heading, words) => {
    const { host, text } = await open(
      `/support/sign-in?state=${state}&as=lena%40northwind.example`,
    );
    expect(host().querySelector('h1')?.textContent).toBe(heading);
    expect(text()).toContain(words);
    if (state === 'expired')
      expect(host().querySelector('input')?.value).toBe('lena@northwind.example');
  });
  // An install without mail sends no link (minors round 3): the page says so, with no form to send one, whatever the state; after an expired link, of a new one (review-phone minor 6).
  it.each([
    [
      '/support/sign-in',
      'Sign in',
      'We cannot email you a link yet. Ask your contact at Harbor Systems.',
    ],
    [
      '/support/sign-in?state=expired&as=lena%40northwind.example',
      'This link has expired',
      'We cannot email you a new link. Ask your contact at Harbor Systems.',
    ],
  ])('offers no link when the install sends no mail: %s', async (url, heading, said) => {
    const { host, text, calls } = await open(url, {
      'GET /portal/hello': { status: 200, body: { organisation: 'Harbor Systems', mail: false } },
    });
    expect(host().querySelector('h1')?.textContent).toBe(heading);
    expect(text()).toContain(said);
    expect(text()).not.toContain('We email you');
    expect([host().querySelector('form'), linkAsked(calls)]).toEqual([null, []]);
  });
  it('keeps only a portal page to come back to', () => {
    expect(
      ['/support/requests/14', '/support', '/projects/DSP', '//evil.example', null].map(portalNext),
    ).toEqual(['/support/requests/14', '/support', null, null, null]);
  });
});

describe('the page a sign-in link opens', () => {
  afterEach(() => vi.restoreAllMocks());
  const LINK =
    '/support/sign-in/link?token=t1&as=lena%40northwind.example&next=%2Fsupport%2Frequests%2F14';
  it('signs in only on the click, then loads the page the link names afresh', async () => {
    const { harness, host, text, calls, load } = await open(LINK, {
      'POST /portal/sign-in': { status: 200, body: { next: '/support/requests/14' } },
    });
    expect(host().querySelector('h1')?.textContent).toBe('Sign in to Harbor Systems’ support');
    expect(text()).toContain('As lena@northwind.example.');
    expect(text()).toContain('Not you, or did not ask for it? Close this page; nothing happens.');
    expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
    button(host(), 'Sign in').click();
    await harness.fixture.whenStable();
    expect(calls.filter((call) => call.method === 'POST')).toEqual([
      {
        method: 'POST',
        path: '/portal/sign-in',
        body: { token: 't1', as: 'lena@northwind.example', next: '/support/requests/14' },
      },
    ]);
    expect(load.mock.calls).toEqual([['/support/requests/14']]);
  });
  it('never loads a page off the portal, whatever the answer names', async () => {
    const { harness, host, load } = await open(LINK, {
      'POST /portal/sign-in': { status: 200, body: { next: 'https://evil.example/support' } },
    });
    button(host(), 'Sign in').click();
    await harness.fixture.whenStable();
    expect(load.mock.calls).toEqual([['/support']]);
  });
  it.each([
    [
      400,
      'link_expired',
      '/support/sign-in?state=expired&as=lena@northwind.example&next=%2Fsupport%2Frequests%2F14',
    ],
    [403, 'cannot_sign_in', '/support/sign-in?state=blocked&next=%2Fsupport%2Frequests%2F14'],
  ])(
    'takes a refused link (%i %s) back to the sign-in with its state',
    async (status, code, url) => {
      const { harness, host } = await open(LINK, {
        'POST /portal/sign-in': { status, body: { statusCode: status, code, message: code } },
      });
      button(host(), 'Sign in').click();
      await harness.fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe(url);
    },
  );
});
