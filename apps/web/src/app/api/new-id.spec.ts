import { createIssueSchema } from '@wilco/contracts';
import { newId } from './new-id';

it('makes a version 7 id from the time and the random bytes', () => {
  expect(newId(0x019aa0c01234, (bytes) => void bytes.fill(0xff))).toBe(
    '019aa0c0-1234-7fff-bfff-ffffffffffff',
  );
  expect(newId(0x019aa0c01234, (bytes) => void bytes.fill(0))).toBe(
    '019aa0c0-1234-7000-8000-000000000000',
  );
});
it('is taken by the contract, differs every time and sorts by time', () => {
  expect(createIssueSchema.safeParse({ id: newId(), title: 'x' }).success).toBe(true);
  expect(newId()).not.toBe(newId());
  expect(newId(1) < newId(2)).toBe(true);
});
