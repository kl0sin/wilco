import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { Toasts } from '../toasts/toasts';
import { NOW } from '../ui/format/now';
import { ConnectPage, USE_KEY, WATCH_EVERY_MS, WATCH_FOR_MS } from './connect-page';
import { FLT, MCP_URL, NOW_ISO, SECRET, list, signInList, token } from './testing';
import { CLI_PACKAGE } from './snippets';
import { TokenForm } from './token-form';

const FAILED: Reply = {
  status: 500,
  body: { statusCode: 500, code: 'internal_server_error', message: 'Internal server error' },
};
const revokePath = (id: string) => `POST /tokens/${token(id).id}/revoke`;
const revoked = (id: string) => ({ status: 200, body: token(id, { revokedAt: NOW_ISO }) });

async function render(routes: Parameters<typeof fakeServer>[0], url?: string) {
  const server = fakeServer({ 'GET /projects': { status: 200, body: [FLT] }, ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: NOW, useValue: () => new Date(NOW_ISO) },
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      { provide: Clipboard, useValue: { copy: () => true } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  if (url) await TestBed.inject(Router).navigateByUrl(url);
  const toasts = TestBed.createComponent(Toasts);
  const fixture = TestBed.createComponent(ConnectPage);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    toasts.detectChanges();
    await fixture.whenStable();
  };
  await settle();
  const text = (selector: string) =>
    [...el.querySelectorAll(selector)].map((node) => node.textContent?.replace(/\s+/g, ' ').trim());
  const button = (name: string, root: ParentNode = el) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => node.textContent?.replace(/\s+/g, ' ').trim() === name,
    );
  const dialogButton = (name: string) =>
    button(name, document.querySelector('[role="dialog"]') ?? document);
  const rows = () => [...el.querySelectorAll<HTMLElement>('app-connection-list:not([ended]) li')];
  const toast = () => toasts.nativeElement as HTMLElement;
  return { fixture, el, server, settle, text, button, dialogButton, rows, toast };
}

/** Revokes the row's token through the dialog. */
async function revokeRow(page: Awaited<ReturnType<typeof render>>, row: HTMLElement | undefined) {
  row?.querySelector('button')?.click();
  await page.settle();
  page.dialogButton('Revoke')?.click();
  await page.settle();
}

