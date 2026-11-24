import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeServer, type Reply } from '../api/testing';
import { projectKeyOf } from './current-url';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import {
  ProjectSwitcher,
  readRecent,
  rememberRecent,
  switchTarget,
  switcherRows,
} from './project-switcher';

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
        archivedAt: null,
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
        archivedAt: null,
        role: 'Admin',
      },
    ],
  };
  async function at(url: string, replies: Reply | Reply[] = LIST) {
    const server = fakeServer({ 'GET /projects': replies });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: ProjectSwitcher }]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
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
  it('lists the recent projects of this browser first, newest first, and keeps at most five', async () => {
    rememberRecent('OPS', ME);
    expect(readRecent(ME)).toEqual(['OPS']);
    for (const key of ['A1', 'A2', 'A3', 'A4', 'A5', 'A6']) rememberRecent(key, ME);
    expect(readRecent(ME)).toEqual(['A6', 'A5', 'A4', 'A3', 'A2']);
    // A project visited again moves to the top once, never twice in the list.
    rememberRecent('A4', ME);
    expect(readRecent(ME)).toEqual(['A4', 'A6', 'A5', 'A3', 'A2']);
    const rows = [
      { key: 'FLT', name: 'Fleet' },
      { key: 'OPS', name: 'Operations' },
      { key: 'A2', name: 'Two' },
    ];
    expect(switcherRows(rows, ['A2', 'OPS'], '').map((row) => row.key)).toEqual([
      'A2',
      'OPS',
      'FLT',
    ]);
  });
  it('falls back to the first projects when storage is empty, unreadable or blocked', () => {
    localStorage.setItem(`wilco.recent-projects.${ME}`, '{not json');
    expect(readRecent(ME)).toEqual([]);
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
    try {
      expect(readRecent(ME)).toEqual([]);
      expect(() => rememberRecent('FLT', ME)).not.toThrow();
    } finally {
      Storage.prototype.getItem = original;
    }
  });
  it('finds a project by name or key and stays short among hundreds', () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ key: `P${i}`, name: `Project ${i}` }));
    expect(switcherRows(many, [], '').length).toBe(5);
    expect(switcherRows(many, [], 'project').length).toBe(8);
    expect(switcherRows(many, [], 'p29').map((row) => row.key)).toEqual([
      'P29',
      'P290',
      'P291',
      'P292',
      'P293',
      'P294',
      'P295',
      'P296',
    ]);
    expect(switcherRows([{ key: 'OPS', name: 'Operations' }], [], 'nothing')).toEqual([]);
  });
  it('remembers the project in view as the most recent', async () => {
    await at('/projects/OPS/board');
    expect(readRecent(ME)).toEqual(['OPS']);
  });
  it("keeps each person's recent projects apart: another person on this browser starts with none, and nobody's list is cleared", () => {
    rememberRecent('OPS', ME);
    expect([readRecent('someone-else'), readRecent(null)]).toEqual([[], []]);
    rememberRecent('FLT', 'someone-else');
    expect([readRecent(ME), readRecent('someone-else')]).toEqual([['OPS'], ['FLT']]);
  });
  it('keeps the view when switching: Board stays Board, an issue or a section goes to the view', () => {
    expect([
      switchTarget('/projects/FLT/board?scope=open', 'OPS'),
      switchTarget('/projects/FLT/backlog', 'OPS'),
      switchTarget('/projects/FLT/settings/types', 'OPS'),
      switchTarget('/projects/FLT', 'OPS'),
      switchTarget('/issues/FLT-4', 'OPS'),
    ]).toEqual([
      '/projects/OPS/board',
      '/projects/OPS/backlog',
      '/projects/OPS/settings',
      '/projects/OPS',
      '/projects/OPS',
    ]);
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
  it('asks again when it is opened after the list could not be loaded', async () => {
    const { trigger, settle } = await at('/projects/FLT', ['offline', LIST]);
    expect(words(trigger)).toBe('FLT');
    trigger?.click();
    await settle();
    expect(options()).toEqual(['Fleet FLT (current)', 'Operations OPS']);
  });
});
