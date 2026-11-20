import { containsPattern, prefixPattern } from './like.js';

describe('containsPattern', () => {
  it('finds the text anywhere, with \\, % and _ taken literally', () => {
    expect(containsPattern('Anna')).toBe('%Anna%');
    expect(containsPattern('a\\b%c_d')).toBe('%a\\\\b\\%c\\_d%');
  });
});

describe('prefixPattern', () => {
  it('finds what starts with the text, with \\, % and _ taken literally', () => {
    expect(prefixPattern('FLT-4')).toBe('FLT-4%');
    expect(prefixPattern('a\\b%c_d')).toBe('a\\\\b\\%c\\_d%');
  });
});
