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
  openIssueCount: 12,
  description: 'Field crew app and offline sync',
  assignedToMe: 3,
  activity: Array<number>(14).fill(0),
  lastChangeAt: '2026-11-20T14:35:00.000Z',
  recentActors: [],
};
async function render(me: Me, reply: Reply) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(fakeServer({ 'GET /projects': reply }).fetch);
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
  return { el, text, create: el.querySelector('a[href="/projects/new"]') };
}

describe('ProjectListPage', () => {
  afterEach(() => vi.restoreAllMocks());
  it('shows a card per project and one main action for those who may create', async () => {
    const { el, text, create } = await render(ANNA, { status: 200, body: [FLT] });
    expect(text('h1')).toEqual(['Projects']);
    expect(text('a.card')).toEqual(['Fleet FLT 12 open']);
    expect(el.querySelector('a.card')?.getAttribute('href')).toBe('/projects/FLT');
    expect([create?.textContent?.trim(), el.querySelectorAll('.wl-btn--accent').length]).toEqual([
      'New project',
      1,
    ]);
  });
  it('keeps "New project" from a Member', async () => {
    expect((await render(PIOTR, { status: 200, body: [FLT] })).create).toBeNull();
  });
  it.each([
    [ANNA, 'No projects yet. Create the first one to start tracking issues.'],
    [PIOTR, 'No projects yet. Ask an Owner or Admin to create one.'],
  ])('invites the first project, or says who can create one', async (me, sentence) => {
    expect((await render(me, { status: 200, body: [] })).el.textContent).toContain(sentence);
  });
  it('says so when the list cannot be loaded', async () => {
    expect((await render(ANNA, 'offline')).text('[role="alert"]')).toEqual([
      'The projects could not be loaded. Reload the page to try again.',
    ]);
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
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Loading projects…');
  });
});
