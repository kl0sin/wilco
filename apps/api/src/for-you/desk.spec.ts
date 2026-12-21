import { forYouItemSchema } from '@wilco/contracts';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import {
  comingOf,
  type DeskEntry,
  type DeskFact,
  deskOrder,
  placeOf,
  standsOf,
  withActs,
  workItemOf,
  workOf,
} from './desk.js';

const PROJECT = '019aa0c0-0000-7000-8000-000000000b01';
const JAN = { id: '019aa0c0-0000-7000-8000-000000000a03', name: 'Jan S.', image: null };

let serial = 0;
const fact = (over: Partial<DeskFact> = {}): DeskFact => {
  const number = over.number ?? ++serial;
  return {
    id: `019aa0c0-0000-7000-8000-${String(number).padStart(12, '0')}`,
    key: `DSP-${number}`,
    number,
    title: `Issue ${number}`,
    kind: 'issue',
    project: { id: PROJECT, key: 'DSP', name: 'Dispatch', visibility: 'organisation' },
    type: { name: 'Task', icon: 'task' },
    status: { name: 'To do', color: 'st-todo', category: 'todo' },
    firstStage: true,
    priority: 'medium',
    mine: true,
    resolvedAt: null,
    since: new Date('2026-12-16T10:00:00Z'),
    movedBack: null,
    sprint: null,
    release: null,
    request: null,
    customerTurn: false,
    blocker: null,
    review: null,
    built: null,
    usesRepository: false,
    hasPullRequest: false,
    ...over,
  };
};
const entry = (f: DeskFact): DeskEntry => ({ fact: f, item: workItemOf(f) });
const keys = (rows: readonly DeskEntry[]) => rows.map((row) => row.fact.key);

const BLOCKER = {
  key: 'DSP-7',
  status: 'In progress',
  assignee: JAN,
  more: false,
  project: { id: PROJECT, visibility: 'organisation' as const },
};
const BUILT = {
  project: { id: PROJECT, name: 'Dispatch', visibility: 'organisation' as const },
  key: 'DSP-25',
  assignee: null,
  more: false,
};
const REVIEW = { number: 163, logins: ['jan-s'], repositoryIds: [] };
const IN_PROGRESS = { name: 'In progress', color: 'st-progress', category: 'in_progress' as const };

describe('placeOf', () => {
  it('places done before blocked before waiting before in progress before next', () => {
    const all = fact({
      resolvedAt: new Date('2026-12-20T09:00:00Z'),
      blocker: BLOCKER,
      review: REVIEW,
      customerTurn: true,
      built: BUILT,
      status: IN_PROGRESS,
    });
    expect(placeOf(all)).toBe('done');
    const open = { ...all, resolvedAt: null };
    expect(placeOf(open)).toBe('blocked');
    const free = { ...open, blocker: null };
    expect(placeOf(free)).toBe('waiting');
    const asked = { ...free, review: null, customerTurn: false, built: null };
    expect(placeOf(asked)).toBe('progress');
    expect(
      placeOf({ ...asked, status: { name: 'To do', color: 'st-todo', category: 'todo' } }),
    ).toBe('next');
  });

  it('places an idea by its stage order and its delivering work, never by a stage name', () => {
    const idea = (over: Partial<DeskFact>) => fact({ kind: 'idea', ...over });
    const todo = {
      name: 'New, waiting to be looked at',
      color: 'st-todo',
      category: 'todo' as const,
    };
    expect(placeOf(idea({ status: todo, firstStage: true }))).toBe('next');
    expect(
      placeOf(idea({ status: { ...todo, name: 'Being worked out' }, firstStage: false })),
    ).toBe('progress');
    const built = { name: 'Being built', color: 'st-progress', category: 'in_progress' as const };
    expect(placeOf(idea({ status: built, firstStage: false }))).toBe('progress');
    expect(placeOf(idea({ status: built, firstStage: false, built: BUILT }))).toBe('waiting');
    expect(placeOf(idea({ status: { ...todo, name: 'Being built' }, firstStage: true }))).toBe(
      'next',
    );
    // A team issue in a later to-do status (Reopened) is Next: the stage order is an idea's alone.
    expect(placeOf(fact({ status: { ...todo, name: 'Reopened' }, firstStage: false }))).toBe(
      'next',
    );
  });

  it('waits on a customer only while it is their turn', () => {
    expect(placeOf(fact({ status: IN_PROGRESS, customerTurn: true }))).toBe('waiting');
    expect(placeOf(fact({ status: IN_PROGRESS, customerTurn: false }))).toBe('progress');
  });
});

