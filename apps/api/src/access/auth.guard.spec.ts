import { originAllowed } from './auth.guard.js';

describe('originAllowed', () => {
  it.each([
    ['GET', undefined, true],
    ['HEAD', undefined, true],
    ['OPTIONS', 'https://example.net', true],
    ['POST', 'http://localhost:3000', true],
    ['PATCH', 'http://localhost:3000', true],
    ['POST', undefined, false],
    ['POST', 'null', false],
    ['POST', 'https://example.net', false],
    ['POST', 'http://localhost:4200', false],
    ['POST', 'https://localhost:3000', false],
    ['PUT', 'http://localhost:3000.example.net', false],
    ['DELETE', 'http://localhost:3000/', false],
  ])('%s from %s → %s', (method, origin, expected) => {
    expect(originAllowed(method, origin, 'http://localhost:3000')).toBe(expected);
  });
});
