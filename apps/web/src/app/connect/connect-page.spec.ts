import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { Toasts } from '../toasts/toasts';
import { NOW } from '../ui/format/now';
import { ConnectPage, WATCH_EVERY_MS, WATCH_FOR_MS } from './connect-page';
import { FLT, MCP_URL, NOW_ISO, SECRET, list, token } from './testing';
import { TokenForm } from './token-form';

const FAILED: Reply = {
  status: 500,
  body: { statusCode: 500, code: 'internal_server_error', message: 'Internal server error' },
};
const revokePath = (id: string) => `POST /tokens/${token(id).id}/revoke`;
const revoked = (id: string) => ({ status: 200, body: token(id, { revokedAt: NOW_ISO }) });

async function render(routes: Parameters<typeof fakeServer>[0]) {
  const server = fakeServer({ 'GET /projects': { status: 200, body: [FLT] }, ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: NOW, useValue: () => new Date(NOW_ISO) },
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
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
  const dialogButton = (name: string) => button(name, document);
  const rows = () => [...el.querySelectorAll<HTMLElement>('ul.tokens > li')];
  const toast = () => toasts.nativeElement as HTMLElement;
  return { fixture, el, server, settle, text, button, dialogButton, rows, toast };
}

/** Revokes the row's token through the dialog. */
async function revokeRow(page: Awaited<ReturnType<typeof render>>, row: HTMLElement | undefined) {
  row?.querySelector('button')?.click();
  await page.settle();
  page.dialogButton('Revoke token')?.click();
  await page.settle();
}

describe('ConnectPage', () => {
  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem('wilco.connect.client');
    vi.restoreAllMocks();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('says "Loading your tokens…" while the answer is on its way, then shows the rows', async () => {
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
    expect(el.querySelector('[role="status"]')?.textContent?.trim()).toBe('Loading your tokens…');
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    answer(await server.fetch('/api/v1/tokens'));
    await fixture.whenStable();
    expect(el.querySelector('[role="status"]')).toBeNull();
    expect(el.querySelectorAll('ul.tokens > li')).toHaveLength(1);
  });

  it('says the tokens could not be loaded and tries again', async () => {
    const page = await render({ 'GET /tokens': [FAILED, list(token('d1'))] });
    expect(page.text('[role="alert"]')).toEqual(['Your tokens could not be loaded.']);
    page.button('Try again')?.click();
    await page.settle();
    expect([page.text('[role="alert"]'), page.rows().length]).toEqual([[], 1]);
  });

  it('shows the empty state, with the ended tokens under it when there are some', async () => {
    const page = await render({
      'GET /tokens': list(token('e1', { revokedAt: '2026-11-20T09:00:00.000Z' })),
    });
    expect(page.text('h2')).toEqual(['Connect your assistant']);
    expect(page.text('app-empty-state p')).toEqual([
      'Create a token, paste one line into your assistant, and it works on the same issues as you, with the same history.',
    ]);
    // One way to create: the empty state's, not the header's.
    expect(
      [...page.el.querySelectorAll('button')].filter(
        (b) => b.textContent?.trim() === 'Create token',
      ),
    ).toHaveLength(1);
    expect(page.el.querySelector('app-empty-state button')?.textContent?.trim()).toBe(
      'Create token',
    );
    const ended = page.button('Ended tokens');
    expect(ended?.getAttribute('aria-expanded')).toBe('false');
    ended?.click();
    await page.settle();
    expect(page.text('ul.ended > li')[0]).toContain('Revoked 20 Nov');
  });

  it('shows Create token in the header with active tokens, and the cap sentence at 20', async () => {
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    const page = await render({
      'GET /tokens': list(...Array.from({ length: 20 }, (_, i) => token(hex(i + 16)))),
    });
    expect(page.button('Create token')).toBeUndefined();
    expect(page.text('app-page-header [actions]')).toEqual([
      'You have 20 active tokens. Revoke one to create another.',
    ]);
    TestBed.resetTestingModule();
    const fewer = await render({ 'GET /tokens': list(token('d1')) });
    expect(fewer.el.querySelector('app-page-header [actions]')?.textContent?.trim()).toBe(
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
    page.dialogButton('Revoke token')?.click();
    await page.settle();
    expect(page.rows()).toHaveLength(2);
    expect(page.toast().querySelector('[role="status"]')?.textContent).toContain('Token revoked');
    expect(document.activeElement).toBe(page.rows()[1]?.querySelector('button'));
  });

  it('moves focus to the previous row when the last row goes, and to the heading that replaces the list when none is left', async () => {
    const page = await render({
      'GET /tokens': list(token('d1'), token('d2')),
      [revokePath('d2')]: revoked('d2'),
      [revokePath('d1')]: revoked('d1'),
    });
    await revokeRow(page, page.rows()[1]);
    expect(document.activeElement).toBe(page.rows()[0]?.querySelector('button'));
    await revokeRow(page, page.rows()[0]);
    expect(page.rows()).toHaveLength(0);
    expect(document.activeElement?.textContent?.trim()).toBe('Connect your assistant');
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
      'The token was not revoked. Try again.',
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
    page.dialogButton('Revoke token')?.click();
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

    /** Opens the form from the header, names the token and sends it. */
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

    it('opens the form at the top, focuses Name, and hides the other Create token', async () => {
      const page = await render({ 'GET /tokens': list(token('d1')) });
      page.button('Create token')?.click();
      await page.settle();
      const form = page.el.querySelector('form');
      expect(
        document.getElementById(form?.getAttribute('aria-labelledby') ?? '')?.textContent?.trim(),
      ).toBe('Create a token');
      expect(document.activeElement).toBe(form?.querySelector('input[name="name"]'));
      expect(page.el.querySelector('app-page-header .create-token')).toBeNull();
      page.button('Cancel', form ?? page.el)?.click();
      await page.settle();
      expect(page.el.querySelector('form')).toBeNull();
      expect(document.activeElement).toBe(page.el.querySelector('.create-token'));
    });

    it('opens the form from the empty state too', async () => {
      const page = await render({ 'GET /tokens': list() });
      page.button('Create token')?.click();
      await page.settle();
      expect(page.el.querySelector('form')).not.toBeNull();
      expect(page.el.querySelector('app-empty-state')).toBeNull();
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
      expect(page.el.querySelector('app-page-header .create-token')).toBeNull();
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
      expect(page.el.querySelector('app-page-header .create-token')).not.toBeNull();
      expect(document.activeElement).toBe(page.rows()[0]?.querySelector('button'));
    });

    it('shows the empty state again when the panel’s token was the only one, focus on its heading', async () => {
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
      expect(document.activeElement).toBe(page.el.querySelector('app-empty-state h2'));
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

  it('leads with the sign-in line when the server offers it, and the claude.ai button for https only', async () => {
    const withOauth = (oauthUrl: string) => ({
      status: 200,
      body: { ...list().body, oauthUrl },
    });
    const page = await render({ 'GET /tokens': withOauth('https://wilco.example.com/mcp/oauth') });
    expect(page.text('h2')).toEqual(
      expect.arrayContaining(['Connect in one line', 'Or create a token']),
    );
    expect(page.el.textContent).toContain(
      'claude mcp add --transport http wilco https://wilco.example.com/mcp/oauth',
    );
    expect(page.el.querySelector('a[href^="https://claude.ai/"]')?.textContent?.trim()).toBe(
      'Add to Claude',
    );
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const local = await render({ 'GET /tokens': withOauth('http://localhost:3000/mcp/oauth') });
    expect(local.text('h2')).toContain('Connect in one line');
    expect(local.el.querySelector('a[href^="https://claude.ai/"]')).toBeNull();
  });

  it('shows no sign-in line when the server offers none', async () => {
    const page = await render({ 'GET /tokens': list() });
    expect(page.text('h2')).not.toContain('Connect in one line');
    expect(page.text('h2')).not.toContain('Or create a token');
  });
});
