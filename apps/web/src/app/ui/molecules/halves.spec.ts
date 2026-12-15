import { halves } from './halves';

describe('halves', () => {
  it('puts the first half, rounded up, first and the rest second, and drops an empty half', () => {
    expect(halves([1, 2, 3, 4, 5, 6, 7, 8])).toEqual([
      [1, 2, 3, 4],
      [5, 6, 7, 8],
    ]);
    expect(halves([1, 2, 3])).toEqual([[1, 2], [3]]);
    expect(halves([1])).toEqual([[1]]);
    expect(halves([])).toEqual([]);
  });
});
