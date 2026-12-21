import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeServer, type Reply } from '../api/testing';
import { projectKeyOf } from './current-url';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ProjectSwitcher } from './project-switcher';
import { lastView, readRecent } from './recent-projects';

const ME = ANNA.user.id;

it.each([
  ['/projects/FLT', 'FLT'],
  ['/issues/FLT-449', 'FLT'],
  ['/projects/FLT?x=1', 'FLT'],
  ['/projects/new', null],
  ['/', null],
  ['/issues/FLT-0', null],
  ['/projectsX/FLT', null],
])('projectKeyOf(%j) is %j', (url, key) => {
  expect(projectKeyOf(url)).toBe(key);
});

describe('ProjectSwitcher', () => {
  const LIST: Reply = {
    status: 200,
    body: [
      {
        id: '019aa0c0-0000-7000-8000-000000000100',
        key: 'FLT',
        name: 'Fleet',
        description: null,
        assignedToMe: 3,
        activity: Array<number>(14).fill(0),
        lastChangeAt: '2026-11-20T14:35:00.000Z',
        recentActors: [],
        visibility: 'organisation',
        kind: 'delivery',
        archivedAt: null,
        sprints: true,
        role: 'Admin',
      },
      {
        id: '019aa0c0-0000-7000-8000-000000000110',
        key: 'OPS',
        name: 'Operations',
        description: null,
        assignedToMe: 0,
        activity: Array<number>(14).fill(0),
        lastChangeAt: null,
        recentActors: [],
        visibility: 'organisation',
        kind: 'delivery',
        archivedAt: null,
        sprints: true,
        role: 'Admin',
      },
    ],
  };
  async function at(url: string, replies: Reply | Reply[] = LIST, me = ANNA) {
    const server = fakeServer({ 'GET /projects': replies });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: ProjectSwitcher }]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    const settle = () => harness.fixture.whenStable();
    return {
      harness,
      el,
      settle,
      trigger: el.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]'),
    };
  }
  /** The words a person hears: the tile's key is drawn, aria-hidden. */
  const words = (node: Element | null | undefined) => {
    const copy = node?.cloneNode(true) as Element | undefined;
    copy?.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
    return copy?.textContent?.replace(/\s+/g, ' ').trim();
  };
  const field = () => document.querySelector<HTMLInputElement>('[role="combobox"]');
  const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')].map(words);
  const type = async (text: string, settle: () => Promise<void>) => {
    const input = field();
    if (!input) throw new Error('no field');
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const press = async (key: string, settle: () => Promise<void>) => {
    field()?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
  };
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('asks to choose a project away from one', async () => {
    expect(words((await at('/')).trigger)).toBe('Choose a project');
  });
  it('names the current project, and opens on Recent with it checked, the field focused', async () => {
    const { trigger, settle } = await at('/issues/FLT-449');
    expect([words(trigger), trigger?.getAttribute('aria-expanded')]).toEqual([
      'Fleet FLT',
      'false',
    ]);
    trigger?.click();
    await settle();
    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe(
      'Switch project',
    );
    expect(document.activeElement).toBe(field());
    expect(words(document.querySelector('[role="dialog"] .group'))).toBe('Recent');
    expect(options()).toEqual(['Fleet FLT (current)', 'Operations OPS']);
    expect(words(document.querySelector('[role="dialog"] a'))).toBe('All projects');
  });
  it('remembers the project in view as the most recent', async () => {
    await at('/projects/OPS/board');
    expect(readRecent(ME)).toEqual(['OPS']);
  });
  it('remembers the view a project is open on by its id, and not Settings or an issue', async () => {
    const OPS = '019aa0c0-0000-7000-8000-000000000110';
    const { harness, settle } = await at('/projects/OPS/board?scope=open');
    expect(lastView(OPS, ME)).toBe('board');
    for (const url of ['/projects/OPS/settings', '/issues/OPS-4', '/projects/OPS/members']) {
      await harness.navigateByUrl(url);
      await settle();
    }
    expect(lastView(OPS, ME)).toBe('board');
    await harness.navigateByUrl('/projects/OPS/releases/2.4');
    await settle();
    expect(lastView(OPS, ME)).toBe('releases');
  });
  it("remembers nothing for a project on its own Ideas' key's addresses", async () => {
    const FLT = '019aa0c0-0000-7000-8000-000000000100';
    const place = { key: 'FLTI', parentKey: 'FLT', name: 'Fleet', onBoard: true, archived: false };
    const { trigger } = await at('/projects/FLTI/board', LIST, { ...ANNA, ideasBoards: [place] });
    // The switcher names Fleet there, yet the address is the Ideas' own.
    expect(words(trigger)).toBe('Fleet FLT');
    expect(lastView(FLT, ME)).toBeNull();
  });
  it('filters as the person types, moves with the arrows and opens the chosen one with Enter', async () => {
    const { trigger, settle } = await at('/projects/FLT');
    trigger?.click();
    await settle();
    await type('op', settle);
    expect(words(document.querySelector('[role="dialog"] .group'))).toBe('Matches');
    expect(options()).toEqual(['Operations OPS']);
    await type('', settle);
    await press('ArrowDown', settle);
    const active = field()?.getAttribute('aria-activedescendant');
    expect(words(document.getElementById(active ?? ''))).toBe('Operations OPS');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await press('Enter', settle);
    expect(navigate).toHaveBeenCalledWith('/projects/OPS');
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
  });
  it('says when nothing matches', async () => {
    const { trigger, settle } = await at('/projects/FLT');
    trigger?.click();
    await settle();
    await type('zzz', settle);
    expect([words(document.querySelector('[role="dialog"] .group')), options()]).toEqual([
      'No project matches',
      [],
    ]);
  });
  it('opens with the letter typed on the button, and Escape closes it and gives focus back', async () => {
    const { trigger, settle } = await at('/projects/FLT');
    trigger?.focus();
    trigger?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'o', bubbles: true, cancelable: true }),
    );
    await settle();
    expect(field()?.value).toBe('o');
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }),
    );
    await settle();
    expect([field(), document.activeElement]).toEqual([null, trigger]);
  });
  it('leaves archived projects out, and still names one opened by its address', async () => {
    const body = (LIST as { body: object[] }).body;
    const harbour = {
      ...body[1],
      id: '019aa0c0-0000-7000-8000-000000000120',
      key: 'HRB',
      name: 'Harbour',
      archivedAt: '2026-11-13T10:00:00.000Z',
    };
    const { trigger, settle } = await at('/projects/HRB', {
      status: 200,
      body: [...body, harbour],
    });
    expect(words(trigger)).toBe('Harbour HRB');
    trigger?.click();
    await settle();
    expect(options()).toEqual(['Fleet FLT', 'Operations OPS']);
  });
  it('leaves the Ideas board out, which the sidebar’s Ideas reaches: never listed or found, and on its addresses the button reads as outside a project', async () => {
    const body = (LIST as { body: object[] }).body;
    const board = {
      ...body[1],
      id: '019aa0c0-0000-7000-8000-000000000130',
      key: 'IDEA',
      name: 'Ideas',
      kind: 'ideas',
      visibility: 'organisation_read',
    };
    const list = { status: 200, body: [...body, board] };
    const reader = { ...ANNA, ideasBoard: { key: 'IDEA', onBoard: true, archived: false } };
    for (const url of ['/issues/IDEA-3', '/projects/IDEA/settings']) {
      TestBed.resetTestingModule();
      localStorage.clear();
      const { trigger, settle } = await at(url, list, reader);
      expect(words(trigger)).toBe('Choose a project');
      expect(readRecent(ME)).toEqual([]);
      trigger?.click();
      await settle();
      expect(options()).toEqual(['Fleet FLT', 'Operations OPS']);
      await type('idea', settle);
      expect(options()).toEqual([]);
      field()?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
      await settle();
    }
  });
  it('asks again when it is opened after the list could not be loaded', async () => {
    const { trigger, settle } = await at('/projects/FLT', ['offline', LIST]);
    expect(words(trigger)).toBe('FLT');
    trigger?.click();
    await settle();
    expect(options()).toEqual(['Fleet FLT (current)', 'Operations OPS']);
  });
});
