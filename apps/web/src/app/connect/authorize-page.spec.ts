import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { NOW } from '../ui/format/now';
import { AuthorizePage, LEAVE_APP, returnsByItself } from './authorize-page';
import { FLT, NOW_ISO, list } from './testing';

const PARAMS = {
  response_type: 'code',
  client_id: 'c1',
  redirect_uri: 'http://127.0.0.1:53172/callback',
  code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  code_challenge_method: 'S256',
  state: 's1',
  scope: 'issues:read',
};
const PREVIEW = `GET /oauth/authorize?${new URLSearchParams(PARAMS)}`;
const READY: Reply = {
  status: 200,
  body: {
    client: { name: 'Claude Code', redirectHost: '127.0.0.1' },
    access: 'issues:read',
    earlier: null,
  },
};

async function render(preview: Reply, more: Record<string, Reply> = {}) {
  const server = fakeServer({
    'GET /projects': { status: 200, body: [FLT] },
    'GET /tokens': list(),
    [PREVIEW]: preview,
    ...more,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const leave = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: NOW, useValue: () => new Date(NOW_ISO) },
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      { provide: LEAVE_APP, useValue: leave },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(PARAMS) } },
      },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(AuthorizePage);
  const el = fixture.nativeElement as HTMLElement;
  await fixture.whenStable();
  const text = () => el.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => node.textContent?.replace(/\s+/g, ' ').trim() === name,
    );
  return { fixture, el, server, leave, text, button };
}

describe('AuthorizePage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows who asks, where it returns, and the asked access preselected', async () => {
    const { el, text } = await render(READY);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Connect Claude Code to wilco');
    expect(text()).toContain('As Anna K.');
    expect(text()).toContain('It returns to 127.0.0.1.');
    expect(text()).toContain('wilco cannot confirm this name.');
    expect(text()).not.toContain('Replaces its earlier connection');
    const read = el.querySelector<HTMLInputElement>('input[type="radio"][value="issues:read"]');
    expect(read?.checked).toBe(true);
  });

  it('shows the host of a CIMD client apart from its name, with its whole client id', async () => {
    const url = 'https://cimd.example.com/oauth/depot-runner';
    const { el, text } = await render({
      status: 200,
      body: {
        ...(READY as { body: object }).body,
        client: {
          name: 'Depot runner',
          redirectHost: '127.0.0.1',
          document: { host: 'cimd.example.com', url },
        },
      },
    });
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Connect Depot runner to wilco');
    expect(text()).toContain('Its details come from cimd.example.com.');
    expect(el.querySelector('.client-id')?.textContent?.trim()).toBe(url);
  });

  it('says it replaces an earlier connection', async () => {
    const earlier: Reply = {
      status: 200,
      body: { ...(READY as { body: object }).body, earlier: { lastUsedAt: null } },
    };
    expect((await render(earlier)).text()).toContain(
      'Replaces its earlier connection, never used.',
    );
  });

  it('sends Allow with the form and goes where the answer says', async () => {
    const back = 'http://127.0.0.1:53172/callback?code=x&state=s1';
    const { fixture, server, leave, button } = await render(READY, {
      'POST /oauth/authorize': { status: 200, body: { redirect: back } },
    });
    button('Allow')?.click();
    await fixture.whenStable();
    expect(server.calls.at(-1)).toMatchObject({
      method: 'POST',
      path: '/oauth/authorize',
      body: {
        params: PARAMS,
        decision: 'allow',
        token: { name: 'Claude Code', scope: 'issues:read', expiresInDays: 90 },
      },
    });
    expect(leave).toHaveBeenCalledWith(back);
  });

  it('sends Deny', async () => {
    const back = 'http://127.0.0.1:53172/callback?error=access_denied';
    const { fixture, server, leave, button } = await render(READY, {
      'POST /oauth/authorize': { status: 200, body: { redirect: back } },
    });
    button('Deny')?.click();
    await fixture.whenStable();
    expect(server.calls.at(-1)?.body).toEqual({ params: PARAMS, decision: 'deny' });
    expect(leave).toHaveBeenCalledWith(back);
  });

  it("shows the server's refusal of a project on the form and stays", async () => {
    const { fixture, el, leave, button } = await render(READY, {
      'POST /oauth/authorize': {
        status: 422,
        body: {
          statusCode: 422,
          code: 'validation_failed',
          message: 'Some fields are not valid.',
          fields: { projectIds: 'not_found' },
        },
      },
    });
    button('Allow')?.click();
    await fixture.whenStable();
    expect(el.textContent).toContain('One of these projects is no longer available.');
    expect(leave).not.toHaveBeenCalled();
  });

  it('shows a link that is not valid, and sends nothing anywhere', async () => {
    const { el, leave } = await render({
      status: 200,
      body: { error: 'invalid_request', redirect: null },
    });
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('This sign-in link is not valid');
    expect(leave).not.toHaveBeenCalled();
  });

  it('goes back by itself to a loopback redirect only', async () => {
    const loopback = 'http://127.0.0.1:53172/callback?error=invalid_request&state=s1';
    expect(
      (await render({ status: 200, body: { error: 'x', redirect: loopback } })).leave,
    ).toHaveBeenCalledWith(loopback);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const https = 'https://assistant.example.com/cb?error=invalid_request&state=s1';
    const page = await render({ status: 200, body: { error: 'x', redirect: https } });
    expect(page.leave).not.toHaveBeenCalled();
    const link = page.el.querySelector('a');
    expect([link?.textContent?.trim(), link?.getAttribute('href')]).toEqual([
      'Back to assistant.example.com',
      https,
    ]);
  });

  it('knows which redirects are loopback', () => {
    expect(returnsByItself('http://localhost:1/cb')).toBe(true);
    expect(returnsByItself('http://[::1]:1/cb')).toBe(true);
    expect(returnsByItself('https://localhost/cb')).toBe(false);
    expect(returnsByItself('http://wilco.lan/cb')).toBe(false);
  });
});
