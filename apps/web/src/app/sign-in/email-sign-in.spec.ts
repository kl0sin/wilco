import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeServer, type Reply } from '../api/testing';
import { SessionStore } from '../session/session.store';
import { LinkPage } from './link-page';
import { LEAVE_APP } from './sign-in-flow';
import { SignInPage } from './sign-in-page';

// The team's sign-in by email (email sign-in design; email-sign-in prototype, look A): the sign-in page's email way and what comes of a link, and the page a link opens.
const methods = (email: boolean, google = true, dev = false) => ({
  status: 200,
  body: { google, email, dev },
});

async function open(url: string, routes: Record<string, Reply> = {}) {
  const server = fakeServer({
    'GET /auth/methods': methods(true),
    'GET /portal/hello': {
      status: 200,
      body: { organisation: 'Harbor Systems', mail: true, teamMail: true },
    },
    'POST /api/auth/sign-in/magic-link': { status: 200, body: { status: true } },
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const leave = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: LEAVE_APP, useValue: leave },
      {
        provide: SessionStore,
        useValue: { status: signal('signedOut'), customer: () => false, refresh: vi.fn() },
      },
      provideRouter([
        { path: 'sign-in', component: SignInPage },
        { path: 'sign-in/link', component: LinkPage },
        { path: '**', children: [] },
      ]),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await harness.fixture.whenStable();
  const host = () => harness.routeNativeElement as HTMLElement;
  const text = () => host().textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const heading = () => host().querySelector('h1');
  const field = (name = 'email') => host().querySelector<HTMLInputElement>(`input[name="${name}"]`);
  const press = async (name: string) => {
    [...host().querySelectorAll('button')]
      .find((each) => each.textContent?.trim() === name)!
      .click();
    await harness.fixture.whenStable();
  };
  const posted = () =>
    server.calls.filter(({ method }) => method === 'POST').map(({ path, body }) => [path, body]);
  return { host, text, heading, field, press, posted, leave };
}
const ASK = '/api/auth/sign-in/magic-link';

describe('the sign-in page with links by email', () => {
  afterEach(() => vi.restoreAllMocks());

  it('offers the link first, then Google, and says what it is', async () => {
    const { host, text, field } = await open('/sign-in');
    expect(host().querySelector('.wl-lead, [lead]')?.textContent?.trim()).toBe(
      'We email you a link. No password.',
    );
    expect(host().querySelector(`label[for="${field()?.id}"]`)?.textContent?.trim()).toBe('Email');
    expect(text()).toMatch(/Email me a link\s*or\s*Continue with Google/);
  });

  it('offers the link alone where it is the one way in', async () => {
    const { text, field } = await open('/sign-in', { 'GET /auth/methods': methods(true, false) });
    expect(field()).not.toBeNull();
    expect(text()).not.toMatch(/Google| or /);
  });

  it('keeps today’s page while it is off', async () => {
    const { text, field } = await open('/sign-in', { 'GET /auth/methods': methods(false) });
    expect(text()).toContain('Sign in with your Google account.');
    expect([field(), text().includes('link')]).toEqual([null, false]);
  });

  it('asks for an address, with the page to come back to, and says the same whatever it is', async () => {
    const { host, text, heading, field, press, posted } = await open(
      '/sign-in?next=%2Fprojects%2FDSP',
    );
    for (const value of ['', 'anna@']) {
      field()!.value = value;
      await press('Email me a link');
      expect(text()).toContain('Type an email address.');
      expect(document.activeElement).toBe(field());
    }
    expect(posted()).toEqual([]);
    field()!.value = ' anna@example.com ';
    await press('Email me a link');
    expect(posted()).toEqual([[ASK, { email: 'anna@example.com', callbackURL: '/projects/DSP' }]]);
    expect(heading()?.textContent).toBe('Check your email');
    expect(document.activeElement).toBe(heading());
    expect(text()).toContain(
      'If anna@example.com may use this wilco, a link is on its way. It works once, for 15 minutes.',
    );
    expect(host().querySelectorAll('app-beacon-backdrop .arrive')).toHaveLength(1);
    await press('Use another address');
    expect([heading()?.textContent, field()?.value]).toEqual(['Sign in', '']);
    expect(document.activeElement).toBe(heading());
  });

  it('says so when the link could not be sent, and keeps the address', async () => {
    const { host, field, press } = await open('/sign-in', {
      [`POST ${ASK}`]: { status: 429, body: {} },
    });
    field()!.value = 'anna@example.com';
    await press('Email me a link');
    expect(host().querySelector('[role="alert"]')?.textContent).toBe(
      'The link could not be sent. Try again.',
    );
    expect(field()?.value).toBe('anna@example.com');
  });

  it('sends a new link from an expired one, to its address', async () => {
    const { text, heading, field, press, posted } = await open(
      '/sign-in?state=expired&as=anna@example.com',
    );
    expect(heading()?.textContent).toBe('This link has expired');
    expect(text()).toContain(
      'A link works once, and only for a short time. Send yourself a new one.',
    );
    expect(field()?.value).toBe('anna@example.com');
    await press('Email me a link');
    expect(posted()).toEqual([[ASK, { email: 'anna@example.com', callbackURL: '/' }]]);
    expect(heading()?.textContent).toBe('Check your email');
  });

  it('shows the ways in, not a form for a new link, where links are off', async () => {
    const { heading, field } = await open('/sign-in?state=expired&as=anna@example.com', {
      'GET /auth/methods': methods(false),
    });
    expect([heading()?.textContent, field()]).toEqual(['Sign in', null]);
  });

  it('says an address may not sign in, and lets another be used', async () => {
    const { text, heading, press } = await open('/sign-in?state=blocked');
    expect(heading()?.textContent).toBe('This address cannot sign in');
    expect(text()).toContain('Ask an Owner or Admin to let this address in.');
    await press('Use another address');
    expect(heading()?.textContent).toBe('Sign in');
    expect(TestBed.inject(Router).url).toBe('/sign-in');
  });

  it.each([
    [true, 'This address signs in with a link by email.'],
    [false, 'This address is tied to another way to sign in. Ask whoever runs your wilco.'],
  ])('explains an address tied to another way in, links on: %s', async (email, sentence) => {
    const { host } = await open('/sign-in?error=account_not_linked', {
      'GET /auth/methods': methods(email),
    });
    expect(host().querySelector('[role="alert"]')?.textContent).toBe(sentence);
  });
});

describe('the page a team member’s link opens', () => {
  const LINK = '/sign-in/link?token=t1&as=anna%40example.com&next=%2Fprojects%2FDSP';
  const CLICK = '/sign-in/link';
  const done = { [`POST ${CLICK}`]: { status: 204 } };
  afterEach(() => vi.restoreAllMocks());

  it('signs in only on the click, then loads the page the link names afresh', async () => {
    const { text, heading, field, press, posted, leave } = await open(LINK, done);
    expect(heading()?.textContent).toBe('Sign in to Harbor Systems');
    expect(text()).toContain('As anna@example.com');
    expect([field('name'), posted()]).toEqual([null, []]);
    await press('Sign in');
    // The address the page shows goes with the token: the server refuses one that is not the link's.
    expect(posted()).toEqual([[CLICK, { token: 't1', as: 'anna@example.com' }]]);
    expect(leave.mock.calls).toEqual([['/projects/DSP']]);
  });

  it('asks somebody new for a name', async () => {
    const { text, heading, field, press, posted, leave } = await open(
      '/sign-in/link?token=t1&as=ewa.n%40example.com&new=1',
      done,
    );
    expect(heading()?.textContent).toBe('Join Harbor Systems');
    expect(text()).toContain('You sign in as ewa.n@example.com');
    field('name')!.value = '  ';
    await press('Join');
    expect(text()).toContain('Type your name.');
    expect([document.activeElement, posted()]).toEqual([field('name'), []]);
    field('name')!.value = ' Ewa N. ';
    await press('Join');
    expect(posted()).toEqual([[CLICK, { token: 't1', as: 'ewa.n@example.com', name: 'Ewa N.' }]]);
    expect(leave.mock.calls).toEqual([['/']]);
  });

  it('asks for the name when the server does, on the same link', async () => {
    const { heading, field, press, leave } = await open(LINK, {
      [`POST ${CLICK}`]: { status: 400, body: { code: 'name_required' } },
    });
    await press('Sign in');
    expect(heading()?.textContent).toBe('Join Harbor Systems');
    expect(document.activeElement).toBe(field('name'));
    expect(leave).not.toHaveBeenCalled();
  });

  // Review focus 5.
  it.each(['https%3A%2F%2Fevil.example', '%2F%2Fevil.example', '%2F%5Cevil.example', '%2Fsign-in'])(
    'opens the app’s start for next=%s',
    async (next) => {
      const { press, leave } = await open(`/sign-in/link?token=t1&next=${next}`, done);
      await press('Sign in');
      expect(leave.mock.calls).toEqual([['/']]);
    },
  );

  it.each([
    [
      400,
      'link_expired',
      '/sign-in?state=expired&as=anna@example.com&next=%2Fprojects%2FDSP',
      'This link has expired',
    ],
    [
      403,
      'cannot_sign_in',
      '/sign-in?state=blocked&next=%2Fprojects%2FDSP',
      'This address cannot sign in',
    ],
    [404, 'not_found', '/sign-in?next=%2Fprojects%2FDSP', 'Sign in'],
  ])(
    'takes a refused link (%i %s) back to the sign-in with its state',
    async (status, code, url, heading) => {
      const page = await open(LINK, { [`POST ${CLICK}`]: { status, body: { code } } });
      await page.press('Sign in');
      expect(TestBed.inject(Router).url).toBe(url);
      expect(page.heading()?.textContent).toBe(heading);
    },
  );

  it('stays, and says so, when the server does not answer properly', async () => {
    const { host, press } = await open(LINK, { [`POST ${CLICK}`]: { status: 502, body: {} } });
    await press('Sign in');
    expect(host().querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Could not sign in. Check your connection and try again.',
    );
  });
});
