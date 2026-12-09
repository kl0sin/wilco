import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Me, WilcoVersion } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { UpdateLine } from './update-line';

@Component({
  imports: [UpdateLine],
  template: '<aside><app-update-line /><a class="wl-nav-link" href="/help" i18n>Help</a></aside>',
})
class Foot {}

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const ADMIN: Me = { ...ANNA, organisationRole: 'Admin' };
const PATCH: WilcoVersion = {
  current: '0.1.1',
  checkedAt: '2026-12-10T08:12:00.000Z',
  newest: {
    version: '0.1.2',
    url: 'https://github.com/kl0sin/wilco/releases/tag/v0.1.2',
    publishedAt: '2026-12-09T08:00:00Z',
    kind: 'patch',
  },
};

async function render(reply: Reply, me: Me = ANNA) {
  const server = fakeServer({ 'GET /organisation/version': reply });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(Foot);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
  };
  await settle();
  const asked = () => server.calls.filter((call) => call.path === '/organisation/version').length;
  const line = () => el.querySelector('app-update-line a');
  return { el, settle, asked, line };
}

describe('UpdateLine', () => {
  afterEach(() => vi.restoreAllMocks());

  it('while a newer wilco is out, an Owner gets one row above Help, drawn as Help, linking to the section', async () => {
    const { el, line, asked } = await render({ status: 200, body: PATCH });
    expect(words(line())).toBe('wilco 0.1.2 is out');
    expect(line()?.getAttribute('href')).toBe('/settings#version');
    expect(line()?.className).toBe('wl-nav-link');
    // Folded, the tooltip names it, and the label stays its accessible name.
    expect(line()?.getAttribute('data-tip')).toBe('wilco 0.1.2 is out');
    expect(line()?.querySelector('.wl-box app-icon')).not.toBeNull();
    expect(words(line()?.querySelector('.wl-nav-label'))).toBe('wilco 0.1.2 is out');
    // Nothing that counts or calls attention: no badge, no dot, no key cap.
    expect(line()?.querySelector('.wl-end, .wl-dot, app-changed-mark')).toBeNull();
    const rows = [...el.querySelectorAll('aside a')].map((a) => words(a));
    expect(rows).toEqual(['wilco 0.1.2 is out', 'Help']);
    expect(asked()).toBe(1);
  });

  it('an Admin gets it too', async () => {
    const { line } = await render({ status: 200, body: PATCH }, ADMIN);
    expect(words(line())).toBe('wilco 0.1.2 is out');
  });

  it('shows nothing when this is the newest, or before any check', async () => {
    const { line } = await render({ status: 200, body: { ...PATCH, newest: null } });
    expect(line()).toBeNull();
  });

  it('shows nothing when the version could not be read', async () => {
    const { line } = await render('offline');
    expect(line()).toBeNull();
  });

  it('a Member sees nothing and the web never asks', async () => {
    const { el, line, asked } = await render({ status: 200, body: PATCH }, PIOTR);
    expect(line()).toBeNull();
    expect(words(el.querySelector('app-update-line'))).toBe('');
    expect(asked()).toBe(0);
  });
});
