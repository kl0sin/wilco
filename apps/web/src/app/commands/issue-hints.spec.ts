import { countFields } from '../issues/custom-value';
import { FLEET, FLEET_FIELDS, SEVERITY } from '../issues/testing';
import { IssueHints } from './issue-hints';

describe('IssueHints', () => {
  it('keeps what each row says, its project’s fields for its type where the view knows them, and replaces a row seen again (minors round 2)', () => {
    const hints = new IssueHints();
    const [task, bug] = FLEET.types;
    const fields = [...FLEET_FIELDS, SEVERITY];
    hints.note(
      [
        { key: 'FLT-1', title: 'Sign-in loop', status: { category: 'todo' }, type: task! },
        { key: 'FLT-2', title: 'Map tiles blank', status: { category: 'done' }, type: bug! },
      ],
      countFields(fields),
    );
    // For you's rows name no type id: no fields counted.
    hints.note([
      { key: 'FLT-3', title: 'Old', status: { category: 'todo' }, type: { name: 'Task' } },
    ]);
    hints.note([
      { key: 'FLT-3', title: 'Route export', status: { category: 'done' }, type: { name: 'Task' } },
    ]);
    expect(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-4'].map((key) => hints.of(key))).toEqual([
      { title: 'Sign-in loop', done: false, fields: FLEET_FIELDS.length },
      { title: 'Map tiles blank', done: true, fields: FLEET_FIELDS.length + 1 },
      { title: 'Route export', done: true, fields: 0 },
      null,
    ]);
  });
});
