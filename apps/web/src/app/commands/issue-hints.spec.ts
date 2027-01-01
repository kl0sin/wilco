import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { PersonRef } from '@wilco/contracts';
import { countFields } from '../issues/custom-value';
import { FLEET, FLEET_FIELDS, SEVERITY } from '../issues/testing';
import { SessionStore } from '../session/session.store';
import { IssueHints } from './issue-hints';

const ANNA = { id: '00000000-0000-4000-8000-00000000a001', name: 'Anna K.' } as PersonRef;
const ROSA = { id: '00000000-0000-4000-8000-00000000a002', name: 'Rosa T.' } as PersonRef;
const TODO = { name: 'To do', color: 'grey', category: 'todo' };
const DONE = { name: 'Done', color: 'green', category: 'done' };
const TASK = { name: 'Task', icon: 'task' };

function setup() {
  const person = signal<PersonRef | null>(ANNA);
  TestBed.configureTestingModule({ providers: [{ provide: SessionStore, useValue: { person } }] });
  return { hints: TestBed.inject(IssueHints), person };
}

describe('IssueHints', () => {
  it('keeps what each row says and what its view knows beyond it, the epic’s title among it (minors round 2; review-phone I-2)', () => {
    const { hints } = setup();
    const [task, bug] = FLEET.types;
    const count = countFields([...FLEET_FIELDS, SEVERITY]);
    hints.note(
      [
        {
          key: 'FLT-1',
          title: 'Sign-in loop',
          status: TODO,
          type: task!,
          assignee: ANNA,
          priority: 'high',
          size: null,
          parent: { key: 'FLT-9', title: 'Winter fleet', color: 'olive' as const },
        },
        {
          key: 'FLT-2',
          title: 'Map tiles blank',
          status: DONE,
          type: bug!,
          assignee: null,
          priority: 'low',
          size: 'M',
          parent: null,
        },
        // An epic's row on the issue list says its children's counts: the share its header draws (minors round 5).
        {
          key: 'FLT-9',
          title: 'Winter fleet',
          status: TODO,
          type: task!,
          epicColor: 'olive' as const,
          children: { todo: 2, inProgress: 1, done: 0 },
        },
      ],
      (row) => ({ fields: count(row), may: true, next: row.status === TODO ? DONE : null }),
    );
    expect(hints.of('FLT-9')).toMatchObject({
      epicColor: 'olive',
      children: { todo: 2, inProgress: 1, done: 0 },
    });
    expect(['FLT-1', 'FLT-2', 'FLT-3'].map((key) => hints.of(key))).toEqual([
      {
        title: 'Sign-in loop',
        status: TODO,
        type: task,
        assignee: ANNA,
        priority: 'high',
        size: null,
        epic: { key: 'FLT-9', title: 'Winter fleet', color: 'olive' },
        fields: FLEET_FIELDS.length,
        may: true,
        next: DONE,
      },
      {
        title: 'Map tiles blank',
        status: DONE,
        type: bug,
        assignee: null,
        priority: 'low',
        size: 'M',
        epic: null,
        fields: FLEET_FIELDS.length + 1,
        may: true,
        next: null,
      },
      null,
    ]);
  });

  it('keeps what an earlier view said where a later one does not know it: For you names no assignee, priority or fields, and drops Send to’s status once the row says another status (minors round 2, review I2)', () => {
    const { hints } = setup();
    const said = { type: TASK, assignee: ANNA, priority: 'medium' as const };
    hints.note(
      [
        { key: 'FLT-3', title: 'Old', status: TODO, ...said },
        { key: 'FLT-4', title: 'Yard gate', status: TODO, ...said },
      ],
      () => ({ fields: 2, may: true, next: DONE }),
    );
    hints.note([
      { key: 'FLT-3', title: 'Route export', status: DONE, type: TASK },
      { key: 'FLT-4', title: 'Yard gate', status: TODO, type: TASK },
    ]);
    expect([hints.of('FLT-3'), hints.of('FLT-4')]).toEqual([
      { title: 'Route export', status: DONE, ...said, fields: 2, may: true },
      { title: 'Yard gate', status: TODO, ...said, fields: 2, may: true, next: DONE },
    ]);
  });

  it('keeps only the signed-in person’s: after a sign-out and another sign-in on the tab nothing of the last person’s is there, and a sign-out forgets them (review B1)', () => {
    const { hints, person } = setup();
    hints.note([
      { key: 'DSP-1', title: 'Contract renewal for the depot lease', status: TODO, type: TASK },
    ]);
    const anna = hints.of('DSP-1')?.title;
    person.set(null);
    const signedOut = hints.of('DSP-1');
    person.set(ROSA);
    const rosa = hints.of('DSP-1');
    // Anna again: what Anna saw before signing out is gone too.
    person.set({ ...ANNA });
    expect([anna, signedOut, rosa, hints.of('DSP-1')]).toEqual([
      'Contract renewal for the depot lease',
      null,
      null,
      null,
    ]);
  });

  it('drops the hint of a key whose read answered missing (review B1)', () => {
    const { hints } = setup();
    hints.note([{ key: 'DSP-2', title: 'Gone', status: TODO, type: TASK }]);
    hints.forget('DSP-2');
    expect(hints.of('DSP-2')).toBeNull();
  });

  it('keeps the last 500 rows seen, a row seen again counting as new (review I3)', () => {
    const { hints } = setup();
    const row = (at: number) => ({
      key: `DSP-${at}`,
      title: `Yard check ${at}`,
      status: TODO,
      type: TASK,
    });
    hints.note(Array.from({ length: 500 }, (_, at) => row(at + 1)));
    hints.note([row(1)]);
    hints.note([row(501)]);
    expect([
      hints.of('DSP-1')?.title,
      hints.of('DSP-2'),
      hints.of('DSP-3')?.title,
      hints.of('DSP-501')?.title,
    ]).toEqual(['Yard check 1', null, 'Yard check 3', 'Yard check 501']);
  });
});
