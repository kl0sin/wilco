import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { Token } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ANNOUNCER_ID } from '../ui/atoms/announce';
import { Icon } from '../ui/atoms/icon';
import { NOW } from '../ui/format/now';
import { ConnectedPage } from './connected-page';
import { NOW_ISO, list, token } from './testing';
import { setRoute } from '../../route-testing';

const ago = (minutes: number) => new Date(Date.parse(NOW_ISO) - minutes * 60_000).toISOString();
const desktop = token('d1', {
  name: 'Claude Desktop',
  kind: 'sign-in',
  clientName: 'Claude Desktop',
  scope: 'issues:write',
  createdAt: ago(1),
  expiresAt: '2027-03-04T14:34:00.000Z',
});

async function render(reply: Reply | null, result?: string | string[]) {
  const server = fakeServer(reply ? { 'GET /tokens': reply } : {});
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const copy = vi.fn(() => true);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: NOW, useValue: () => new Date(NOW_ISO) },
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      { provide: Clipboard, useValue: { copy } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(ConnectedPage);
  if (result) setRoute('queryParams', { result });
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    [...el.querySelectorAll(selector)].map((node) => node.textContent?.replace(/\s+/g, ' ').trim());
  return { fixture, el, server, copy, text };
}

const tokens = (...items: Token[]) => list(...items);

describe('ConnectedPage', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('names Claude Desktop, the person, the access given and whom to go back to', async () => {
    const { fixture, el, text } = await render(tokens(desktop));
    expect(text('h1')).toEqual(['Connected']);
    expect(text('.who')).toEqual(['Claude Desktop can now work in wilco as Anna K.']);
    expect(el.querySelector('.who app-face')).not.toBeNull();
    // The year is said: the end is in another year than today.
    expect(text('.grant li')).toEqual([
      'Read and change issues',
      'All projects',
      'Until 4 Mar 2027',
    ]);
    expect(el.querySelector('.grant')?.getAttribute('aria-label')).toBe('What it may do');
    expect(text('h2')).toEqual(['Try asking Claude']);
    expect(text('.q')).toEqual([
      '“What needs me today?”',
      '“Brief me on my newest issue”',
      '“File a bug: the export fails”',
    ]);
    expect(text('.end p')).toEqual(['You can close this tab and go back to Claude.']);
    expect(el.querySelector('.end a')?.getAttribute('href')).toBe('/connect');
    // The backdrop sends one ring out and the assistant's tile joins the orbit, with its own icon.
    expect(el.querySelectorAll('circle.pulse')).toHaveLength(6);
    expect(el.querySelectorAll('circle.arrive')).toHaveLength(1);
    const tile = fixture.debugElement.query(By.css('[data-orbit="bot"] app-icon'));
    expect((tile.componentInstance as Icon).name()).toBe('desktop');
  });

  it('calls an assistant wilco does not know "your assistant", and names a limit by its keys', async () => {
    const zed = token('d2', {
      kind: 'sign-in',
      clientName: 'Claude Desktop (for real)',
      createdAt: ago(2),
      expiresAt: '2026-12-20T14:34:00.000Z',
      projects: [
        { id: '019aa0c0-0000-7000-8000-000000000110', key: 'DSP', name: 'Dispatch' },
        { id: '019aa0c0-0000-7000-8000-000000000111', key: 'DPF', name: 'Depot floor' },
      ],
    });
    const { text } = await render(tokens(zed));
    expect(text('.who')).toEqual(['Your assistant can now work in wilco as Anna K.']);
    expect(text('.grant li')).toEqual(['Read issues', 'DSP, DPF', 'Until 20 Dec']);
    expect(text('h2')).toEqual(['Try asking it']);
    expect(text('.end p')).toEqual(['You can close this tab and go back to your assistant.']);
  });

  it('says "Connected" without the access line when nothing just arrived, or the list does not come', async () => {
    for (const reply of [
      tokens(token('d3', { ...desktop, id: token('d3').id, createdAt: ago(11) })),
      { status: 500, body: { statusCode: 500, code: 'internal_server_error', message: 'x' } },
    ] as Reply[]) {
      const { el, text } = await render(reply);
      expect(text('h1')).toEqual(['Connected']);
      expect(text('.who')).toEqual(['Your assistant can now work in wilco as Anna K.']);
      expect(el.querySelector('.grant')).toBeNull();
      expect(el.querySelectorAll('.ask')).toHaveLength(3);
      // Nothing arrived: the backdrop stays as on sign-in, no ring goes out and no tile joins.
      expect(el.querySelectorAll('circle.pulse')).toHaveLength(6);
      expect(el.querySelectorAll('circle.arrive, [data-orbit="bot"]')).toHaveLength(0);
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  it('copies a prompt from its row, which says "Copied" in place and keeps focus, one row at a time', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { fixture, el, copy, text } = await render(tokens(desktop));
    const rows = [...el.querySelectorAll<HTMLButtonElement>('.ask')];
    rows[1]?.focus();
    rows[1]?.click();
    await fixture.whenStable();
    expect(copy).toHaveBeenLastCalledWith('Brief me on my newest issue');
    expect(text('.cp')).toEqual(['Copy', 'Copied', 'Copy']);
    expect(document.activeElement).toBe(el.querySelectorAll('.ask')[1]);
    await vi.advanceTimersByTimeAsync(200);
    expect(document.getElementById(ANNOUNCER_ID)?.textContent).toBe(
      'Copied. Paste it in your assistant.',
    );
    rows[0]?.click();
    await fixture.whenStable();
    expect(text('.cp')).toEqual(['Copied', 'Copy', 'Copy']);
  });

  it('says Not connected after Deny, asks nothing, and sends nothing out', async () => {
    const { el, server, text } = await render(null, 'denied');
    expect(text('h1')).toEqual(['Not connected']);
    expect(text('.who')).toEqual(['Nothing was shared. You can close this tab.']);
    expect(text('a')).toEqual(['Connect your assistant']);
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/connect');
    expect(server.calls).toEqual([]);
    expect(el.querySelectorAll('circle.ring')).toHaveLength(4);
    expect(el.querySelectorAll('circle.pulse, circle.arrive, [data-orbit="bot"]')).toHaveLength(0);
  });

  it('reads a repeated result by its first value, as the title does', async () => {
    const { text } = await render(null, ['denied', 'ok']);
    expect(text('h1')).toEqual(['Not connected']);
  });
});
