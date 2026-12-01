import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { IdeasPlace, IdeasPlaces, Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { NOW } from '../ui/format/now';
import { IdeasPlacesPage } from './ideas-places-page';

@Component({ template: '<p i18n>a list</p>' })
class List {}

const IDEA: IdeasPlace = {
  key: 'IDEA',
  parentKey: null,
  name: 'Ideas',
  onBoard: true,
  archived: false,
};
const DSPI: IdeasPlace = {
  key: 'DSPI',
  parentKey: 'DSP',
  name: 'Dispatch',
  onBoard: true,
  archived: false,
};
const JAN = { id: '019aa0c0-0000-7000-8000-000000000004', name: 'Jan S.', image: null };
const PLACES: IdeasPlaces = {
  places: [
    { key: 'IDEA', parentKey: null, name: 'Ideas', readers: 'organisation', latest: null },
    {
      key: 'DSPI',
      parentKey: 'DSP',
      name: 'Dispatch',
      readers: 'project',
      latest: { by: JAN, at: new Date(2026, 10, 30, 9, 12).toISOString() },
    },
  ],
  startable: [{ key: 'DPF', name: 'Depot floor' }],
};
const ME: Me = {
  ...ANNA,
  ideasBoard: { key: 'IDEA', onBoard: true, archived: false },
  ideasBoards: [
    IDEA,
    DSPI,
    { ...DSPI, key: 'YRDI', parentKey: 'YRD', name: 'Yard', archived: true },
  ],
};

/** Workspace › Ideas on Monday 30 November 2026, 15:00, `GET /ideas/places` answering `places`. */
async function render(places: Reply | readonly Reply[], more: Record<string, Reply> = {}) {
  const server = fakeServer({ 'GET /ideas/places': places, ...more });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'ideas', component: IdeasPlacesPage },
        { path: 'projects/:key/ideas', component: List },
      ]),
      { provide: NOW, useValue: () => new Date(2026, 10, 30, 15, 0) },
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ME) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/ideas');
  await harness.fixture.whenStable();
  const el = harness.fixture.nativeElement as HTMLElement;
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const rows = () =>
    [...el.querySelectorAll('li.place')].map((row) => [
      words(row.querySelector('a')),
      row.querySelector('a')?.getAttribute('href'),
      ...[...row.querySelectorAll('.line')].map((line) => words(line)),
    ]);
  return { harness, el, words, rows, server };
}

describe('IdeasPlacesPage (Ideas per project design, "Workspace › Ideas")', () => {
  afterEach(() => vi.restoreAllMocks());

  it('draws one row per place, its name the link, who reads it and its newest update, with the heading and lead', async () => {
    const { el, words, rows } = await render({ status: 200, body: PLACES });
    expect([words(el.querySelector('h1')), words(el.querySelector('app-page-header p'))]).toEqual([
      'Ideas',
      'Every place where ideas are weighed that you can read.',
    ]);
    expect(rows()).toEqual([
      [
        "The organisation's ideas",
        '/projects/IDEA/ideas',
        'Everyone in the organisation reads them.',
        'No updates yet.',
      ],
      [
        "Dispatch's ideas",
        '/projects/DSP/ideas',
        'Everyone who reads Dispatch reads them.',
        'Latest update by Jan S., Today, 09:12.',
      ],
    ]);
    // The link is described by the row's sentences, and nothing on the page is a count.
    const link = el.querySelector('li.place a');
    expect(
      link
        ?.getAttribute('aria-describedby')
        ?.split(' ')
        .map((id) => words(el.querySelector(`#${id}`))),
    ).toEqual(['Everyone in the organisation reads them.', 'No updates yet.']);
    const shown = el.cloneNode(true) as HTMLElement;
    shown.querySelectorAll('time').forEach((time) => time.remove());
    expect(shown.textContent).not.toMatch(/[0-9]/);
  });

  it('draws the rows from the session before the answer, the update’s line held by a placeholder', async () => {
    let answer: (reply: Response) => void = () => undefined;
    const server = fakeServer({});
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
      String(input).endsWith('/ideas/places')
        ? new Promise((resolve) => (answer = resolve))
        : server.fetch(input, init),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'ideas', component: IdeasPlacesPage }]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ME) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/ideas');
    harness.fixture.detectChanges();
    const el = harness.fixture.nativeElement as HTMLElement;
    expect([...el.querySelectorAll('li.place a')].map((a) => a.textContent?.trim())).toEqual([
      "The organisation's ideas",
      "Dispatch's ideas",
    ]);
    expect(el.querySelectorAll('li.place .wl-skeleton')).toHaveLength(2);
    expect(el.querySelector('.start')).toBeNull();
    answer(new Response(JSON.stringify(PLACES), { status: 200 }));
    await harness.fixture.whenStable();
    expect(el.querySelectorAll('li.place .wl-skeleton')).toHaveLength(0);
    expect(el.querySelector('.start')).not.toBeNull();
  });

  it('puts a start line at the foot for each project the person may start, which starts it and opens its Ideas', async () => {
    const { harness, el, words, server } = await render(
      { status: 200, body: PLACES },
      { 'POST /projects/DPF/ideas': { status: 201, body: { key: 'DPFI', version: 1 } } },
    );
    const line = el.querySelector('.start p');
    expect(words(line)).toBe('Depot floor has no Ideas. Start them');
    line?.querySelector('button')?.click();
    await harness.fixture.whenStable();
    expect(server.calls.filter((call) => call.method === 'POST').map((call) => call.path)).toEqual([
      '/projects/DPF/ideas',
    ]);
    expect(TestBed.inject(Router).url).toBe('/projects/DPF/ideas');
  });

  it('starts once on a second press while the first start is on its way', async () => {
    const { harness, el, server } = await render(
      { status: 200, body: PLACES },
      { 'POST /projects/DPF/ideas': { status: 201, body: { key: 'DPFI', version: 1 } } },
    );
    const button = el.querySelector<HTMLButtonElement>('.start button');
    button?.click();
    button?.click();
    await harness.fixture.whenStable();
    expect(server.calls.filter((call) => call.method === 'POST')).toHaveLength(1);
  });

  it('says a refused start under its line, and keeps the page', async () => {
    const { harness, el, words } = await render(
      { status: 200, body: PLACES },
      {
        'POST /projects/DPF/ideas': {
          status: 409,
          body: { statusCode: 409, code: 'ideas_key_taken', message: 'No key is free.' },
        },
      },
    );
    el.querySelector<HTMLButtonElement>('.start button')?.click();
    await harness.fixture.whenStable();
    expect(words(el.querySelector('.start [role="alert"]'))).toBe(
      "No key is free for Depot floor's ideas.",
    );
    expect(TestBed.inject(Router).url).toBe('/ideas');
  });

  it('keeps the rows when the read fails, and offers Try again in place of the start lines', async () => {
    const { el, rows } = await render([
      { status: 500, body: { statusCode: 500, code: 'internal', message: 'Internal' } },
      { status: 200, body: PLACES },
    ]);
    expect(rows().map((row) => row.slice(0, 3))).toEqual([
      [
        "The organisation's ideas",
        '/projects/IDEA/ideas',
        'Everyone in the organisation reads them.',
      ],
      ["Dispatch's ideas", '/projects/DSP/ideas', 'Everyone who reads Dispatch reads them.'],
    ]);
    expect(el.querySelectorAll('li.place .wl-skeleton')).toHaveLength(0);
    expect(el.querySelector('app-page-state')).not.toBeNull();
    expect(el.querySelector('.start')).toBeNull();
  });
});