describe('deskOrder', () => {
  it('orders Next by the nearest date held to, then priority, then the last move', () => {
    const a = fact({
      key: 'A',
      sprint: { id: 's', name: 'Sprint 2', startDate: '2026-12-14', endDate: '2026-12-27' },
    });
    const b = fact({
      key: 'B',
      release: { id: 'r', name: '1.1', target: '2026-12-24', shipped: false },
    });
    const c = fact({
      key: 'C',
      request: {
        company: 'Northwind',
        state: 'with_team',
        clock: {
          kind: 'due',
          target: 'reply',
          at: '2026-12-22T14:00:00.000Z',
          soonAt: '2026-12-22T12:00:00.000Z',
        },
      },
    });
    const d = fact({ key: 'D', priority: 'high' });
    const e = fact({ key: 'E', priority: 'low' });
    expect(keys(deskOrder('next', [d, e, a, b, c].map(entry)))).toEqual(['C', 'B', 'A', 'D', 'E']);
    const older = fact({ key: 'F', since: new Date('2026-12-10T09:00:00Z') });
    const newer = fact({ key: 'G', since: new Date('2026-12-18T09:00:00Z') });
    expect(keys(deskOrder('next', [older, newer].map(entry)))).toEqual(['G', 'F']);
    // A shipped release's target holds nothing.
    const shipped = fact({
      key: 'H',
      priority: 'lowest',
      release: { id: 'r0', name: '1.0', target: '2026-12-01', shipped: true },
    });
    expect(keys(deskOrder('next', [shipped, d].map(entry)))).toEqual(['D', 'H']);
  });

  it('orders In progress newest move first and Done lately by when it was done', () => {
    const early = fact({ key: 'A', status: IN_PROGRESS, since: new Date('2026-12-14T09:00:00Z') });
    const late = fact({ key: 'B', status: IN_PROGRESS, since: new Date('2026-12-18T09:00:00Z') });
    expect(keys(deskOrder('progress', [early, late].map(entry)))).toEqual(['B', 'A']);
    const done = (key: string, at: string) =>
      fact({
        key,
        resolvedAt: new Date(at),
        since: new Date('2026-12-01T09:00:00Z'),
        status: { name: 'Done', color: 'st-done', category: 'done' },
      });
    expect(
      keys(
        deskOrder(
          'done',
          [done('A', '2026-12-15T09:00:00Z'), done('B', '2026-12-19T09:00:00Z')].map(entry),
        ),
      ),
    ).toEqual(['B', 'A']);
  });
});

describe('workOf', () => {
  it('groups my work, cuts each group at a hundred rows and says so', () => {
    const next = Array.from({ length: 101 }, () => entry(fact()));
    const progress = entry(fact({ status: IN_PROGRESS }));
    const { work, olderWork } = workOf([...next, progress]);
    expect([work.next.length, work.progress.length, work.waiting, olderWork]).toEqual([
      100,
      1,
      [],
      true,
    ]);
    expect(workOf([progress]).olderWork).toBe(false);
  });

  it('answers each row as the contract says: no act, opened, its since, its plan, its request mark', () => {
    const item = workItemOf(
      fact({
        sprint: { id: 's', name: 'Sprint 1', startDate: '2026-12-14', endDate: '2026-12-27' },
        release: { id: 'r', name: '1.0', target: null, shipped: false },
        request: { company: 'Northwind', state: 'with_team', clock: null },
      }),
    );
    expect(z.parse(forYouItemSchema, item)).toEqual(item);
    expect(item).toMatchObject({
      at: '2026-12-16T10:00:00.000Z',
      opened: true,
      acts: [],
      since: '2026-12-16T10:00:00.000Z',
      plan: { sprint: 'Sprint 1', release: '1.0' },
      stands: null,
      issue: { customer: 'Northwind', request: { company: 'Northwind' } },
    });
  });

  it('moves a followed row’s acts, quote, time and opened onto the work row', () => {
    const work = {
      ...workItemOf(fact({ status: IN_PROGRESS })),
      stands: { kind: 'no_pull_request' as const },
    };
    const act = {
      kind: 'moved' as const,
      actor: JAN,
      viaMcp: false,
      at: '2026-12-21T08:30:00.000Z',
      status: 'In progress',
    };
    const told = {
      ...work,
      at: act.at,
      opened: false,
      acts: [act],
      more: true,
      quote: { commentId: '019aa0c0-0000-7000-8000-000000000c01', text: 'On it.' },
      stands: null,
    };
    const merged = withActs(work, told);
    expect(merged).toEqual({
      ...work,
      at: act.at,
      opened: false,
      acts: [act],
      more: true,
      quote: told.quote,
    });
    // Done lately still orders by when it was done, and every other group by the merged time.
    const later = entry(fact({ status: IN_PROGRESS }));
    const moved = { fact: fact({ status: IN_PROGRESS }), item: merged };
    expect(deskOrder('progress', [later, moved])[0]).toBe(moved);
  });
});

