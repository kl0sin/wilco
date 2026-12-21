import { forYouItemSchema } from '@wilco/contracts';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import { type DeskEntry, type DeskFact, deskOrder, placeOf, workItemOf, workOf } from './desk.js';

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
});
