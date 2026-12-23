import {
  CUSTOMER,
  DUE,
  ESTIMATE,
  FLEET,
  FLEET_FIELDS,
  NEEDS_DESIGN,
  PLATFORMS,
  RELEASE_NOTE,
  REVIEWER,
  SEVERITY,
  status,
} from './testing';
import {
  dateWords,
  fieldsFor,
  hintMore,
  refusalWords,
  valueFromInput,
  valueWords,
} from './custom-value';

const TASK = '019aa0c0-0000-7000-8000-000000000201';
const BUG = '019aa0c0-0000-7000-8000-000000000202';
const nobody = () => null;

describe('custom values', () => {
  it('says what a view knows of its rows from their project, for their skeletons: the fields, whether it has an epic-level type (Details’ Parent row), whether the person may work and Send to’s status as the issue page offers it (review I1, review-phone minor 7)', () => {
    const task = FLEET.types[0]!;
    const fleet = { ...FLEET, fields: [SEVERITY] };
    const row = (name: string) => ({ type: task, status: status(name) });
    const fields = fieldsFor([SEVERITY], task.id).length;
    expect([
      hintMore(null)(row('To do')),
      hintMore(fleet)(row('To do')),
      hintMore(fleet)(row('In progress')).next?.name,
      hintMore(fleet)(row('Done')).next,
      hintMore({ ...fleet, role: 'Viewer' })(row('To do')),
      hintMore({ ...fleet, types: [task] })(row('To do')).epics,
    ]).toEqual([
      {},
      { fields, epics: true, may: true, next: status('In progress') },
      'Code review',
      null,
      { fields, epics: true, may: false, next: null },
      false,
    ]);
  });

  it('shows a field for every type or for its types only', () => {
    const fields = [...FLEET_FIELDS, SEVERITY];
    expect(fieldsFor(fields, TASK).map((field) => field.name)).not.toContain('Severity');
    expect(
      fieldsFor(fields, BUG)
        .map((field) => field.name)
        .at(-1),
    ).toBe('Severity');
    expect(fieldsFor([], BUG)).toEqual([]);
  });

  it('words each type’s value and an empty one as null', () => {
    const [northwind] = CUSTOMER.options;
    const [ios, android] = PLATFORMS.options;
    const names = (id: string) => (id === 'jan' ? 'Jan S.' : null);
    expect([
      valueWords(CUSTOMER, northwind?.id, names),
      valueWords(PLATFORMS, [ios!.id, android!.id], names),
      valueWords(DUE, '2026-12-12', names),
      valueWords(ESTIMATE, 6, names),
      valueWords(RELEASE_NOTE, 'Sign-in now survives the background', names),
      valueWords(REVIEWER, 'jan', names),
      valueWords(REVIEWER, 'gone', names),
    ]).toEqual([
      'Northwind',
      'iOS, Android',
      '2026-12-12',
      '6',
      'Sign-in now survives the background',
      'Jan S.',
      'Someone',
    ]);
    for (const empty of [null, undefined, '', []])
      expect(valueWords(CUSTOMER, empty, nobody)).toBeNull();
  });

  it('marks a retired option "(retired)", and an option the field no longer has', () => {
    const fabrikam = CUSTOMER.options[3];
    expect(valueWords(CUSTOMER, fabrikam?.id, nobody)).toBe('Fabrikam (retired)');
    expect(valueWords(CUSTOMER, 'nowhere', nobody)).toBe('Unknown option');
  });

  it('words a checkbox Yes and No', () => {
    expect([
      valueWords(NEEDS_DESIGN, true, nobody),
      valueWords(NEEDS_DESIGN, false, nobody),
    ]).toEqual(['Yes', 'No']);
  });

  it('reads a number with a comma or a point and refuses text', () => {
    expect([
      valueFromInput(ESTIMATE, ' 6 '),
      valueFromInput(ESTIMATE, '2,5'),
      valueFromInput(ESTIMATE, '2.5'),
      valueFromInput(ESTIMATE, 'six'),
      valueFromInput(ESTIMATE, ''),
      valueFromInput(RELEASE_NOTE, '  Fixed  '),
      valueFromInput(RELEASE_NOTE, '   '),
    ]).toEqual([6, 2.5, 2.5, 'invalid', null, 'Fixed', null]);
  });

  it('refuses a thousands separator, hex and an exponent instead of saving another number', () => {
    expect(
      ['1,000', '0x1A', '1e3', '1,000,000', '+5', '12,', ' - 3'].map((typed) =>
        valueFromInput(ESTIMATE, typed),
      ),
    ).toEqual(['invalid', 'invalid', 'invalid', 'invalid', 'invalid', 'invalid', 'invalid']);
    expect(
      ['12,5', '-3', '0.125', '1.000', '1,25'].map((typed) => valueFromInput(ESTIMATE, typed)),
    ).toEqual([12.5, -3, 0.125, 1, 1.25]);
  });

  it('words a stored date as the rail shows it, and keeps a display that is no date as it is', () => {
    expect([dateWords('2026-12-12', 'en-US'), dateWords('soon', 'en-US')]).toEqual([
      '12 Dec 2026',
      'soon',
    ]);
  });

  it('says how many options a multi-select value holds at most', () => {
    expect(refusalWords(PLATFORMS, 'too_big')).toBe('Choose at most 20 options for Platforms.');
  });

  it('says what to do when the server refuses a value (settings-issue-fields frame 06)', () => {
    expect([
      refusalWords(CUSTOMER, 'required'),
      refusalWords(PLATFORMS, 'required'),
      refusalWords(REVIEWER, 'required'),
      refusalWords(ESTIMATE, 'required'),
      refusalWords(DUE, 'required'),
      refusalWords(DUE, 'invalid_value'),
      refusalWords(ESTIMATE, 'invalid_value'),
      refusalWords(CUSTOMER, 'invalid_value'),
    ]).toEqual([
      'Choose a value for Customer; it is required.',
      'Choose a value for Platforms; it is required.',
      'Choose a value for Reviewer; it is required.',
      'Enter a value for Estimate hours; it is required.',
      'Choose a date for Due; it is required.',
      'Enter a date, like 12 Dec 2026.',
      'Enter a number, like 6.',
      'This value does not fit Customer. Choose another.',
    ]);
  });
});