describe('standsOf', () => {
  const NONE = new Map<string, string>();
  const TODO = { name: 'To do', color: 'st-todo', category: 'todo' as const };
  const MAJA = { id: '019aa0c0-0000-7000-8000-000000000a05', name: 'Maja W.', image: null };
  const NORTHWIND = { company: 'Northwind', state: 'team_replied' as const, clock: null };

  it('gives the fact of the issue’s own group, and none to an issue that is not mine', () => {
    expect(standsOf(fact({ blocker: BLOCKER }), NONE)?.kind).toBe('blocked');
    expect(standsOf(fact({ blocker: BLOCKER, mine: false }), NONE)).toBeNull();
    expect(standsOf(fact({ review: REVIEW, mine: false }), NONE)).toBeNull();
    // Done lately says nothing.
    expect(standsOf(fact({ resolvedAt: new Date('2026-12-20T09:00:00Z') }), NONE)).toBeNull();
    // Next and In progress with no fact say nothing.
    expect(standsOf(fact({ status: TODO }), NONE)).toBeNull();
    expect(standsOf(fact({ status: IN_PROGRESS }), NONE)).toBeNull();
  });

  it('names the newest blocker with its status and assignee, and says more', () => {
    expect(standsOf(fact({ blocker: { ...BLOCKER, more: true }, review: REVIEW }), NONE)).toEqual({
      kind: 'blocked',
      blocker: { key: 'DSP-7', status: 'In progress', assignee: JAN },
      more: true,
    });
    expect(standsOf(fact({ blocker: { ...BLOCKER, assignee: null } }), NONE)).toEqual({
      kind: 'blocked',
      blocker: { key: 'DSP-7', status: 'In progress', assignee: null },
      more: false,
    });
  });

  it('prefers a review to the customer’s turn to delivering work', () => {
    const all = fact({ review: REVIEW, customerTurn: true, request: NORTHWIND, built: BUILT });
    expect(standsOf(all, NONE)?.kind).toBe('review');
    expect(standsOf({ ...all, review: null }, NONE)).toEqual({
      kind: 'customer',
      company: 'Northwind',
    });
    expect(standsOf({ ...all, review: null, customerTurn: false }, NONE)).toEqual({
      kind: 'built',
      project: 'Dispatch',
      key: 'DSP-25',
      assignee: null,
      more: false,
    });
  });

  it('names a reviewer by the commit name, else the login', () => {
    const asked = fact({ review: { number: 163, logins: ['jan-s', 'tom-r'], repositoryIds: [] } });
    expect(standsOf(asked, new Map([['jan-s', 'Jan S.']]))).toEqual({
      kind: 'review',
      number: 163,
      reviewers: [
        { login: 'jan-s', name: 'Jan S.' },
        { login: 'tom-r', name: 'tom-r' },
      ],
    });
  });

  it('says no pull request only for an issue of a project that uses a repository', () => {
    const going = { status: IN_PROGRESS };
    expect(standsOf(fact({ ...going, usesRepository: true }), NONE)).toEqual({
      kind: 'no_pull_request',
    });
    expect(
      standsOf(fact({ ...going, usesRepository: true, hasPullRequest: true }), NONE),
    ).toBeNull();
    expect(standsOf(fact({ ...going, usesRepository: false }), NONE)).toBeNull();
    expect(standsOf(fact({ ...going, usesRepository: true, kind: 'idea' }), NONE)).toBeNull();
    // Next is not in progress: nothing to say of a pull request.
    expect(standsOf(fact({ usesRepository: true }), NONE)).toBeNull();
  });

  it('says moved back only under Next', () => {
    const back = { by: MAJA, at: new Date('2026-12-17T15:00:00Z') };
    expect(standsOf(fact({ movedBack: back, firstStage: false }), NONE)).toEqual({
      kind: 'moved_back',
      by: MAJA,
      at: '2026-12-17T15:00:00.000Z',
    });
    expect(standsOf(fact({ movedBack: back, blocker: BLOCKER }), NONE)?.kind).toBe('blocked');
    expect(standsOf(fact({ movedBack: back, status: IN_PROGRESS }), NONE)).toBeNull();
  });
});

