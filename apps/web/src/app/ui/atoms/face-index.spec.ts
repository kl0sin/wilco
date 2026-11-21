import { faceIndex, faceTone } from './face-index';

it.each([
  ['019aa0c0-0000-7000-8000-000000000003', 0],
  ['019aa0c0-0000-7000-8000-000000000004', 1],
  ['019aa0c0-0000-7000-8000-000000000001', 2],
  ['019aa0c0-0000-7000-8000-000000000002', 3],
])('faceIndex(%s) is %i, every time', (id, expected) => {
  expect([faceIndex(id), faceIndex(id)]).toEqual([expected, expected]);
});

describe('faceTone', () => {
  // The ids the fixtures give Anna K., Piotr, Jan S. and Tom R. (session/testing.ts, people/testing.ts).
  const people = [
    '019aa0c0-0000-7000-8000-000000000001',
    '019aa0c0-0000-7000-8000-000000000002',
    '019aa0c0-0000-7000-8000-000000000003',
    '019aa0c0-0000-7000-8000-000000000004',
  ];
  const look = (id: string) => `${faceIndex(id)}/${faceTone(id)}`;

  it('gives Anna K., Piotr, Jan S. and Tom R. four different looks', () => {
    expect(new Set(people.map(look)).size).toBe(4);
    // Anna K. and the long-named Jan S. of the styleguide share drawing 3: only the tone tells them apart (decision 11).
    const twins = ['019aa0c0-0000-7000-8000-000000000001', '019aa0c0-0000-7000-8000-000000000005'];
    expect(twins.map(faceIndex)).toEqual([2, 2]);
    expect(new Set(twins.map(look)).size).toBe(2);
  });

  it("keeps a person's look stable", () => {
    expect(people.map(look)).toEqual(people.map(look));
    expect(people.map(faceTone)).toEqual([3, 2, 2, 3]);
  });

  it('spreads 1 000 ids over all 16 looks', () => {
    const looks = new Set(Array.from({ length: 1000 }, (_, i) => look(`person-${i}`)));
    expect(looks.size).toBe(16);
    expect(
      Array.from({ length: 1000 }, (_, i) => faceTone(`person-${i}`)).every(
        (tone) => tone >= 0 && tone < 4,
      ),
    ).toBe(true);
  });
});
