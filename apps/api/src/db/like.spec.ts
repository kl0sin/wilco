import { containsPattern } from './like.js';

describe('containsPattern', () => {
  it('finds the text anywhere, with \\, % and _ taken literally', () => {
    expect(containsPattern('Anna')).toBe('%Anna%');
    expect(containsPattern('a\\b%c_d')).toBe('%a\\\\b\\%c\\_d%');
  });
});
