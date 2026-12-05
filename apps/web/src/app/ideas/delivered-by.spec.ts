import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IdeaState, Issue, Me, ProjectListItem } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { NOW } from '../ui/format/now';
import { declared } from '../ui/atoms/testing';
import { ID_PREFIX } from '../issues/id-prefix';
import { DeliveredBy } from './delivered-by';
import { IdeaBody, IdeaPageState } from './idea-sections';
import {
  IDEA3_DELIVERY,
  IDEA3_DELIVERY_HIDDEN,
  IDEA_PEOPLE,
  STAGES,
  WORK,
  delivered,
  ideaIssue,
  ideaState,
  pageBoard,
  workProjects,
} from './page-testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const OLEK: Me = {
  ...PIOTR,
  user: { ...PIOTR.user, id: IDEA_PEOPLE.olek.id, name: 'Olek B.', email: 'olek@example.com' },
  ideasBoard: { key: 'IDEA', onBoard: true, archived: false },
};
/** A result of the issue search (`GET /issues?text=`), with its project. */
const found = (item: (typeof WORK)[keyof typeof WORK]) => ({
  ...item,
  project: { key: 'DSP', name: 'Dispatch' },
});
const tidy = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
const OTHER_IDEA = { key: 'IDEA-9', title: 'Customers see a live arrival window' };
/** The link the server answers for an attach of `item` (its id is the one Undo removes). */
const answerFor = (item: (typeof WORK)[keyof typeof WORK], id: string) => ({
  status: 201,
  body: {
    id,
    as: 'delivered_by',
    issue: {
      id: item.id,
      key: item.key,
      title: item.title,
      type: item.type,
      status: item.status,
      assignee: item.assignee,
    },
  },
});

interface Options {
  issue?: Issue;
  states?: IdeaState[];
  onBoard?: boolean;
  projects?: ProjectListItem[];
  routes?: Record<string, Reply | readonly Reply[]>;
  recent?: { key: string; title: string }[];
  /** The ids' prefix of a preview's instance (issue preview plan, task 1b.3). */
  ids?: string;
}

async function render({
  issue = ideaIssue(3),
  states = [ideaState(3, { items: IDEA3_DELIVERY })],
  onBoard = true,
  projects = workProjects(),
  routes = {},
  recent = [],
  ids,
}: Options = {}) {
  localStorage.setItem(
    `wilco.recent-issues.${OLEK.user.id}`,
    JSON.stringify(
      recent.map((item) => ({
        ...item,
        status: { name: 'To do', color: 'st-todo', category: 'todo' },
      })),
    ),
  );
  const server = fakeServer({
    [`GET /ideas/${issue.key}`]: states.map(ok),
    'GET /ideas': ok(pageBoard()),
    'GET /projects': ok(projects),
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      // Provided by the issue's container on the page (issue preview design, call 15).
      IdeaPageState,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(OLEK) } },
      // Friday 27 November 2026, 10:00 (plan call 8).
      { provide: NOW, useValue: () => new Date('2026-11-27T10:00:00') },
      ...(ids === undefined ? [] : [{ provide: ID_PREFIX, useValue: signal(ids) }]),
    ],
  });
  await TestBed.inject(SessionStore).load();
  await TestBed.inject(IdeaPageState).open(issue.key);
  const fixture = TestBed.createComponent(DeliveredBy);
  fixture.componentRef.setInput('issue', issue);
  fixture.componentRef.setInput('onBoard', onBoard);
  await fixture.whenStable();
  document.body.append(fixture.nativeElement);
  const el = fixture.nativeElement as HTMLElement;
  const rows = () => [...el.querySelectorAll('ul.items > li')].map((li) => tidy(li.textContent));
  const toasts = TestBed.inject(ToastService);
  return { fixture, el, server, rows, toasts };
}

const key = (letter: string, target: EventTarget = document.body) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: letter, bubbles: true }));
async function find(
  el: HTMLElement,
  fixture: { whenStable(): Promise<unknown> },
  text: string,
): Promise<HTMLInputElement> {
  const field = el.querySelector<HTMLInputElement>('app-link-picker input[role="combobox"]')!;
  field.value = text;
  field.dispatchEvent(new Event('input'));
  await fixture.whenStable();
  return field;
}

