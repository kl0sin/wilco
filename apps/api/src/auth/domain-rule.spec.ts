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
    [{ hd: 'Example.COM' }, true],
    [{ hd: 'example.com.' }, false], // a trailing dot names the same zone, but it is not the claim Google sends
    [{ hd: 'ex\u0430mple.com' }, false], // a Cyrillic a (U+0430)
    [{ hd: 'example.com\u0000' }, false],
  ])('%j → %s', (profile, expected) => {
    expect(hostedDomainAllowed(profile, ['example.com', 'example.org'])).toBe(expected);
  });
  it('refuses a character that only lower-cases to an allowed one', () => {
    expect('\u212A'.toLowerCase()).toBe('k'); // the Kelvin sign
    expect(hostedDomainAllowed({ hd: 'fleet\u212A.example.com' }, ['fleetk.example.com'])).toBe(
      false,
    );
    expect(hostedDomainAllowed({ hd: 'FLEETK.example.com' }, ['fleetk.example.com'])).toBe(true);
  });
});
