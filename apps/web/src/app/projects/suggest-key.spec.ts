import { suggestKey } from './suggest-key';

it.each([
  ['Fleet', 'FLT'],
  ['Customer desk', 'CD'],
  ['Operations', 'OPR'],
  ['Lab', 'LB'],
  ['Eagle', 'EGL'],
  ['Mobile app 2', 'MA2'],
  ['2 fast cars', 'FC'],
  ['a', null],
  ['Ui', null],
  ['  ', null],
])('suggestKey(%j) is %j', (name, key) => {
  expect(suggestKey(name)).toBe(key);
});