describe('Delivered by (ideas design, "The web: the idea’s page"; plan task 4.4)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.body.replaceChildren();
  });

  it('heads the card with the lead, its last sentence carrying the tooltip', async () => {
    const { el } = await render();
    expect(tidy(el.querySelector('h2')?.textContent)).toBe('Delivered by');
    expect(tidy(el.querySelector('.lead')?.textContent)).toBe(
      'The share at the top counts every issue under these epics and every issue attached on its own, once each, in whichever project; an issue counts as done when it is in a done status. It is rounded down, so 100% means everything is done.',
    );
    expect(el.querySelector('.lead [title]')?.getAttribute('title')).toBe(
      'An issue counts in this share once. If its epic delivers another idea too, it counts there as well.',
    );
    expect(tidy(el.querySelector('.lead [title]')?.textContent)).toBe(
      'It is rounded down, so 100% means everything is done.',
    );
  });

  it('with nothing attached, says so in the empty lead and the card', async () => {
    const { el, rows } = await render({
      issue: ideaIssue(21),
      states: [ideaState(21)],
    });
    expect(tidy(el.querySelector('.lead')?.textContent)).toBe(
      'The epics and issues of the delivery projects that build this idea.',
    );
    expect(rows()).toEqual([]);
    expect(tidy(el.querySelector('.empty')?.textContent)).toBe('Nothing attached yet.');
  });

  it('draws a row per visible item: the epic’s tag as its link, the project, the share at row size', async () => {
    const { el, rows } = await render();
    expect(rows()).toEqual([
      expect.stringContaining('Dispatch'),
      expect.stringContaining('Depot floor'),
    ]);
    const first = el.querySelector('ul.items > li')!;
    const link = first.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/issues/DSP-180');
    expect(link.getAttribute('aria-label')).toBe(
      'Epic: Driver app works offline in tunnels and car parks',
    );
    expect(first.querySelector('app-epic-tag')?.getAttribute('data-color')).toBe('violet');
    expect(tidy(first.querySelector('.percent')?.textContent)).toBe('40% done');
    expect(first.querySelector('.share')?.getAttribute('aria-label')).toBe(
      '40% done, 20% in progress',
    );
  });

  it('draws a visible issue with its status glyph, type, key and title, and its status name at the right', async () => {
    const { el } = await render({
      states: [ideaState(3, { items: [delivered(WORK.dsp214, null, 3)] })],
    });
    const row = el.querySelector('ul.items > li')!;
    expect(row.querySelector('app-status-glyph')).not.toBeNull();
    expect(row.querySelector('app-type-icon')).not.toBeNull();
    expect(tidy(row.querySelector('app-issue-key')?.textContent)).toBe('DSP-214');
    expect(tidy(row.querySelector('a')?.textContent)).toBe(
      'Driver app drops the route after a phone call',
    );
    expect(tidy(row.querySelector('.project')?.textContent)).toBe('Dispatch');
    expect(tidy(row.querySelector('.end')?.textContent)).toBe('In progress');
  });

  // Whole words over a cut (the owner, 2026-12-05): a row's title wraps in its 52 px row.
  it('wraps a row’s title in whole words instead of ending it in an ellipsis', async () => {
    const { el } = await render({
      states: [ideaState(3, { items: [...IDEA3_DELIVERY, delivered(WORK.dsp214, null, 3)] })],
    });
    const title = el.querySelector('ul.items a.title')!;
    expect([
      declared(title, 'text-overflow'),
      declared(title, 'white-space'),
      declared(title, 'overflow-wrap'),
    ]).toEqual(['', '', 'break-word']);
  });

  // Issue preview plan, task 4a.2: Delivered by is a reading place, walked as drawn; a hidden item has no link, so nothing opens it.
  it('marks each visible row’s link as a reading place, the card’s list its walked list', async () => {
    const { el } = await render({
      states: [ideaState(3, { items: [...IDEA3_DELIVERY, delivered(WORK.dsp214, null, 3)] })],
    });
    const list = el.querySelector('ul.items')!;
    const links = [...list.querySelectorAll<HTMLAnchorElement>('li a[href^="/issues/"]')];
    expect([
      list.hasAttribute('data-peek-list'),
      links.map((link) => link.dataset['peek']),
    ]).toEqual([true, links.map((link) => link.getAttribute('href')!.slice('/issues/'.length))]);
    expect(list.querySelector<HTMLAnchorElement>('a.title')?.dataset['peek']).toBe('DSP-214');
  });

  it('draws a hidden epic as its glyph and title alone, then "and other work you cannot open"', async () => {
    const { el, rows } = await render({
      states: [ideaState(3, { items: IDEA3_DELIVERY_HIDDEN, otherHiddenWork: true })],
    });
    expect(rows()[0]).toBe('Driver app works offline in tunnels and car parks');
    expect(rows().at(-1)).toBe('and other work you cannot open');
    const hidden = el.querySelector('ul.items > li')!;
    expect(hidden.querySelector('app-type-icon')).not.toBeNull();
    for (const part of ['a', 'app-epic-tag', 'app-issue-key', '.share', '.project', 'button'])
      expect(hidden.querySelector(part)).toBeNull();
    expect(rows().at(-1)).not.toMatch(/\d/);
  });

  it('attaches by A, search and Enter: the picker in the card without wordings, ideas left out, the toast with Undo', async () => {
    const { fixture, el, server, toasts } = await render({
      recent: [
        { key: 'IDEA-21', title: 'Returns booked at the door' },
        { key: 'DSP-214', title: WORK.dsp214.title },
      ],
      routes: {
        'GET /issues?text=DSP-214&limit=20': ok({ items: [found(WORK.dsp214)] }),
        'POST /issues/IDEA-3/links': answerFor(WORK.dsp214, '019aa0c0-0000-7000-8000-000000009001'),
        'DELETE /issues/IDEA-3/links/019aa0c0-0000-7000-8000-000000009001': { status: 204 },
      },
      states: [
        ideaState(3, { items: IDEA3_DELIVERY }),
        ideaState(3, { items: [...IDEA3_DELIVERY, delivered(WORK.dsp214, null, 9)] }),
        ideaState(3, { items: IDEA3_DELIVERY }),
      ],
    });
    key('a');
    await fixture.whenStable();
    const picker = el.querySelector('app-link-picker')!;
    expect(picker).not.toBeNull();
    expect(picker.querySelector('fieldset')).toBeNull();
    const field = picker.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-label')).toBe('Find an epic or issue to attach');
    // The recent issues, the idea left out.
    expect([...picker.querySelectorAll('[role="option"]')].map((o) => tidy(o.textContent))).toEqual(
      [expect.stringContaining('DSP-214')],
    );
    await find(el, fixture, 'DSP-214');
    // Kept by the page state until its toast, so a preview's walk or close waits for it (review of issue preview delivery 4b).
    const kept = vi.spyOn(TestBed.inject(IdeaPageState), 'write');
    key('Enter', field);
    await vi.waitFor(() =>
      expect(server.calls.filter((call) => call.method === 'POST')).toEqual([
        {
          method: 'POST',
          path: '/issues/IDEA-3/links',
          body: { as: 'delivered_by', other: 'DSP-214' },
        },
      ]),
    );
    await vi.waitFor(() => expect(toasts.current()?.text).toBe('DSP-214 now delivers this idea.'));
    expect(toasts.current()?.action?.label).toBe('Undo');
    await fixture.whenStable();
    expect([kept.mock.calls.length, TestBed.inject(IdeaPageState).busy()]).toEqual([1, false]);
    // The header's share and the rows read again.
    expect(server.calls.filter((call) => call.path === '/ideas/IDEA-3')).toHaveLength(2);
    expect(el.querySelectorAll('ul.items > li')).toHaveLength(3);
    // The picker closes, focus on Attach for the next one (the prototype).
    expect(el.querySelector('app-link-picker')).toBeNull();
    expect(tidy(document.activeElement?.textContent)).toContain('Attach an epic or issue');
    toasts.current()!.action!.run();
    await vi.waitFor(() =>
      expect(server.calls.some((call) => call.method === 'DELETE')).toBe(true),
    );
    await vi.waitFor(() => expect(el.querySelectorAll('ul.items > li')).toHaveLength(2));
  });

  it('says the refusals in the design’s words, under the field', async () => {
    const { fixture, el } = await render({
      routes: {
        'GET /issues?text=DSP-220&limit=20': ok({ items: [found(WORK.dsp220)] }),
        'GET /issues?text=DSP-214&limit=20': ok({ items: [found(WORK.dsp214)] }),
        'POST /issues/IDEA-3/links': [
          {
            status: 409,
            body: {
              statusCode: 409,
              code: 'delivers_another',
              message: 'This work already delivers another idea.',
              idea: OTHER_IDEA,
            },
          },
          {
            status: 422,
            body: {
              statusCode: 422,
              code: 'validation_failed',
              message: 'Some fields are not valid.',
              fields: { other: 'epic_delivers' },
              idea: OTHER_IDEA,
            },
          },
        ],
      },
    });
    el.querySelector<HTMLButtonElement>('.attach-button')!.click();
    await fixture.whenStable();
    let field = await find(el, fixture, 'DSP-220');
    key('Enter', field);
    await vi.waitFor(() =>
      expect(tidy(el.querySelector('app-link-picker .note')?.textContent)).toBe(
        'DSP-220 already delivers “Customers see a live arrival window”. Detach it there first.',
      ),
    );
    field = await find(el, fixture, 'DSP-214');
    key('Enter', field);
    await vi.waitFor(() =>
      expect(tidy(el.querySelector('app-link-picker .note')?.textContent)).toBe(
        'DSP-214 is in an epic that delivers “Customers see a live arrival window”.',
      ),
    );
    // The text stays, for another try.
    expect(field.value).toBe('DSP-214');
  });

  it('says a refusal about an idea the person cannot open without naming it (Ideas per project design, leak 1)', async () => {
    const { fixture, el } = await render({
      routes: {
        'GET /issues?text=DSP-220&limit=20': ok({ items: [found(WORK.dsp220)] }),
        'GET /issues?text=DSP-214&limit=20': ok({ items: [found(WORK.dsp214)] }),
        'POST /issues/IDEA-3/links': [
          {
            status: 409,
            body: {
              statusCode: 409,
              code: 'delivers_another',
              message: 'This work already delivers another idea.',
            },
          },
          {
            status: 422,
            body: {
              statusCode: 422,
              code: 'validation_failed',
              message: 'Some fields are not valid.',
              fields: { other: 'epic_delivers' },
            },
          },
        ],
      },
    });
    el.querySelector<HTMLButtonElement>('.attach-button')!.click();
    await fixture.whenStable();
    let field = await find(el, fixture, 'DSP-220');
    key('Enter', field);
    await vi.waitFor(() =>
      expect(tidy(el.querySelector('app-link-picker .note')?.textContent)).toBe(
        'DSP-220 already delivers an idea you cannot open.',
      ),
    );
    field = await find(el, fixture, 'DSP-214');
    key('Enter', field);
    await vi.waitFor(() =>
      expect(tidy(el.querySelector('app-link-picker .note')?.textContent)).toBe(
        'DSP-214 is in an epic that delivers an idea you cannot open.',
      ),
    );
  });

  it('detaches from a row’s menu with the toast and its Undo, which attaches it again', async () => {
    const { fixture, el, server, toasts } = await render({
      routes: {
        'DELETE /issues/IDEA-3/links/019aa0c0-0000-7000-8000-000000001301': { status: 204 },
        'POST /issues/IDEA-3/links': answerFor(WORK.dsp180, '019aa0c0-0000-7000-8000-000000009002'),
      },
      states: [
        ideaState(3, { items: IDEA3_DELIVERY }),
        ideaState(3, { items: IDEA3_DELIVERY.slice(1) }),
        ideaState(3, { items: IDEA3_DELIVERY }),
      ],
    });
    const more = el.querySelector<HTMLButtonElement>('ul.items > li button.more')!;
    expect(more.getAttribute('aria-label')).toBe('More for DSP-180');
    more.click();
    await fixture.whenStable();
    const detach = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => tidy(item.textContent) === 'Detach',
    )!;
    detach.click();
    await vi.waitFor(() =>
      expect(server.calls.some((call) => call.method === 'DELETE')).toBe(true),
    );
    await vi.waitFor(() =>
      expect(toasts.current()?.text).toBe('DSP-180 no longer delivers this idea.'),
    );
    await vi.waitFor(() => expect(el.querySelectorAll('ul.items > li')).toHaveLength(1));
    toasts.current()!.action!.run();
    await vi.waitFor(() =>
      expect(server.calls.filter((call) => call.method === 'POST')).toEqual([
        {
          method: 'POST',
          path: '/issues/IDEA-3/links',
          body: { as: 'delivered_by', other: 'DSP-180' },
        },
      ]),
    );
    await vi.waitFor(() => expect(el.querySelectorAll('ul.items > li')).toHaveLength(2));
    await fixture.whenStable();
  });

  // Integration 4, point (b): from the idea's side an archived work project is no reason (rule 5), so a 409 project_archived means the board itself was archived; it is said so, as the attach's refusals say theirs, never as a lack of rights.
  it.each([
    ['project_archived', 409, 'DSP-180 was not detached: this board is archived.'],
    ['forbidden', 403, 'You cannot change both of these issues.'],
    ['server_error', 500, 'DSP-180 was not detached. Try again.'],
  ])(
    'says a detach refused with %s in its own words, the row staying',
    async (code, status, words) => {
      const { fixture, el, toasts } = await render({
        routes: {
          'DELETE /issues/IDEA-3/links/019aa0c0-0000-7000-8000-000000001301': {
            status,
            body: { statusCode: status, code, message: code },
          },
        },
        states: [ideaState(3, { items: IDEA3_DELIVERY })],
      });
      el.querySelector<HTMLButtonElement>('ul.items > li button.more')!.click();
      await fixture.whenStable();
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find((item) => tidy(item.textContent) === 'Detach')!
        .click();
      await vi.waitFor(() => expect(toasts.current()?.text).toBe(words));
      expect(el.querySelectorAll('ul.items > li')).toHaveLength(2);
    },
  );

  it('offers Detach only where the person may change both ends, or the idea alone when the row’s project is archived', async () => {
    const { el } = await render({
      projects: workProjects({
        DSP: { role: 'Viewer' },
        DPF: { role: 'Viewer', archivedAt: '2026-11-20T09:00:00.000Z' },
      }),
    });
    await vi.waitFor(() =>
      expect(el.querySelectorAll('ul.items > li button.more')).toHaveLength(1),
    );
    expect(
      el.querySelector('ul.items > li:nth-child(2) button.more')?.getAttribute('aria-label'),
    ).toBe('More for DPF-41');
  });

  it('gives a reader not on the board neither Attach nor menus', async () => {
    const { el } = await render({ onBoard: false });
    expect(el.querySelector('.attach-button')).toBeNull();
    expect(el.querySelector('button.more')).toBeNull();
    expect(el.querySelector('app-key-cap')).toBeNull();
    key('a');
    expect(el.querySelector('app-link-picker')).toBeNull();
  });

  it('keeps Attach on a Shipped idea and drops it on a Not doing one, whose rows can still be detached', async () => {
    const shipped = await render({
      issue: ideaIssue(3, { status: STAGES.done }),
    });
    expect(shipped.el.querySelector('.attach-button')).not.toBeNull();
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    const declined = await render({
      issue: ideaIssue(3, { status: STAGES.closed }),
    });
    expect(declined.el.querySelector('.attach-button')).toBeNull();
    await vi.waitFor(() =>
      expect(declined.el.querySelectorAll('ul.items > li button.more')).toHaveLength(2),
    );
  });

  it('sits under Status updates in the idea’s body', async () => {
    const server = fakeServer({
      'GET /ideas/IDEA-3': ok(ideaState(3, { items: IDEA3_DELIVERY })),
      'GET /ideas': ok(pageBoard()),
      'GET /projects': ok(workProjects()),
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        // Provided by the issue's container on the page (issue preview design, call 15).
        IdeaPageState,
        { provide: SessionClient, useValue: { me: () => Promise.resolve(OLEK) } },
        { provide: NOW, useValue: () => new Date('2026-11-27T10:00:00') },
      ],
    });
    await TestBed.inject(SessionStore).load();
    await TestBed.inject(IdeaPageState).open('IDEA-3');
    const fixture = TestBed.createComponent(IdeaBody);
    fixture.componentRef.setInput('issue', ideaIssue(3));
    fixture.componentRef.setInput('onBoard', true);
    await fixture.whenStable();
    const headings = [...(fixture.nativeElement as HTMLElement).querySelectorAll('h2')].map((h) =>
      tidy(h.textContent),
    );
    expect(headings).toEqual(['Status updates', 'Delivered by']);
  });
});

// Issue preview plan, task 1b.3: the heading's id per instance, and A answering in its own holder only.
describe('Delivered by, in a preview', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.body.replaceChildren();
  });

  it('labels its section and list by its heading, the frame’s prefix before the id in a preview', async () => {
    const ids = async (prefix?: string) => {
      TestBed.resetTestingModule();
      const { el } = await render(prefix === undefined ? {} : { ids: prefix });
      return [
        el.querySelector('h2')?.id,
        el.querySelector('section')?.getAttribute('aria-labelledby'),
        el.querySelector('ul.items')?.getAttribute('aria-labelledby'),
      ];
    };
    expect(await ids()).toEqual(Array(3).fill('idea-delivery-heading'));
    expect(await ids('p6-')).toEqual(Array(3).fill('p6-idea-delivery-heading'));
  });

  it('in a frame, opens Attach on A pressed in the frame, not on A pressed on the page under it', async () => {
    const { fixture, el } = await render();
    el.setAttribute('data-key-holder', '');
    key('a');
    await fixture.whenStable();
    expect(el.querySelector('app-link-picker')).toBeNull();
    key('a', el.querySelector('h2')!);
    await fixture.whenStable();
    expect(el.querySelector('app-link-picker')).not.toBeNull();
  });
});
