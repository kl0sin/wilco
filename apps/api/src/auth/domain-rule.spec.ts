import { hostedDomainAllowed } from './domain-rule.js';

describe('hostedDomainAllowed', () => {
  it.each([
    [{ hd: 'example.com', email: 'jan@example.com' }, true],
    [{ hd: 'EXAMPLE.ORG' }, true],
    [{ hd: 'example.net', email: 'jan@example.com' }, false],
    [{ email: 'jan@example.com' }, false], // an address that ends with the domain is not enough
    [{ hd: 'example.com.example.net' }, false],
    [{ hd: 'team.example.com' }, false],
    [{ hd: 'notexample.com' }, false],
    [{ hd: ['example.com'] }, false],
    [{ hd: '' }, false],
    [undefined, false],
  ])('%j → %s', (profile, expected) => {
    expect(hostedDomainAllowed(profile, ['example.com', 'example.org'])).toBe(expected);
  });
});
