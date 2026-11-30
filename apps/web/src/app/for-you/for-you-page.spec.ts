import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { ForYou } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { ForYouProbe } from '../session/for-you-probe';
import { ForYouVisit } from '../session/for-you-visit';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { fakeClock } from '../ui/atoms/testing';
import { NOW } from '../ui/format/now';
import { ForYouPage } from './for-you-page';
import { FY_FOLLOW, FY_NEEDS, FY_NOW, fyCalm, fyMonday } from './testing';

const READ = 'GET /me/for-you';
const LOOK = 'POST /me/for-you/look';
const ok = (body: ForYou): Reply => ({ status: 200, body });
/** A later entry's query: since the visit's look, and when the visit began (the first read's time). */
const VISIT = `&visit=${encodeURIComponent(FY_NOW.toISOString())}`;

/** The page on Monday 09:40; `gate` holds the read's answer until it resolves. */
async function render(routes: Record<string, Reply | readonly Reply[]>, gate?: Promise<void>) {
  const server = fakeServer({ [LOOK]: { status: 204 }, ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (gate && String(input).startsWith('/api/v1/me/for-you')) await gate;
    return server.fetch(input, init);
  });
  const probe = { isNew: signal(true), cleared: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'issues/:key', children: [] }]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      { provide: ForYouProbe, useValue: probe },
      { provide: NOW, useValue: () => FY_NOW },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(ForYouPage);
  const tick = fakeClock(fixture);
  await tick(0);
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, server, probe, tick };
}

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const keys = (list: Element | null | undefined) =>
  [...(list?.querySelectorAll('li app-issue-key') ?? [])].map((key) => words(key));
const part = (el: HTMLElement, heading: string) =>
  [...el.querySelectorAll('section')].find(
    (section) => words(section.querySelector('h2')) === heading,
  );

