import { mayWork } from './project-role';

describe('mayWork', () => {
  it.each([
    ['Admin', true],
    ['Member', true],
    ['Viewer', false],
    [undefined, false],
  ] as const)('answers %s with %s', (role, may) => {
    expect(mayWork(role)).toBe(may);
  });
});