describe('comingOf', () => {
  const TODAY = '2026-12-21';
  const FLEET = {
    id: '019aa0c0-0000-7000-8000-000000000b02',
    key: 'FLT',
    name: 'Fleet',
    visibility: 'organisation' as const,
  };
  const sprint = (id: string, endDate: string, startDate = '2026-12-14') => ({
    id,
    name: `Sprint ${id}`,
    startDate,
    endDate,
  });
  const release = (id: string, target: string | null, shipped = false) => ({
    id,
    name: id,
    target,
    shipped,
  });
  const due = (at: string, target: 'reply' | 'solve' = 'reply') => ({
    company: 'Northwind',
    state: 'with_team' as const,
    clock: { kind: 'due' as const, target, at, soonAt: at },
  });

  it('keeps the running sprints holding my open work, soonest last day first, and leaves out one not begun', () => {
    const coming = comingOf(
      [
        fact({ sprint: sprint('2', '2026-12-27') }),
        fact({ sprint: sprint('2', '2026-12-27') }),
        fact({ project: FLEET, sprint: sprint('1', '2026-12-23') }),
        fact({ sprint: sprint('3', '2027-01-08', '2026-12-28') }),
      ],
      TODAY,
    );
    expect(coming.sprints).toEqual([
      {
        project: { key: 'FLT', name: 'Fleet' },
        name: 'Sprint 1',
        startDate: '2026-12-14',
        endDate: '2026-12-23',
        today: TODAY,
      },
      {
        project: { key: 'DSP', name: 'Dispatch' },
        name: 'Sprint 2',
        startDate: '2026-12-14',
        endDate: '2026-12-27',
        today: TODAY,
      },
    ]);
  });

  it('keeps releases not shipped that have a target, says before which sprint, and names at most three of mine', () => {
    const run = sprint('2', '2026-12-27');
    const held = (number: number, priority = 'medium') =>
      fact({ number, priority, sprint: run, release: release('1.1', '2026-12-24') });
    const coming = comingOf(
      [
        held(10),
        held(20, 'high'),
        held(19),
        held(30, 'low'),
        fact({ release: release('1.2', '2026-12-27') }),
        fact({ release: release('1.3', null) }),
        fact({ release: release('1.0', '2026-12-01', true) }),
      ],
      TODAY,
    );
    expect(coming.releases).toEqual([
      {
        project: { key: 'DSP', name: 'Dispatch' },
        name: '1.1',
        target: '2026-12-24',
        beforeSprint: 'Sprint 2',
        mine: [{ key: 'DSP-20' }, { key: 'DSP-10' }, { key: 'DSP-19' }],
        more: true,
      },
      {
        project: { key: 'DSP', name: 'Dispatch' },
        name: '1.2',
        target: '2026-12-27',
        // A target on the sprint's last day is not before it ends.
        beforeSprint: null,
        mine: [expect.objectContaining({ key: expect.any(String) })],
        more: false,
      },
    ]);
  });

  it('keeps three requests due, late ones first, and none only waiting', () => {
    const coming = comingOf(
      [
        fact({ number: 1, request: due('2026-12-22T14:00:00.000Z', 'solve') }),
        fact({ number: 2, request: due('2026-12-21T08:00:00.000Z') }),
        fact({ number: 3, request: due('2026-12-21T13:00:00.000Z') }),
        fact({ number: 4, request: due('2026-12-23T09:00:00.000Z') }),
        fact({
          number: 5,
          request: {
            company: 'Northwind',
            state: 'with_team',
            clock: { kind: 'waiting', since: '2026-12-20T09:00:00.000Z' },
          },
        }),
      ],
      TODAY,
    );
    expect(coming.requests.map((r) => [r.key, r.company, r.clock.kind])).toEqual([
      ['DSP-2', 'Northwind', 'due'],
      ['DSP-3', 'Northwind', 'due'],
      ['DSP-1', 'Northwind', 'due'],
    ]);
    expect(coming.requests[0]?.title).toBe('Issue 2');
  });

  it('is empty with no open work', () => {
    expect(comingOf([], TODAY)).toEqual({ today: TODAY, sprints: [], releases: [], requests: [] });
  });
});