describe('ForYouPage (For you design, "The page")', () => {
  afterEach(() => vi.restoreAllMocks());

  it('has its host class, the chunk marker of scripts/initial-bundle.mjs', async () => {
    const { el } = await render({ [READ]: ok(fyMonday()) });
    expect(el.classList.contains('wl-for-you')).toBe(true);
  });

  it('draws the header, the since-line and the two parts in the server’s order, each a list labelled by its heading', async () => {
    const { el } = await render({ [READ]: ok(fyMonday()) });
    expect(words(el.querySelector('h1'))).toBe('For you');
    expect(words(el.querySelector('app-page-header'))).toContain(
      'What needs you, and what moved on what you follow',
    );
    expect(words(el.querySelector('.showing'))).toBe('Since your last look, Thu 26 Nov.');
    expect(el.querySelector('.showing time')?.getAttribute('datetime')).toBe(fyMonday().look);
    const needs = part(el, 'Needs you');
    const follow = part(el, 'On what you follow');
    expect(keys(needs)).toEqual(FY_NEEDS.map((item) => item.issue.key));
    expect(keys(follow)).toEqual(FY_FOLLOW.map((item) => item.issue.key));
    for (const section of [needs, follow]) {
      const list = section?.querySelector('ul');
      expect(list?.getAttribute('aria-labelledby')).toBe(section?.querySelector('h2')?.id);
      expect(list?.querySelectorAll(':scope > li.wl-row').length).toBeGreaterThan(0);
    }
    expect(el.textContent).not.toContain("Older moves are in each issue's Activity.");
  });

  it('says a first look, and that older moves are in each issue’s Activity when a part had more', async () => {
    const { el } = await render({
      [READ]: ok(fyMonday({ look: null, older: { needs: true, follow: false } })),
    });
    expect(words(el.querySelector('.showing'))).toBe('This is your first look.');
    expect(words(part(el, 'Needs you'))).toContain("Older moves are in each issue's Activity.");
    expect(words(part(el, 'On what you follow'))).not.toContain('Older moves');
  });

  it('says "Nothing needs you." under Needs you when only what you follow has rows', async () => {
    const { el } = await render({ [READ]: ok(fyMonday({ needs: [] })) });
    const needs = part(el, 'Needs you');
    expect(words(needs?.querySelector('h2'))).toBe('Needs you');
    expect(words(needs?.querySelector('p'))).toBe('Nothing needs you.');
    expect(needs?.querySelector('ul')).toBeNull();
    expect(keys(part(el, 'On what you follow'))).toHaveLength(FY_FOLLOW.length);
  });

  it('is calm with nothing in either part: "Nothing needs you." alone, no since-line, no parts', async () => {
    const { el } = await render({ [READ]: ok(fyCalm()) });
    expect(words(el.querySelector('.calm'))).toBe('Nothing needs you.');
    expect(el.querySelector('.showing')).toBeNull();
    expect(el.querySelectorAll('h2, ul')).toHaveLength(0);
  });

  it('stamps the look once, with the read’s own time, after the read was drawn, then clears the mark', async () => {
    const { server, probe, tick, el } = await render({ [READ]: ok(fyMonday()) });
    await tick(0);
    const looks = server.calls.filter((call) => `${call.method} ${call.path}` === LOOK);
    expect(looks).toEqual([
      { method: 'POST', path: '/me/for-you/look', body: { readAt: FY_NOW.toISOString() } },
    ]);
    expect(probe.cleared).toHaveBeenCalledTimes(1);
    expect(el.querySelectorAll('li').length).toBe(FY_NEEDS.length + FY_FOLLOW.length);
    // A return to the tab reads nothing again: the order stays as drawn for the visit.
    document.dispatchEvent(new Event('visibilitychange'));
    await tick(60_000);
    expect(server.calls.filter((call) => call.path.startsWith('/me/for-you')).length).toBe(2);
  });

  it('keeps the visit’s look for the app session: a later entry reads since it and says when the visit began', async () => {
    const since = `${READ}?since=${encodeURIComponent(fyMonday().look ?? '')}${VISIT}`;
    const first = await render({ [READ]: ok(fyMonday()), [since]: ok(fyMonday()) });
    expect(first.server.calls[0]?.path).toBe('/me/for-you');
    const visit = TestBed.inject(ForYouVisit);
    expect(visit.since()).toBe(fyMonday().look);
    first.fixture.destroy();
    const again = TestBed.createComponent(ForYouPage);
    const settle = fakeClock(again);
    await settle(0);
    await settle(0);
    const reads = first.server.calls.filter((call) => call.method === 'GET');
    expect(reads.at(-1)?.path).toBe(
      `/me/for-you?since=${encodeURIComponent(fyMonday().look ?? '')}${VISIT}`,
    );
    // The line still names the visit's look, not the time the read was asked from.
    expect(words((again.nativeElement as HTMLElement).querySelector('.showing'))).toBe(
      'Since your last look, Thu 26 Nov.',
    );
  });

  it('keeps the rows’ places on a return: a newer act moves no row, a new row comes after, a row the read no longer holds leaves', async () => {
    const [first, second, ...others] = FY_NEEDS;
    const since = `${READ}?since=${encodeURIComponent(fyMonday().look ?? '')}${VISIT}`;
    const later = {
      ...(second as (typeof FY_NEEDS)[number]),
      at: FY_NOW.toISOString(),
      opened: true,
    };
    const fresh = fyMonday().follow[0] as (typeof FY_FOLLOW)[number];
    const page = await render({
      [READ]: ok(fyMonday()),
      // On the return the read orders the rows otherwise (the second has a newer act and was opened), the first is no longer in it (opened since, or no longer readable), and a row is new.
      [since]: ok(
        fyMonday({
          needs: [
            ...[...others].reverse(),
            later,
            { ...fresh, issue: { ...fresh.issue, key: 'DSP-300' } },
          ],
        }),
      ),
    });
    page.fixture.destroy();
    const again = TestBed.createComponent(ForYouPage);
    const settle = fakeClock(again);
    await settle(0);
    await settle(0);
    const el = again.nativeElement as HTMLElement;
    const needs = part(el, 'Needs you');
    expect(keys(needs)).toEqual([
      ...FY_NEEDS.filter((item) => item !== first).map((item) => item.issue.key),
      'DSP-300',
    ]);
    expect(el.textContent).not.toContain(first?.issue.title);
    expect(needs?.querySelector('li')?.classList.contains('unread')).toBe(false);
  });

  it('keeps a visit per person: another person signed in in the same tab starts their own', async () => {
    const first = await render({ [READ]: ok(fyMonday()) });
    first.fixture.destroy();
    vi.spyOn(TestBed.inject(SessionClient), 'me').mockResolvedValue(PIOTR);
    await TestBed.inject(SessionStore).refresh();
    const again = TestBed.createComponent(ForYouPage);
    const settle = fakeClock(again);
    await settle(0);
    await settle(0);
    const reads = first.server.calls.filter((call) => call.method === 'GET');
    expect(reads.map((call) => call.path)).toEqual(['/me/for-you', '/me/for-you']);
  });

  it('reads a first look again from the start of time, so a return keeps what it showed', async () => {
    const since = `${READ}?since=${encodeURIComponent('1970-01-01T00:00:00.000Z')}${VISIT}`;
    const first = await render({
      [READ]: ok(fyMonday({ look: null })),
      [since]: ok(fyMonday({ look: '1970-01-01T00:00:00.000Z' })),
    });
    first.fixture.destroy();
    const again = TestBed.createComponent(ForYouPage);
    const settle = fakeClock(again);
    await settle(0);
    await settle(0);
    const reads = first.server.calls.filter((call) => call.method === 'GET');
    expect(reads.at(-1)?.path).toBe(
      `/me/for-you?since=${encodeURIComponent('1970-01-01T00:00:00.000Z')}${VISIT}`,
    );
    expect(words((again.nativeElement as HTMLElement).querySelector('.showing'))).toBe(
      'This is your first look.',
    );
  });

  it('draws nothing but the header while the read is on its way, the skeleton only after the busy delay, then the rows fading in', async () => {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const { el, tick } = await render({ [READ]: ok(fyMonday()) }, gate);
    expect(words(el.querySelector('h1'))).toBe('For you');
    const state = el.querySelector('app-page-state');
    expect(state?.querySelector('[role="status"]')?.textContent?.trim()).toBe('Loading For you…');
    // The placeholder is hidden and waits the app's busy delay before it fades in (page-state).
    expect(state?.querySelector('.placeholder')?.getAttribute('aria-hidden')).toBe('true');
    expect(state?.querySelectorAll('.placeholder .wl-skeleton').length).toBeGreaterThan(0);
    expect(el.querySelector('.showing, section')).toBeNull();
    open();
    await tick(0);
    expect(el.querySelector('app-page-state')).toBeNull();
    expect(el.querySelector('.parts')?.classList.contains('wl-fade-in')).toBe(true);
  });

  it('fails with its own words and Try again, leaving the mark as it was and stamping nothing', async () => {
    const { el, server, probe, tick } = await render({
      [READ]: [{ status: 500, body: { statusCode: 500, code: 'x', message: 'x' } }, ok(fyMonday())],
    });
    expect(words(el.querySelector('[role="alert"]'))).toBe('For you could not be loaded.');
    expect(probe.cleared).not.toHaveBeenCalled();
    expect(server.calls.some((call) => call.method === 'POST')).toBe(false);
    el.querySelector<HTMLButtonElement>('app-page-state button')?.click();
    await tick(0);
    await tick(0);
    expect(keys(part(el, 'Needs you'))).toHaveLength(FY_NEEDS.length);
    expect(probe.cleared).toHaveBeenCalledTimes(1);
  });

  it('goes to the issue’s page on a click (Enter follows the same link)', async () => {
    const { el, tick } = await render({ [READ]: ok(fyMonday()) });
    el.querySelector<HTMLAnchorElement>('a[href="/issues/DSP-253"]')?.click();
    await tick(0);
    expect(TestBed.inject(Router).url).toBe('/issues/DSP-253');
  });

  it('has no digit in its headings, its parts’ headings or its since-line (times aside)', async () => {
    const { el } = await render({ [READ]: ok(fyMonday()) });
    for (const node of el.querySelectorAll('h1, h2, .wl-lead'))
      expect(node.textContent).not.toMatch(/\d/);
    const line = el.querySelector('.showing')?.cloneNode(true) as HTMLElement;
    line.querySelector('time')?.remove();
    expect(line.textContent).not.toMatch(/\d/);
  });
});
