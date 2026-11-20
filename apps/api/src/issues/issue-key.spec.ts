import { parseIssueKey } from './issue-key.js';

it.each([
  ['FLT-449', { projectKey: 'FLT', number: 449 }],
  ['F2-1', { projectKey: 'F2', number: 1 }],
  ['FLT-2147483647', { projectKey: 'FLT', number: 2147483647 }],
  ['FLT-2147483648', null],
  ['flt-1', null],
  ['FLT-0', null],
  ['FLT-01', null],
  ['FLT-', null],
  ['F-1', null],
  ['FLT-1 ', null],
  ['ABCDEFGHIJK-1', null],
])('parseIssueKey(%j) is %j', (key, expected) => {
  expect(parseIssueKey(key)).toEqual(expected);
});
