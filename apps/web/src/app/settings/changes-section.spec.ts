import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ConfigChangePage, ProjectSettings } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { ANNOUNCE_DELAY_MS } from '../ui/atoms/announce';
import { BUSY_DELAY_MS } from '../ui/atoms/button';
import { fakeClock } from '../ui/atoms/testing';
import { NOW } from '../ui/format/now';
import { ChangesSection } from './changes-section';
import { SettingsStore } from './settings.store';
import { FLEET_CHANGES, FLEET_SETTINGS, answered, changeEntry } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const announced = () => document.getElementById('wl-announcer')?.textContent ?? '';

async function render(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer({ 'GET /projects/FLT/settings': ok(FLEET_SETTINGS), ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      SettingsStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      // A fixed clock in the viewer's zone: 2026, so an entry of 2025 shows its year. Times in UTC, whatever the machine's zone.
      { provide: NOW, useValue: () => new Date(2026, 10, 22, 12, 0) },
      { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const store = TestBed.inject(SettingsStore);
  await store.load('FLT');
  const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
  const fixture = TestBed.createComponent(ChangesSection);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await tick();
    await fixture.whenStable();
  };
  await settle();
  const rows = () =>
    [...el.querySelectorAll('ol li')].map((row) => [
      text(row.querySelector('.sentence')),
      text(row.querySelector('time')),
    ]);
  const more = () =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => text(node) === 'Show earlier changes',
    );
  return { fixture, el, server, store, toast, settle, rows, more };
}

describe('ChangesSection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.getElementById('wl-announcer')?.remove();
  });

  it('lists entries newest first with face, sentence and time, under its heading and lead', async () => {
    const { el, rows } = await render({ 'GET /projects/FLT/changes': ok(FLEET_CHANGES) });
    expect(text(el.querySelector('h2'))).toBe('Changes');
    expect(text(el.querySelector('.lead'))).toBe(
      'Every change to these settings, newest first. Entries cannot be edited or deleted.',
    );
    expect(rows().slice(0, 2)).toEqual([
      [
        'Anna K. removed the status Ready for QA and moved its issues to In QA.',
        'Sat 21 Nov, 10:48',
      ],
      ['Jan S. made Fleet private.', 'Fri 20 Nov, 16:05'],
    ]);
    const first = el.querySelector('ol li');
    expect(first?.querySelector('app-face')?.getAttribute('aria-hidden')).toBe('true');
    expect(first?.querySelector('time')?.getAttribute('datetime')).toBe('2026-11-21T10:48:00.000Z');
  });

  it('names an actor no longer in the list "Somebody", with the empty face', async () => {
    const { el, rows } = await render({ 'GET /projects/FLT/changes': ok(FLEET_CHANGES) });
    expect(rows()[2]?.[0]).toBe('Somebody reordered the statuses.');
    expect(
      el.querySelectorAll('ol li')[2]?.querySelector('app-person-label svg.empty'),
    ).not.toBeNull();
  });

  it('adds the year to the time of an entry outside the current year', async () => {
    const { rows } = await render({ 'GET /projects/FLT/changes': ok(FLEET_CHANGES) });
    expect(rows()[3]).toEqual([
      'Anna K. changed the project’s name and description.',
      'Mon 15 Dec 2025, 09:12',
    ]);
  });

  it('shows earlier changes without a number and appends them, keeping focus on the button while they load', async () => {
    const older: ConfigChangePage = {
      items: [
        changeEntry(1, { action: 'project_created', occurredAt: '2025-11-01T08:00:00.000Z' }),
      ],
      nextCursor: null,
    };
    const { el, more, settle, rows, server } = await render({
      'GET /projects/FLT/changes': ok(FLEET_CHANGES),
      'GET /projects/FLT/changes?cursor=page-2': ok(older),
    });
    expect(text(more())).toBe('Show earlier changes');
    more()?.focus();
    more()?.click();
    await settle();
    expect(server.calls.at(-1)?.path).toBe('/projects/FLT/changes?cursor=page-2');
    expect(rows().at(-1)?.[0]).toBe('Anna K. created Fleet.');
    expect(rows()).toHaveLength(5);
    // The last page takes the button away: focus goes to the first entry that arrived.
    expect(more()).toBeUndefined();
    expect(document.activeElement).toBe(el.querySelectorAll('ol li')[4]);
  });

  it('says it is loading earlier changes when the wait lasts', async () => {
    const { fixture, more, server } = await render({
      'GET /projects/FLT/changes': ok(FLEET_CHANGES),
    });
    const fake = vi.mocked(globalThis.fetch).getMockImplementation();
    vi.mocked(globalThis.fetch).mockImplementation((input, init) =>
      String(input).includes('cursor')
        ? new Promise<Response>(() => undefined)
        : fake!(input, init),
    );
    const elapse = fakeClock(fixture);
    more()?.click();
    await elapse(BUSY_DELAY_MS + ANNOUNCE_DELAY_MS - 1);
    expect(announced()).toBe('');
    await elapse(1);
    expect(announced()).toBe('Loading earlier changes…');
    expect(more()?.getAttribute('aria-busy')).toBe('true');
    expect(server.calls.length).toBeGreaterThan(0);
  });

  it('says when earlier changes could not be loaded, and keeps the button', async () => {
    const { more, settle, toast, rows } = await render({
      'GET /projects/FLT/changes': ok(FLEET_CHANGES),
      'GET /projects/FLT/changes?cursor=page-2': 'offline',
    });
    more()?.click();
    await settle();
    expect(toast).toHaveBeenCalledWith('Earlier changes could not be loaded. Try again.');
    expect([rows().length, !!more()]).toEqual([4, true]);
  });

  it('shows a new project’s list with its creation entry alone', async () => {
    const { rows, more } = await render({
      'GET /projects/FLT/changes': ok({
        items: [changeEntry(1, { action: 'project_created' })],
        nextCursor: null,
      }),
    });
    expect(rows()).toEqual([['Anna K. created Fleet.', 'Sat 21 Nov, 10:48']]);
    expect(more()).toBeUndefined();
  });

  it('shows loading and failed with Try again', async () => {
    const { el, settle, rows } = await render({
      'GET /projects/FLT/changes': ['offline', ok(FLEET_CHANGES)],
    });
    expect(text(el.querySelector('[role="alert"]'))).toContain(
      'The changes could not be loaded. Check your connection and try again.',
    );
    [...el.querySelectorAll<HTMLButtonElement>('button')]
      .find((node) => text(node) === 'Try again')
      ?.click();
    await settle();
    expect(rows()).toHaveLength(4);
  });

  it('shows the loading state with its sentence while the first page is on its way', async () => {
    const server = fakeServer({ 'GET /projects/FLT/settings': ok(FLEET_SETTINGS) });
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
      String(input).includes('/changes')
        ? new Promise<Response>(() => undefined)
        : server.fetch(input, init),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        SettingsStore,
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    await TestBed.inject(SettingsStore).load('FLT');
    const fixture = TestBed.createComponent(ChangesSection);
    fixture.detectChanges();
    await tick();
    const el = fixture.nativeElement as HTMLElement;
    expect(text(el.querySelector('[role="status"]'))).toBe('Loading the changes…');
  });

  it('reads its first page again after a settings command was answered', async () => {
    const { store, settle, server } = await render({
      'GET /projects/FLT/changes': ok(FLEET_CHANGES),
      'POST /projects/FLT/archive': ok(answered(FLEET_SETTINGS as ProjectSettings)),
    });
    const before = server.calls.filter((call) => call.path === '/projects/FLT/changes').length;
    await store.send('archive', 'post', '/archive', {});
    await settle();
    expect(server.calls.filter((call) => call.path === '/projects/FLT/changes').length).toBe(
      before + 1,
    );
  });

  it('keeps the earlier changes it shows when the project is read again at the same configuration version', async () => {
    const older: ConfigChangePage = {
      items: [changeEntry(1, { action: 'project_created' })],
      nextCursor: 'page-3',
    };
    const { store, more, settle, rows, server } = await render({
      'GET /projects/FLT/changes': ok(FLEET_CHANGES),
      'GET /projects/FLT/changes?cursor=page-2': ok(older),
    });
    more()?.click();
    await settle();
    const shown = rows().length;
    const firsts = () =>
      server.calls.filter((call) => call.path === '/projects/FLT/changes').length;
    const before = firsts();
    // A re-read that does not move the version (a role lowered, the page opened again): a new answer, the same configuration.
    await store.load('FLT');
    await settle();
    expect([rows().length, firsts()]).toEqual([shown, before]);
  });

  it('wraps a long subject name inside the sentence and keeps the time in its column', async () => {
    const long = 'Waiting on the decision of the north depot head 24';
    const { rows } = await render({
      'GET /projects/FLT/changes': ok({
        items: [changeEntry(9, { action: 'status_added', subject: long })],
        nextCursor: null,
      }),
    });
    expect(rows()[0]).toEqual([`Anna K. added the status ${long}.`, 'Sat 21 Nov, 10:48']);
  });
});
