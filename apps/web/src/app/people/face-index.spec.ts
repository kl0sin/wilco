import { faceIndex } from './face-index';

it.each([
  ['019aa0c0-0000-7000-8000-000000000003', 0],
  ['019aa0c0-0000-7000-8000-000000000004', 1],
  ['019aa0c0-0000-7000-8000-000000000001', 2],
  ['019aa0c0-0000-7000-8000-000000000002', 3],
])('faceIndex(%s) is %i, every time', (id, expected) => {
  expect([faceIndex(id), faceIndex(id)]).toEqual([expected, expected]);
});
