import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ProjectListPage } from './project-list-page';

const FLT = {
  id: '019aa0c0-0000-7000-8000-000000000100',
  key: 'FLT',
  name: 'Fleet',
  description: 'Field crew app and offline sync',
  assignedToMe: 3,
  activity: Array<number>(14).fill(0),
  lastChangeAt: '2026-11-20T14:35:00.000Z',
  recentActors: [],
  visibility: 'organisation',
  kind: 'delivery',
  archivedAt: null,
  sprints: true,
  role: 'Admin',
};
async function render(me: Me, reply: Reply, server = fakeServer({ 'GET /projects': reply })) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(ProjectListPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    [...el.querySelectorAll(selector)].map((node) => node.textContent?.replace(/\s+/g, ' ').trim());
  /** The names of the project links: the text each shows. */
  const names = () =>
    [...el.querySelectorAll('app-project-list a.wl-row-link')].map((link) =>
      link.textContent?.trim(),
    );
  return { fixture, el, text, names, create: el.querySelector('a[href="/projects/new"]') };
}

describe('ProjectListPage', () => {
  afterEach(() => vi.restoreAllMocks());
  it('shows a row per project and one main action for those who may create', async () => {
    const { el, text, names, create } = await render(ANNA, { status: 200, body: [FLT] });
    expect([text('h1'), names()]).toEqual([['Projects'], ['Fleet']]);
    expect(el.querySelector('app-project-list a')?.getAttribute('href')).toBe('/projects/FLT');
    // The list was on its way when the page opened, so its rows fade in.
    expect(el.querySelector('app-project-list .wl-stagger')).not.toBeNull();
    expect([create?.textContent?.trim(), el.querySelectorAll('.wl-btn--accent').length]).toEqual([
      'New project',
      1,
    ]);
  });
  it('keeps "New project" from a Member', async () => {
    expect((await render(PIOTR, { status: 200, body: [FLT] })).create).toBeNull();
  });
  it('invites the first project in the empty state, its one main action, with no page lead to repeat it', async () => {
    const { el, text } = await render(ANNA, { status: 200, body: [] });
    expect([text('h1'), text('h2'), text('p'), text('a')]).toEqual([
      ['Projects'],
      ['Start with your first project'],
      [
        'A project holds the issues of one team. Pick a template and you can add the first issue a minute from now.',
      ],
      ['New project', 'New project'],
    ]);
    // The header keeps New project as the one orange button; the stage's is the same action in ink.
    expect([
      el.querySelectorAll('.wl-btn--accent').length,
      el.querySelector('app-page-header .wl-btn--accent')?.textContent?.trim(),
      el.querySelector('app-empty-state .wl-btn--ink')?.textContent?.trim(),
      el.querySelector('app-empty-state')?.hasAttribute('data-fill'),
      el.querySelectorAll('app-empty-state circle.pulse').length,
    ]).toEqual([1, 'New project', 'New project', true, 6]);
  });
  it('tells a Member who can create the first project, with nothing to click', async () => {
    const { text } = await render(PIOTR, { status: 200, body: [] });
    expect([text('h2'), text('p'), text('a')]).toEqual([
      ['No projects yet'],
      ['Ask an Owner or Admin to create one.'],
      [],
    ]);
  });
  it('says so when the list cannot be loaded, under the heading alone, and asks again on Try again', async () => {
    const server = fakeServer({ 'GET /projects': ['offline', { status: 200, body: [FLT] }] });
    const { el, text, names, fixture } = await render(ANNA, 'offline', server);
    expect([text('h1'), text('.wl-lead'), text('[role="alert"]'), text('a')]).toEqual([
      ['Projects'],
      [''],
      ['The projects could not be loaded.'],
      [],
    ]);
    const h1 = el.querySelector('h1');
    const retry = el.querySelector('button');
    retry?.focus();
    retry?.click();
    await fixture.whenStable();
    expect([text('[role="alert"]'), names(), text('.wl-lead')]).toEqual([
      [],
      ['Fleet'],
      ['Pick a project to open it.'],
    ]);
    // The same heading, now with the focus Try again had.
    await vi.waitFor(() => expect(document.activeElement).toBe(h1));
    expect(el.querySelector('h1')).toBe(h1);
  });
  it('asks once while a retry runs, keeps focus on Try again and says a second failure again', async () => {
    const server = fakeServer({ 'GET /projects': 'offline' });
    let release = () => undefined as void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let calls = 0;
    const { el, fixture } = await render(ANNA, 'offline', {
      calls: server.calls,
      fetch: async (input, init) => {
        if (++calls === 2) await held;
        return server.fetch(input, init);
      },
    });
    const first = el.querySelector('[role="alert"]');
    const retry = el.querySelector('button') as HTMLButtonElement;
    retry.focus();
    retry.click();
    retry.click();
    await vi.waitFor(() => expect(retry.getAttribute('aria-busy')).toBe('true'));
    retry.click();
    expect(calls).toBe(2);
    release();
    await fixture.whenStable();
    const second = el.querySelector('[role="alert"]');
    expect([
      calls,
      second?.textContent?.trim(),
      second === first,
      retry.isConnected,
      retry.getAttribute('aria-busy'),
      document.activeElement,
    ]).toEqual([2, 'The projects could not be loaded.', false, true, null, retry]);
  });
  it('says it is loading until the list arrives', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => undefined));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const fixture = TestBed.createComponent(ProjectListPage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect([
      [...el.querySelectorAll('h1')].map((h1) => h1.textContent?.trim()),
      el.querySelector('[role="status"]')?.textContent?.trim(),
      el.querySelector('.wl-lead')?.textContent,
      el.querySelector('a'),
    ]).toEqual([['Projects'], 'Loading projects…', '', null]);
    // Placeholder rows in the shape of the list, hidden from screen readers: the status says it.
    expect(el.querySelector('[aria-hidden="true"] app-project-list .wl-skeleton')).not.toBeNull();
  });
  it('shows a list it already has at once, without fading its rows in again', async () => {
    const server = fakeServer({ 'GET /projects': { status: 200, body: [FLT] } });
    const first = await render(ANNA, { status: 200, body: [FLT] }, server);
    first.fixture.destroy();
    const again = TestBed.createComponent(ProjectListPage);
    again.detectChanges();
    const el = again.nativeElement as HTMLElement;
    expect([
      el.querySelector('[role="status"]'),
      el.querySelector('app-project-list a')?.getAttribute('href'),
      el.querySelector('.wl-stagger'),
    ]).toEqual([null, '/projects/FLT', null]);
    await again.whenStable();
  });
  const HRB = {
    ...FLT,
    id: '019aa0c0-0000-7000-8000-000000000101',
    key: 'HRB',
    name: 'Harbour',
    description: 'Port gate scheduling, finished in October',
    archivedAt: '2026-11-13T10:00:00.000Z',
  };
  it('lists archived projects after the others under a closed "Archived" disclosure, quiet and still links', async () => {
    const { el, fixture } = await render(ANNA, { status: 200, body: [HRB, FLT] });
    const lists = el.querySelectorAll('app-project-list');
    expect(lists).toHaveLength(2);
    expect(
      [...(lists[0]?.querySelectorAll('a.wl-row-link') ?? [])].map((link) =>
        link.textContent?.trim(),
      ),
    ).toEqual(['Fleet']);
    const archived = el.querySelector('app-disclosure');
    const toggle = archived?.querySelector('button');
    expect([toggle?.textContent?.trim(), toggle?.getAttribute('aria-expanded')]).toEqual([
      'Archived',
      'false',
    ]);
    // After the main list in the page's order.
    expect(lists[0]?.compareDocumentPosition(archived!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    toggle?.click();
    await fixture.whenStable();
    const row = archived?.querySelector('.wl-row');
    expect(row?.querySelector('a.wl-row-link')?.getAttribute('href')).toBe('/projects/HRB');
    expect(row?.querySelector('.archived')?.textContent?.trim()).toMatch(
      /^Archived 13 Nov(?: 2026)?$/, // the year shows once it is not this year
    );
    // Quiet: the tile greyed by its own input (frame 13); the name's second text colour is checked in Chrome (jsdom resolves no colour tokens).
    const tile = row?.querySelector('app-project-tile svg');
    expect(tile ? getComputedStyle(tile).filter : null).toBe('grayscale(1)');
  });
  it('shows no Archived disclosure when none is archived', async () => {
    const { el } = await render(ANNA, { status: 200, body: [FLT] });
    expect(el.querySelector('app-disclosure')).toBeNull();
  });
  it('says every project is archived, off the stage, then the disclosure, when every project is archived', async () => {
    const { el, text } = await render(ANNA, { status: 200, body: [HRB] });
    expect([text('h2'), text('app-empty-state p'), text('app-empty-state a')]).toEqual([
      ['Every project is archived'],
      ['Open one under Archived to read it, or start a new one.'],
      ['New project'],
    ]);
    const block = el.querySelector('app-empty-state');
    // No stage and no scene: the disclosure after the block stays where it can be reached and seen.
    expect([block?.hasAttribute('data-fill'), block?.querySelector('app-beacon-backdrop')]).toEqual(
      [false, null],
    );
    expect(block?.compareDocumentPosition(el.querySelector('app-disclosure')!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    TestBed.resetTestingModule();
    const member = await render(PIOTR, { status: 200, body: [HRB] });
    expect([member.text('h2'), member.text('app-empty-state p')]).toEqual([
      ['Every project is archived'],
      ['Open one under Archived to read it. Ask an Owner or Admin for a new one.'],
    ]);
  });
  it('leaves the Ideas board out, archived or not: the sidebar’s Ideas reaches it', async () => {
    const board = {
      ...FLT,
      id: '019aa0c0-0000-7000-8000-000000000130',
      key: 'IDEA',
      name: 'Ideas',
      kind: 'ideas',
    };
    const { names, el } = await render(ANNA, { status: 200, body: [FLT, board] });
    expect([names(), el.querySelector('app-disclosure')]).toEqual([['Fleet'], null]);
    TestBed.resetTestingModule();
    const alone = await render(ANNA, {
      status: 200,
      body: [{ ...board, archivedAt: '2026-11-13T10:00:00.000Z' }],
    });
    expect([alone.text('app-empty-state h2'), alone.el.querySelector('app-disclosure')]).toEqual([
      ['Start with your first project'],
      null,
    ]);
  });
});