describe('ConnectPage', () => {
  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem('wilco.connect.client');
    localStorage.removeItem(USE_KEY);
    vi.restoreAllMocks();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('says "Loading your connections…" while the answer is on its way, then shows the rows', async () => {
    let answer: (reply: Response) => void = () => undefined;
    const server = fakeServer({
      'GET /tokens': list(token('d1')),
      'GET /projects': { status: 200, body: [FLT] },
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
      String(input).endsWith('/tokens')
        ? new Promise<Response>((resolve) => (answer = resolve))
        : server.fetch(input, init),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: NOW, useValue: () => new Date(NOW_ISO) },
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const fixture = TestBed.createComponent(ConnectPage);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="status"]')?.textContent?.trim()).toBe(
      'Loading your connections…',
    );
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    answer(await server.fetch('/api/v1/tokens'));
    await fixture.whenStable();
    expect(el.querySelector('[role="status"]')).toBeNull();
    expect(el.querySelectorAll('app-connection-list li')).toHaveLength(1);
  });

  it('says the tokens could not be loaded and tries again', async () => {
    const page = await render({ 'GET /tokens': [FAILED, list(token('d1'))] });
    expect(page.text('[role="alert"]')).toEqual(['Your connections could not be loaded.']);
    page.button('Try again')?.click();
    await page.settle();
    expect([page.text('[role="alert"]'), page.rows().length]).toEqual([[], 1]);
  });

  it('says no assistant is connected yet, with the ended tokens under it when there are some', async () => {
    const page = await render({
      'GET /tokens': list(token('e1', { revokedAt: '2026-11-20T09:00:00.000Z' })),
    });
    expect(page.text('.rail-area .none')).toEqual(['No assistant is connected yet.']);
    expect(page.rows()).toHaveLength(0);
    const ended = page.button('Ended connections');
    expect(ended?.getAttribute('aria-expanded')).toBe('false');
    ended?.click();
    await page.settle();
    expect(page.text('app-connection-list[ended] li')[0]).toContain('Revoked 20 Nov');
    expect(page.el.querySelector('app-connection-list[ended] button')).toBeNull();
  });

  it('offers Create token in the token way, and the cap sentence there at 20', async () => {
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    const page = await render({
      'GET /tokens': list(...Array.from({ length: 20 }, (_, i) => token(hex(i + 16)))),
    });
    expect(page.button('Create token')).toBeUndefined();
    expect(page.text('.token-area .cap')).toEqual([
      'You have 20 active tokens. Revoke one to create another.',
    ]);
    TestBed.resetTestingModule();
    const fewer = await render({ 'GET /tokens': list(token('d1')) });
    expect(fewer.el.querySelector('.token-area .create-token')?.textContent?.trim()).toBe(
      'Create token',
    );
  });

  it('revokes after the confirm dialog, says so in a done toast and moves focus to the next row', async () => {
    const page = await render({
      'GET /tokens': list(token('d1'), token('d2', { name: 'Codex, Fleet only' }), token('d3')),
      [revokePath('d2')]: revoked('d2'),
    });
    const second = page.rows()[1];
    second?.querySelector('button')?.click();
    await page.settle();
    expect(document.querySelector('[role="dialog"] h2')?.textContent?.trim()).toBe(
      'Revoke “Codex, Fleet only”?',
    );
    page.dialogButton('Revoke')?.click();
    await page.settle();
    expect(page.rows()).toHaveLength(2);
    expect(page.toast().querySelector('[role="status"]')?.textContent).toContain(
      'Revoked “Codex, Fleet only”',
    );
    expect(document.activeElement).toBe(page.rows()[1]?.querySelector('button'));
  });

  it('moves focus to the previous row when the last row goes, and to the rail’s heading when none is left', async () => {
    const page = await render({
      'GET /tokens': list(token('d1'), token('d2')),
      [revokePath('d2')]: revoked('d2'),
      [revokePath('d1')]: revoked('d1'),
    });
    await revokeRow(page, page.rows()[1]);
    expect(document.activeElement).toBe(page.rows()[0]?.querySelector('button'));
    await revokeRow(page, page.rows()[0]);
    expect(page.rows()).toHaveLength(0);
    expect(document.activeElement?.textContent?.trim()).toBe('Your connections');
    expect(document.activeElement?.tagName).toBe('H2');
  });

  it('keeps everything and says so when the revoke fails', async () => {
    const page = await render({
      'GET /tokens': list(token('d1')),
      [revokePath('d1')]: FAILED,
    });
    const revoke = page.rows()[0]?.querySelector('button');
    await revokeRow(page, page.rows()[0]);
    expect(page.rows()).toHaveLength(1);
    expect(page.toast().querySelector('[role="alert"]')?.textContent).toContain(
      'It was not revoked. Try again.',
    );
    expect(document.activeElement).toBe(revoke);
  });

  it('revokes one token at a time: while one is on its way, another Revoke opens no dialog', async () => {
    const page = await render({
      'GET /tokens': list(token('d1'), token('d2')),
      [revokePath('d1')]: revoked('d1'),
    });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const reply = page.server.fetch(input, init);
      if (init?.method === 'POST') await gate;
      return reply;
    });
    page.rows()[0]?.querySelector('button')?.click();
    await page.fixture.whenStable();
    page.dialogButton('Revoke')?.click();
    await new Promise((resolve) => setTimeout(resolve));
    page.rows()[1]?.querySelector('button')?.click();
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    release();
    await page.settle();
    expect(page.server.calls.filter((call) => call.method === 'POST')).toHaveLength(1);
    expect(page.rows()).toHaveLength(1);
  });

  it('does nothing when the dialog is cancelled', async () => {
    const page = await render({ 'GET /tokens': list(token('d1')) });
    page.rows()[0]?.querySelector('button')?.click();
    await page.settle();
    page.dialogButton('Cancel')?.click();
    await page.settle();
    expect(page.rows()).toHaveLength(1);
    expect(page.server.calls.filter((call) => call.method === 'POST')).toEqual([]);
  });

  // Connect and people design: the sidebar's row sends until the first connection, and learns of it from the page without a reload.
  describe('the session after a first connection', () => {
    async function visit(...items: ReturnType<typeof token>[]) {
      const me = vi
        .fn()
        .mockResolvedValueOnce({ ...ANNA, assistantConnected: false })
        .mockResolvedValue({ ...ANNA, assistantConnected: true });
      const server = fakeServer({
        'GET /tokens': list(...items),
        'GET /projects': { status: 200, body: [FLT] },
      });
      vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: NOW, useValue: () => new Date(NOW_ISO) },
          { provide: SessionClient, useValue: { me } },
        ],
      });
      const session = TestBed.inject(SessionStore);
      await session.load();
      const fixture = TestBed.createComponent(ConnectPage);
      await fixture.whenStable();
      await fixture.whenStable();
      return { me, session };
    }

    it('reads the session again once, when a sign-in or a used token is in the list', async () => {
      const signIn = await visit(
        token('a1', { kind: 'sign-in', clientName: 'Claude Code (wilco)' }),
      );
      expect(signIn.me).toHaveBeenCalledTimes(2);
      expect(signIn.session.assistantConnected()).toBe(true);
      TestBed.resetTestingModule();
      const used = await visit(token('b1', { lastUsedAt: NOW_ISO, revokedAt: NOW_ISO }));
      expect(used.me).toHaveBeenCalledTimes(2);
    });

    it('leaves the session alone while no assistant has connected', async () => {
      const { me, session } = await visit(token('c1'));
      expect(me).toHaveBeenCalledTimes(1);
      expect(session.assistantConnected()).toBe(false);
    });
  });

  it('has exactly one h1 in every state', async () => {
    for (const reply of [FAILED, list(), list(token('d1'))]) {
      TestBed.resetTestingModule();
      const page = await render({ 'GET /tokens': reply });
      expect(page.text('h1')).toEqual(['Connect your assistant']);
    }
  });

  describe('creating a token', () => {
    const CREATED = token('d9', { name: 'Codex, Fleet only' });
    const createdReply: Reply = { status: 201, body: { token: CREATED, secret: SECRET } };

    /** Opens the form in the token way, names the token and sends it. */
    async function createOne(page: Awaited<ReturnType<typeof render>>) {
      page.button('Create token')?.click();
      await page.settle();
      const form = page.el.querySelector('form') as HTMLFormElement;
      const name = form.querySelector('input[name="name"]') as HTMLInputElement;
      name.value = 'Codex, Fleet only';
      name.dispatchEvent(new Event('input'));
      await page.settle();
      form.requestSubmit();
      await page.settle();
      return form;
    }
    const holdsSecret = (page: Awaited<ReturnType<typeof render>>) =>
      page.el.innerHTML.includes(SECRET) ||
      [...page.el.querySelectorAll('textarea, input')].some((node) =>
        (node as HTMLInputElement).value.includes(SECRET),
      );

    it('opens the form in the token way, focuses Name, and hides Create token', async () => {
      const page = await render({ 'GET /tokens': list(token('d1')) });
      page.button('Create token')?.click();
      await page.settle();
      const form = page.el.querySelector('form');
      expect(
        document.getElementById(form?.getAttribute('aria-labelledby') ?? '')?.textContent?.trim(),
      ).toBe('Create a token');
      expect(document.activeElement).toBe(form?.querySelector('input[name="name"]'));
      expect(page.el.querySelector('.create-token')).toBeNull();
      page.button('Cancel', form ?? page.el)?.click();
      await page.settle();
      expect(page.el.querySelector('form')).toBeNull();
      expect(document.activeElement).toBe(page.el.querySelector('.create-token'));
    });

    it('opens the form with no connection yet too', async () => {
      const page = await render({ 'GET /tokens': list() });
      page.button('Create token')?.click();
      await page.settle();
      expect(page.el.querySelector('form')).not.toBeNull();
    });

    it('replaces the form by the secret panel after a create, its heading focused, the new token on top', async () => {
      const page = await render({ 'GET /tokens': list(token('d1')), 'POST /tokens': createdReply });
      await createOne(page);
      expect(page.el.querySelector('form')).toBeNull();
      const heading = page.el.querySelector('app-secret-panel h2');
      expect(document.activeElement).toBe(heading);
      expect(page.el.querySelector('app-secret-panel textarea')?.textContent ?? '').toBe('');
      expect(
        (page.el.querySelector('app-secret-panel textarea') as HTMLTextAreaElement).value,
      ).toBe(SECRET);
      expect(page.el.querySelector('app-secret-panel pre')?.textContent).toContain(MCP_URL);
      expect(page.rows()[0]?.textContent).toContain('Codex, Fleet only');
      expect(page.el.querySelector('.create-token')).toBeNull();
    });

    it('makes a token in two clicks: read and change, all projects, 90 days, named after the assistant and the day', async () => {
      const page = await render({ 'GET /tokens': list(token('d1')), 'POST /tokens': createdReply });
      page.button('Create token')?.click();
      await page.settle();
      page.button('Create token', page.el.querySelector('form') ?? page.el)?.click();
      await page.settle();
      expect(page.server.calls.find((call) => call.method === 'POST')?.body).toEqual({
        name: 'Claude Code on 20 Nov',
        scope: 'issues:write',
        expiresInDays: 90,
      });
      expect(page.el.querySelector('app-secret-panel')).not.toBeNull();
    });

    it('names a token after the assistant chosen last in this browser', async () => {
      localStorage.setItem('wilco.connect.client', 'codex');
      const page = await render({ 'GET /tokens': list(token('d1')), 'POST /tokens': createdReply });
      page.button('Create token')?.click();
      await page.settle();
      expect((page.el.querySelector('input[name="name"]') as HTMLInputElement).placeholder).toBe(
        'Codex on 20 Nov',
      );
      page.button('Create token', page.el.querySelector('form') ?? page.el)?.click();
      await page.settle();
      expect(
        page.el.querySelector('app-secret-panel [role="tab"][aria-selected="true"]')?.textContent,
      ).toContain('Codex');
      // A tab chosen in the panel is what the next token is named after.
      page.el.querySelector<HTMLElement>('app-secret-panel [role="tab"]:nth-child(3)')?.click();
      await page.settle();
      expect(localStorage.getItem('wilco.connect.client')).toBe('desktop');
    });

    it('checks every few seconds while the panel waits, until the assistant has called and named itself', async () => {
      const used = token('d9', { lastUsedAt: '2026-11-20T14:35:00.000Z' });
      const named = token('d9', {
        lastUsedAt: '2026-11-20T14:35:00.000Z',
        lastClient: 'claude-code',
      });
      const page = await render({
        'GET /tokens': [list(token('d1')), list(CREATED, token('d1')), list(used), list(named)],
        'POST /tokens': createdReply,
      });
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
      await createOne(page);
      const gets = () =>
        page.server.calls.filter((call) => call.method === 'GET' && call.path === '/tokens').length;
      const tick = async () => {
        vi.advanceTimersByTime(WATCH_EVERY_MS);
        await page.settle();
      };
      expect(page.el.textContent).toContain('Waiting for the first call…');
      await tick();
      expect(gets()).toBe(2);
      await tick();
      expect(page.el.textContent).toContain('Your assistant connected');
      await tick();
      expect(gets()).toBe(4);
      expect(page.el.textContent?.replace(/\s+/g, ' ')).toContain(
        'Connected as Claude Code, just now.',
      );
      await tick();
      await tick();
      expect(gets()).toBe(4);
    });

    it('stops checking after ten minutes, and waits while the page is hidden', async () => {
      const page = await render({
        'GET /tokens': [list(token('d1')), list(CREATED, token('d1'))],
        'POST /tokens': createdReply,
      });
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
      await createOne(page);
      const gets = () =>
        page.server.calls.filter((call) => call.method === 'GET' && call.path === '/tokens').length;
      const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      vi.advanceTimersByTime(WATCH_EVERY_MS * 3);
      await page.settle();
      expect(gets()).toBe(1);
      hidden.mockReturnValue('visible');
      vi.advanceTimersByTime(WATCH_FOR_MS);
      await page.settle();
      const atTen = gets();
      expect(atTen).toBeGreaterThan(100);
      vi.advanceTimersByTime(WATCH_EVERY_MS * 5);
      await page.settle();
      expect(gets()).toBe(atTen);
    });

    it('checks again on the button and when the window regains focus, while the panel is open only', async () => {
      const used = token('d9', {
        name: 'Codex, Fleet only',
        lastUsedAt: '2026-11-20T14:34:50.000Z',
      });
      const page = await render({
        'GET /tokens': [list(token('d1')), list(CREATED, token('d1')), list(used, token('d1'))],
        'POST /tokens': createdReply,
      });
      await createOne(page);
      const gets = () =>
        page.server.calls.filter((call) => call.method === 'GET' && call.path === '/tokens').length;
      expect(gets()).toBe(1);
      page.button('Check again')?.click();
      await page.settle();
      expect(gets()).toBe(2);
      window.dispatchEvent(new Event('focus'));
      await page.settle();
      expect(gets()).toBe(3);
      expect(
        page.el.querySelector('app-secret-panel .foot')?.textContent?.replace(/\s+/g, ' '),
      ).toContain('Your assistant connected just now.');
      page.button('Done')?.click();
      await page.settle();
      window.dispatchEvent(new Event('focus'));
      await page.settle();
      expect(gets()).toBe(3);
    });

    it('forgets the secret when the panel closes, and puts focus on the new row', async () => {
      const page = await render({ 'GET /tokens': list(token('d1')), 'POST /tokens': createdReply });
      await createOne(page);
      expect(holdsSecret(page)).toBe(true);
      page.button('Done')?.click();
      await page.settle();
      expect(holdsSecret(page)).toBe(false);
      expect(
        JSON.stringify(
          (page.fixture.componentInstance as unknown as { secret: () => unknown }).secret(),
        ),
      ).toBe('null');
      expect(document.activeElement).toBe(page.rows()[0]?.querySelector('button'));
      // Opened again, the form starts empty and no secret comes back.
      page.button('Create token')?.click();
      await page.settle();
      expect(holdsSecret(page)).toBe(false);
    });

    it('forgets the secret when the page is hidden or left', async () => {
      const page = await render({ 'GET /tokens': list(token('d1')), 'POST /tokens': createdReply });
      await createOne(page);
      window.dispatchEvent(new Event('pagehide'));
      await page.settle();
      expect(holdsSecret(page)).toBe(false);
      expect(page.el.querySelector('app-secret-panel')).toBeNull();
      const again = await (async () => {
        TestBed.resetTestingModule();
        const next = await render({
          'GET /tokens': list(token('d1')),
          'POST /tokens': createdReply,
        });
        await createOne(next);
        return next;
      })();
      const instance = again.fixture.componentInstance as unknown as { secret: () => unknown };
      again.fixture.destroy();
      expect(instance.secret()).toBeNull();
    });

    it('sends one create when the form is submitted twice in one tick', async () => {
      const page = await render({ 'GET /tokens': list(token('d1')), 'POST /tokens': createdReply });
      page.button('Create token')?.click();
      await page.settle();
      const form = page.fixture.debugElement.query(By.directive(TokenForm))
        .componentInstance as TokenForm;
      const input = { name: 'Codex', scope: 'issues:read' as const, expiresInDays: 7 };
      form.submitted.emit(input);
      form.submitted.emit(input);
      await page.settle();
      expect(page.server.calls.filter((call) => call.method === 'POST')).toHaveLength(1);
    });

    it('closes the panel and forgets the secret when its own token is revoked from the list', async () => {
      const page = await render({
        'GET /tokens': list(token('d1')),
        'POST /tokens': createdReply,
        [revokePath('d9')]: revoked('d9'),
      });
      await createOne(page);
      expect(page.el.querySelector('app-secret-panel')).not.toBeNull();
      await revokeRow(page, page.rows()[0]);
      expect(page.el.querySelector('app-secret-panel')).toBeNull();
      expect(holdsSecret(page)).toBe(false);
      expect(
        (page.fixture.componentInstance as unknown as { secret: () => unknown }).secret(),
      ).toBeNull();
      // The way to create another is back, and focus is on the row that took its place.
      expect(page.el.querySelector('.create-token')).not.toBeNull();
      expect(document.activeElement).toBe(page.rows()[0]?.querySelector('button'));
    });

    it('says no assistant is connected again when the panel’s token was the only one, focus on the rail’s heading', async () => {
      const page = await render({
        'GET /tokens': list(),
        'POST /tokens': createdReply,
        [revokePath('d9')]: revoked('d9'),
      });
      page.button('Create token')?.click();
      await page.settle();
      const form = page.el.querySelector('form') as HTMLFormElement;
      const name = form.querySelector('input[name="name"]') as HTMLInputElement;
      name.value = 'Codex, Fleet only';
      name.dispatchEvent(new Event('input'));
      await page.settle();
      form.requestSubmit();
      await page.settle();
      expect(page.el.querySelector('app-secret-panel')).not.toBeNull();
      await revokeRow(page, page.rows()[0]);
      expect(page.el.querySelector('app-secret-panel')).toBeNull();
      expect(document.activeElement).toBe(page.el.querySelector('#wl-connections'));
      expect(page.text('.rail-area .none')).toEqual(['No assistant is connected yet.']);
    });

    it('keeps the form as typed and says so when the create fails', async () => {
      const page = await render({ 'GET /tokens': list(token('d1')), 'POST /tokens': FAILED });
      const form = await createOne(page);
      expect(page.el.querySelector('form')).toBe(form);
      expect((form.querySelector('input[name="name"]') as HTMLInputElement).value).toBe(
        'Codex, Fleet only',
      );
      expect(page.toast().querySelector('[role="alert"]')?.textContent).toContain(
        'The token was not created. Try again.',
      );
    });

    it('says the token may have been created when no answer came, and reloads the list', async () => {
      const page = await render({
        'GET /tokens': [list(token('d1')), list(CREATED, token('d1'))],
        'POST /tokens': 'offline',
      });
      await createOne(page);
      expect(page.toast().querySelector('[role="alert"]')?.textContent).toContain(
        'The token may not have been created. Check the list before trying again.',
      );
      expect(page.rows().map((row) => row.textContent?.includes('Codex, Fleet only'))).toEqual([
        true,
        false,
      ]);
      expect(page.el.querySelector('form')).not.toBeNull();
      expect(page.el.querySelector('app-secret-panel')).toBeNull();
    });

    it('shows the cap sentence for a 409', async () => {
      const page = await render({
        'GET /tokens': list(token('d1')),
        'POST /tokens': {
          status: 409,
          body: {
            statusCode: 409,
            code: 'token_limit_reached',
            message: 'You have 20 active tokens. Revoke one to create another.',
          },
        },
      });
      await createOne(page);
      expect(page.toast().querySelector('[role="alert"]')?.textContent).toContain(
        'You have 20 active tokens. Revoke one to create another.',
      );
    });

    it('marks the projects group for a 422 on projectIds, the form kept', async () => {
      const page = await render({
        'GET /tokens': list(token('d1')),
        'POST /tokens': {
          status: 422,
          body: {
            statusCode: 422,
            code: 'validation_failed',
            message: 'Validation failed',
            fields: { projectIds: 'not_found' },
          },
        },
      });
      await createOne(page);
      expect(page.el.querySelector('form')?.textContent).toContain(
        'One of these projects is no longer available. Choose again.',
      );
      expect(document.activeElement?.getAttribute('type')).toBe('checkbox');
    });
  });

  describe('signing in through the browser', () => {
    const SIGNED_IN = token('a1', {
      name: 'Claude Code',
      kind: 'sign-in',
      clientName: 'Claude Code (wilco)',
      lastUsedAt: '2026-11-20T12:35:00.000Z',
    });
    const CLI = token('a2', { name: 'wilco CLI', kind: 'sign-in', clientName: 'wilco CLI' });
    const radios = (page: Awaited<ReturnType<typeof render>>) => [
      ...page.el.querySelectorAll<HTMLInputElement>('app-connect-tiles input[type="radio"]'),
    ];
    const pick = async (page: Awaited<ReturnType<typeof render>>, value: string) => {
      const radio = radios(page).find((node) => node.value === value);
      radio?.click();
      await page.settle();
    };
    const lines = (row: Element | undefined) =>
      [...(row?.querySelectorAll('.names > *') ?? [])].map((node) => words(node));
    const words = (node: Element | null | undefined) =>
      node?.textContent?.replace(/\s+/g, ' ').trim();

    it('asks what the person uses, with nothing chosen on a first visit, and remembers the tile in this browser', async () => {
      const page = await render({ 'GET /tokens': signInList('local') });
      expect(words(page.el.querySelector('app-connect-tiles legend'))).toBe('What do you use?');
      expect(radios(page).map((radio) => [radio.value, radio.checked])).toEqual([
        ['desktop', false],
        ['code', false],
        ['claudeai', false],
        ['codex', false],
        ['cli', false],
        ['other', false],
      ]);
      // One group: the arrow keys move between them.
      expect(new Set(radios(page).map((radio) => radio.name)).size).toBe(1);
      expect(page.text('.pick')).toEqual([
        'Pick what you use and the steps show here. It takes about a minute.',
      ]);
      expect(page.text('app-connect-tiles .sub')[2]).toBe('Not with this wilco');
      await pick(page, 'code');
      expect(localStorage.getItem(USE_KEY)).toBe('code');
      expect(page.text('app-connect-steps h2')).toEqual(['Connect Claude Code']);
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const again = await render({ 'GET /tokens': signInList('local') });
      expect(radios(again).find((radio) => radio.checked)?.value).toBe('code');
    });

    it('opens on the tile the address names (the command menu’s “Use wilco from the terminal”), remembers it, takes it off the address and brings its steps into view', async () => {
      localStorage.setItem(USE_KEY, 'code');
      // The test DOM has no scrollIntoView.
      const intoView = vi.fn();
      Element.prototype.scrollIntoView = intoView;
      const page = await render({ 'GET /tokens': signInList('local') }, '/?use=cli');
      expect(radios(page).find((radio) => radio.checked)?.value).toBe('cli');
      expect(page.text('app-connect-steps h2')).toEqual(['Use wilco from the terminal']);
      expect(localStorage.getItem(USE_KEY)).toBe('cli');
      expect(TestBed.inject(Router).url).toBe('/');
      expect(intoView.mock.contexts).toContain(page.el.querySelector('.steps-area'));
      // The steps' heading takes focus, so the app's arrival rule leaves it there and does not scroll back up to the h1.
      expect(document.activeElement).toBe(page.el.querySelector('#wl-connect-steps'));
      // A name that is not a tile changes nothing, and leaves the address too.
      await TestBed.inject(Router).navigateByUrl('/?use=fax');
      await page.settle();
      expect(radios(page).find((radio) => radio.checked)?.value).toBe('cli');
      expect(TestBed.inject(Router).url).toBe('/');
      // On the page already, with another tile chosen: the menu's row still brings the CLI's steps.
      await pick(page, 'code');
      intoView.mockClear();
      await TestBed.inject(Router).navigateByUrl('/?use=cli');
      await page.settle();
      expect(radios(page).find((radio) => radio.checked)?.value).toBe('cli');
      expect(TestBed.inject(Router).url).toBe('/');
      expect(intoView.mock.contexts).toContain(page.el.querySelector('.steps-area'));
      expect(document.activeElement).toBe(page.el.querySelector('#wl-connect-steps'));
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });

    it('opens the token form for the wilco CLI where sign-in is off, so its token line is what comes after Create token', async () => {
      const intoView = vi.fn();
      Element.prototype.scrollIntoView = intoView;
      const created: Reply = {
        status: 201,
        body: { token: token('d9', { name: 'wilco CLI on 20 Nov' }), secret: SECRET },
      };
      const page = await render({ 'GET /tokens': list(), 'POST /tokens': created }, '/?use=cli');
      expect(page.el.querySelector('app-connect-steps')).toBeNull();
      expect(page.text('.token-area h2')).toEqual(['Connect with a token', 'Create a token']);
      expect(TestBed.inject(Router).url).toBe('/');
      // The form's Name takes focus, so the app's arrival rule leaves it; the token is named after the CLI.
      const name = page.el.querySelector<HTMLInputElement>('input[name="name"]');
      expect(document.activeElement).toBe(name);
      expect(name?.placeholder).toBe('wilco CLI on 20 Nov');
      expect(intoView).not.toHaveBeenCalled();
      page.button('Create token', page.el.querySelector('form') ?? page.el)?.click();
      await page.settle();
      const tab = () =>
        page.el.querySelector('app-secret-panel [role="tab"][aria-selected="true"]')?.textContent;
      const line = () =>
        page.el
          .querySelector('app-secret-panel [role="tabpanel"]:not([hidden]) app-code-block pre')
          ?.textContent?.trim();
      expect(tab()).toContain('wilco CLI');
      expect(line()).toContain(
        `echo "${SECRET}" | wilco login --url https://wilco.example.com --with-token`,
      );
      // With the panel open the row switches its tab only: the secret stays.
      page.el.querySelector<HTMLElement>('app-secret-panel [role="tab"]')?.click();
      await page.settle();
      expect(tab()).toContain('Claude Code');
      await TestBed.inject(Router).navigateByUrl('/?use=cli');
      await page.settle();
      expect(tab()).toContain('wilco CLI');
      expect(line()).toContain(SECRET);
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });

    it('opens no form for the wilco CLI where sign-in is off and 20 tokens are active: the cap sentence stays', async () => {
      const hex = (n: number) => n.toString(16).padStart(2, '0');
      const page = await render(
        { 'GET /tokens': list(...Array.from({ length: 20 }, (_, i) => token(hex(i + 16)))) },
        '/?use=cli',
      );
      expect(page.el.querySelector('form')).toBeNull();
      expect(page.text('.token-area .cap')).toEqual([
        'You have 20 active tokens. Revoke one to create another.',
      ]);
    });

    it('gives Claude Desktop the add-on on this computer, set up for its address', async () => {
      const page = await render({ 'GET /tokens': signInList('local') });
      await pick(page, 'desktop');
      const steps = page.el.querySelector('app-connect-steps');
      expect(page.text('app-connect-steps h2')).toEqual(['Connect Claude Desktop']);
      expect(words(steps?.querySelector('.why'))).toBe(
        'This wilco runs on this computer. So Claude Desktop reaches it from your computer, through a small add-on you install once.',
      );
      expect(page.text('app-connect-steps .title')).toEqual([
        'Step 1: Download the add-on',
        'Step 2: Open the file',
        'Step 3: The first time, your browser opens wilco',
      ]);
      expect(steps?.textContent).toContain('set up for http://localhost:3230');
      const download = steps?.querySelector('a[download]');
      expect(download?.getAttribute('href')).toBe('http://localhost:3230/connect/wilco.mcpb');
      expect(steps?.querySelector('a[href^="https://claude.ai/"]')).toBeNull();
    });

    it('says behind a VPN why claude.ai can’t reach this wilco, and offers Claude Desktop instead', async () => {
      const page = await render({ 'GET /tokens': signInList('vpn') });
      await pick(page, 'claudeai');
      expect(page.text('app-connect-steps h2')).toEqual(['claude.ai can’t reach this wilco']);
      expect(words(page.el.querySelector('app-connect-steps .why'))).toBe(
        'Claude in the browser connects from Anthropic’s servers on the internet. This wilco is on your company network, behind the VPN, so they can’t reach it.',
      );
      expect(page.el.querySelector('app-connect-steps [role="status"]')).toBeNull();
      page.button('Connect Claude Desktop instead')?.click();
      await page.settle();
      expect(page.text('app-connect-steps h2')).toEqual(['Connect Claude Desktop']);
      expect(document.activeElement).toBe(radios(page)[0]);
      expect(radios(page)[0]?.checked).toBe(true);
      expect(words(page.el.querySelector('app-connect-steps .why'))).toContain(
        'This wilco is on your company network, which Claude’s servers on the internet can’t reach.',
      );
    });

    it('adds wilco to Claude where the install is public, with the add-on as the quiet way', async () => {
      const page = await render({ 'GET /tokens': signInList('public') });
      expect(page.text('app-connect-tiles .sub')[2]).toBe('In the browser');
      await pick(page, 'desktop');
      const add = page.el.querySelector<HTMLAnchorElement>(
        'app-connect-steps a[href^="https://claude.ai/"]',
      );
      expect(words(add)).toBe('Add to Claude (opens in a new tab)');
      expect(add?.target).toBe('_blank');
      expect(add?.href).toContain(encodeURIComponent('https://wilco.example.com/mcp/oauth'));
      expect(words(page.el.querySelector('app-connect-steps .note'))).toBe(
        'On a Team or Enterprise plan only an Owner of your Claude organisation can add wilco: send them this page. Or download the add-on for Claude Desktop instead.',
      );
      await pick(page, 'claudeai');
      expect(page.text('app-connect-steps h2')).toEqual(['Connect claude.ai']);
      expect(page.el.querySelector('app-connect-steps a[download]')).toBeNull();
    });

    it('gives Claude Code and Codex their one line, and any other assistant the address and the token way', async () => {
      const page = await render({ 'GET /tokens': signInList('vpn') });
      await pick(page, 'code');
      expect(page.el.querySelector('app-connect-steps pre')?.textContent).toContain(
        'claude mcp add --transport http --scope user wilco https://wilco.example.com/mcp/oauth',
      );
      expect([...page.el.querySelectorAll('app-connect-steps .note')].map(words)).toEqual([
        'Added wilco with a token before? Run claude mcp remove wilco first.',
        "Want wilco's skill too? Instead of the line, install wilco's plugin from a copy of wilco: claude plugin install wilco --marketplace <wilco folder> --config mcp_url=https://wilco.example.com/mcp/oauth. It signs in the same way.",
      ]);
      await pick(page, 'codex');
      expect(page.el.querySelector('app-connect-steps pre')?.textContent).toContain(
        'codex mcp add wilco --url https://wilco.example.com/mcp/oauth',
      );
      await pick(page, 'other');
      expect(page.text('app-connect-steps h2')).toEqual(['Connect another assistant']);
      expect(page.el.querySelector('app-connect-steps pre')?.textContent).toBe(
        'https://wilco.example.com/mcp/oauth',
      );
      page.button('Use a token')?.click();
      await page.settle();
      expect(document.activeElement).toBe(page.el.querySelector('.token-area input[name="name"]'));
    });

    it('gives the wilco CLI its install, the sign-in to this wilco’s address and a first command, and waits only after the sign-in line', async () => {
      const page = await render({
        'GET /tokens': [signInList('local', token('d1')), signInList('local', CLI, token('d1'))],
      });
      expect(page.text('app-connect-tiles .sub')[4]).toBe('Commands in the terminal');
      await pick(page, 'cli');
      expect(page.text('app-connect-steps h2')).toEqual(['Use wilco from the terminal']);
      expect(page.text('app-connect-steps .title')).toEqual([
        'Step 1: Install the wilco command',
        'Step 2: Sign in',
        'Step 3: Try it',
      ]);
      expect([...page.el.querySelectorAll('app-connect-steps pre')].map(words)).toEqual([
        `$ npm install -g ${CLI_PACKAGE}`,
        '$ wilco login --url http://localhost:3230',
        '$ wilco issues',
      ]);
      const link = page.el.querySelector<HTMLAnchorElement>('app-connect-steps .note a');
      expect(link?.getAttribute('href')).toBe('/help/assistants/terminal-everyday-commands');
      expect([...page.el.querySelectorAll('app-connect-steps .note')].map(words)).toEqual([
        'For a script or a server, create a token below and pipe it to wilco login --url http://localhost:3230 --with-token.',
        'All its commands: Everyday commands in the terminal.',
      ]);
      const status = () => words(page.el.querySelector('app-connect-steps [role="status"]'));
      const copies = [
        ...page.el.querySelectorAll<HTMLButtonElement>('app-connect-steps app-code-block button'),
      ];
      expect(copies).toHaveLength(3);
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
      // Installing is not signing in: the page waits from the sign-in line on.
      copies[0]?.click();
      copies[2]?.click();
      await page.settle();
      expect(status()).toBe('');
      copies[1]?.click();
      await page.settle();
      expect(status()).toBe('Waiting for wilco CLI. This page notices by itself when it connects.');
      vi.advanceTimersByTime(WATCH_EVERY_MS);
      await page.settle();
      expect(status()).toBe('Connected as wilco CLI, just now.');
      expect(lines(page.rows()[0])).toEqual([
        'wilco CLI',
        'Signed in with your browser',
        'Connected just now',
      ]);
    });

    it('waits after the step, then says which assistant connected, on the tile, the line and the rail, and stops looking', async () => {
      const page = await render({
        'GET /tokens': [
          signInList('local', token('d1')),
          signInList('local', token('d1')),
          signInList('local', SIGNED_IN, token('d1')),
        ],
      });
      await pick(page, 'code');
      expect(page.el.querySelector('app-connect-steps [role="status"]')?.textContent?.trim()).toBe(
        '',
      );
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
      page.el.querySelector<HTMLButtonElement>('app-connect-steps app-code-block button')?.click();
      await page.settle();
      expect(words(page.el.querySelector('app-connect-steps [role="status"]'))).toBe(
        'Waiting for Claude Code. This page notices by itself when it connects.',
      );
      const gets = () =>
        page.server.calls.filter((call) => call.method === 'GET' && call.path === '/tokens').length;
      const tick = async () => {
        vi.advanceTimersByTime(WATCH_EVERY_MS);
        await page.settle();
      };
      await tick();
      expect(page.el.querySelector('app-connect-steps [role="status"]')?.textContent).toContain(
        'Waiting',
      );
      await tick();
      expect(words(page.el.querySelector('app-connect-steps [role="status"]'))).toBe(
        'Connected as Claude Code, just now. Try asking it: “What needs me today in wilco?”',
      );
      expect(words(page.el.querySelector('app-connect-tiles .sub.ok'))).toBe(
        'Connected as Claude Code, just now',
      );
      expect(lines(page.rows()[0])).toEqual([
        'Claude Code',
        'Signed in with your browser',
        'Connected just now',
      ]);
      expect(lines(page.rows()[1])).toEqual([
        'Claude Code on laptop',
        'Token wilco_3f9a1c2e',
        'Not used yet',
      ]);
      await tick();
      await tick();
      expect(gets()).toBe(3);
    });

    it('stops saying it waits after ten minutes, and still notices the sign-in when the person comes back', async () => {
      const page = await render({
        'GET /tokens': [
          signInList('local', token('d1')),
          signInList('local', SIGNED_IN, token('d1')),
        ],
      });
      await pick(page, 'code');
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
      page.el.querySelector<HTMLButtonElement>('app-connect-steps app-code-block button')?.click();
      await page.settle();
      const status = () => page.el.querySelector('app-connect-steps [role="status"]');
      expect(words(status())).toContain('Waiting for Claude Code.');
      // Away in Claude Code for longer than the page looks.
      const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      vi.advanceTimersByTime(WATCH_FOR_MS + WATCH_EVERY_MS);
      await page.settle();
      expect(status()?.textContent?.trim()).toBe('');
      hidden.mockReturnValue('visible');
      window.dispatchEvent(new Event('focus'));
      await page.settle();
      expect(words(status())).toContain('Connected as Claude Code, just now.');
    });

    it('does not take a sign-in that was there before the step for the new one', async () => {
      const page = await render({
        'GET /tokens': [signInList('local', SIGNED_IN), signInList('local', SIGNED_IN)],
      });
      await pick(page, 'desktop');
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
      page.el
        .querySelector<HTMLAnchorElement>('app-connect-steps a[download]')
        ?.dispatchEvent(new MouseEvent('click', { cancelable: true }));
      await page.settle();
      vi.advanceTimersByTime(WATCH_EVERY_MS);
      await page.settle();
      expect(words(page.el.querySelector('app-connect-steps [role="status"]'))).toContain(
        'Waiting for Claude Desktop.',
      );
      expect(lines(page.rows()[0])).toEqual([
        'Claude Code',
        'Signed in with your browser',
        'Last used 2 hours ago',
      ]);
    });

    it('shows no tiles where sign-in is off, only the token way and why', async () => {
      const page = await render({ 'GET /tokens': list(token('d1')) });
      expect(page.el.querySelector('app-connect-tiles')).toBeNull();
      expect(page.el.querySelector('app-connect-steps')).toBeNull();
      // Nothing else is offered here, so not "instead".
      expect(page.text('.token-area h2')).toEqual(['Connect with a token']);
      expect(page.text('.token-area > p')[0]).toContain(
        'Assistants sign in through the browser only where wilco’s address is https, or on this computer.',
      );
    });
  });
});
