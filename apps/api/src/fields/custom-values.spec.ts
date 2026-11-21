import { describe, expect, it } from 'vitest';
import { checkValue, displayOf, lowerIds, sameValue } from './custom-values.js';

import type { CustomValue, FieldOption, ProjectField } from '@wilco/contracts';

type Field = Pick<ProjectField, 'type' | 'options'>;
const option = (id: string, label: string, retired = false): FieldOption => ({
  id,
  label,
  color: 'st-review',
  retired,
});
const A = '019aa0c0-0000-7000-8000-00000000000a';
const B = '019aa0c0-0000-7000-8000-00000000000b';
const R = '019aa0c0-0000-7000-8000-00000000000c';
const select: Field = {
  type: 'select',
  options: [option(A, 'Northwind'), option(B, 'Contoso'), option(R, 'Fabrikam', true)],
};
const multi: Field = { ...select, type: 'multi_select' };
const plain = (type: 'text' | 'number' | 'date' | 'checkbox' | 'user'): Field => ({
  type,
  options: [],
});
// Plain typed tables, not `as const`: a readonly tuple is not assignable to CustomValue (string[]), which only the API typecheck would catch.

describe('custom values', () => {
  it.each([
    ['text', plain('text'), '  Release in May ', 'Release in May'],
    ['text, empty clears', plain('text'), '   ', null],
    ['number', plain('number'), 6.5, 6.5],
    ['number, negative', plain('number'), -2, -2],
    ['date', plain('date'), '2026-12-12', '2026-12-12'],
    ['date, 29 February of a leap year', plain('date'), '2028-02-29', '2028-02-29'],
    ['date in the first century', plain('date'), '0050-06-01', '0050-06-01'],
    ['date, 29 February of year 4', plain('date'), '0004-02-29', '0004-02-29'],
    ['checkbox', plain('checkbox'), false, false],
    ['select', select, A, A],
    ['multi-select, order kept', multi, [B, A], [B, A]],
    ['multi-select, empty clears', multi, [], null],
    ['user, an id (the caller checks the person)', plain('user'), A, A],
    ['any type, null clears', select, null, null],
  ] satisfies [string, Field, CustomValue | null, CustomValue | null][])(
    'takes %s',
    (_name, field, sent, value) => {
      expect(checkValue(field, sent)).toEqual({ ok: true, value });
    },
  );
  it.each([
    ['text over 2,000 characters', plain('text'), 'x'.repeat(2001)],
    ['a number as text', plain('number'), '6'],
    ['a number too large', plain('number'), 1e16],
    ['a date that does not exist', plain('date'), '2026-02-30'],
    ['a date with a time', plain('date'), '2026-12-12T10:00:00Z'],
    ['year 0', plain('date'), '0000-06-01'],
    ['29 February of year 100', plain('date'), '0100-02-29'],
    ['a checkbox as text', plain('checkbox'), 'yes'],
    ['an option of no field', select, '019aa0c0-0000-7000-8000-0000000000ff'],
    ['a retired option, newly chosen', select, R],
    ['several values for a select', select, [A]],
    ['an option twice', multi, [A, A]],
    ['21 options', multi, Array.from({ length: 21 }, () => A)],
    ['a user that is not an id', plain('user'), 'Piotr'],
  ] satisfies [string, Field, CustomValue][])('refuses %s', (_name, field, sent) => {
    expect(checkValue(field, sent)).toEqual({ ok: false, code: 'invalid_value' });
  });
  it("clears with any empty value, whatever the field's type", () => {
    for (const field of [select, multi, plain('number'), plain('date'), plain('user')])
      for (const empty of ['', []] satisfies CustomValue[])
        expect(checkValue(field, empty)).toEqual({ ok: true, value: null });
  });
  it('lets a retired option already stored stay beside a new active one, and refuses a retired one newly added', () => {
    expect(checkValue(multi, [R, A], [R])).toEqual({ ok: true, value: [R, A] });
    expect(checkValue(multi, [R, A], [A])).toEqual({ ok: false, code: 'invalid_value' });
  });
  it('lower-cases ids before they are compared', () => {
    expect(lowerIds('multi_select', [R.toUpperCase()])).toEqual([R]);
    expect(lowerIds('text', 'ABC')).toBe('ABC');
  });
  it('words values for history: labels for options, text for the rest, nothing for checkbox and people', () => {
    expect(displayOf(select, R)).toBe('Fabrikam');
    expect(displayOf(multi, [B, A])).toBe('Contoso, Northwind');
    expect(displayOf(plain('number'), 6.5)).toBe('6.5');
    expect(displayOf(plain('checkbox'), true)).toBeNull();
    expect(displayOf(plain('user'), A)).toBeNull();
    expect(displayOf(select, null)).toBeNull();
  });
  it('compares arrays by their items', () => {
    expect(sameValue([A, B], [A, B])).toBe(true);
    expect(sameValue([A, B], [B, A])).toBe(false);
    expect(sameValue(undefined, null)).toBe(true);
  });
});
